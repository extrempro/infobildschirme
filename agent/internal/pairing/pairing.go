// Package pairing registers a new device with the server (spec 6.1): the agent shows a
// code on the display, the IT enters it in the admin UI, and the agent fetches its
// certificate. Protocol: docs/gateway-protokoll.md, section 1.
package pairing

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/extrempro/infobildschirme/agent/internal/diagnose"
	"github.com/extrempro/infobildschirme/agent/internal/keystore"
	"github.com/extrempro/infobildschirme/agent/internal/store"
)

// Alphabet of the code: no characters that are easily confused (0/O, 1/I/L).
const Alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"

// NewCode returns a random code with 6 characters.
func NewCode() (string, error) {
	out := make([]byte, 6)
	buf := make([]byte, 1)
	for i := 0; i < len(out); {
		if _, err := rand.Read(buf); err != nil {
			return "", err
		}
		// Rejection sampling keeps the distribution even.
		if int(buf[0]) >= 256-256%len(Alphabet) {
			continue
		}
		out[i] = Alphabet[int(buf[0])%len(Alphabet)]
		i++
	}
	return string(out), nil
}

// CheckServerURL allows https, and http only for a local server (development, tests).
func CheckServerURL(raw string) (*url.URL, error) {
	u, err := url.Parse(raw)
	if err != nil || u.Host == "" {
		return nil, fmt.Errorf("Server-Adresse ungültig: %q", raw)
	}
	local := u.Hostname() == "localhost" || u.Hostname() == "127.0.0.1" || u.Hostname() == "::1"
	if u.Scheme != "https" && !(u.Scheme == "http" && local) {
		return nil, errors.New("Server-Adresse muss mit https:// beginnen")
	}
	return u, nil
}

// Client runs the pairing.
type Client struct {
	// BaseURL of the admin server, e.g. https://signage.example.com.
	BaseURL string
	HTTP    *http.Client
	Keys    keystore.Store
	// Poll is the pause between two pick-up attempts (5 s).
	Poll time.Duration
	// Retry is the pause after an error (10 s).
	Retry time.Duration
	// OnCode is called with every new code to show on the display ("" = none yet).
	OnCode func(code string)
	// OnError reports why the server cannot be reached (nil = reached again); optional.
	OnError func(err error)
	Log     func(format string, args ...any)
}

// StatusError is an unexpected HTTP status of the server.
type StatusError int

func (e StatusError) Error() string   { return fmt.Sprintf("Server antwortet mit %d", int(e)) }
func (e StatusError) StatusCode() int { return int(e) }

// ErrLocked: the server refuses because the device is locked.
var ErrLocked error = diagnose.Message("Gerät ist in der Verwaltung gesperrt")

// LockedPause is the wait before a locked device asks again.
var LockedPause = time.Hour

// ErrIncomplete: the server confirmed the pairing but the answer lacks data.
var ErrIncomplete error = diagnose.Message("Antwort des Servers unvollständig")

func (c *Client) report(err error) {
	if c.OnError != nil {
		c.OnError(err)
	}
}

type result int

const (
	paired result = iota
	newCode
	retryLater
)

// Run blocks until the device is paired or the context ends.
func (c *Client) Run(ctx context.Context) (*store.Pairing, error) {
	if _, err := CheckServerURL(c.BaseURL); err != nil {
		return nil, err
	}
	poll, retry := c.Poll, c.Retry
	if poll <= 0 {
		poll = 5 * time.Second
	}
	if retry <= 0 {
		retry = 10 * time.Second
	}
	csr, err := keystore.CSR(c.Keys)
	if err != nil {
		return nil, err
	}
	for {
		p, res, wait := c.attempt(ctx, csr, poll, retry)
		if res == paired {
			c.OnCode("")
			return p, nil
		}
		if res == retryLater {
			c.OnCode("")
		}
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-time.After(wait):
		}
	}
}

func (c *Client) attempt(ctx context.Context, csr string, poll, retry time.Duration) (*store.Pairing, result, time.Duration) {
	code, err := NewCode()
	if err != nil {
		c.Log("Kopplung: %v", err)
		return nil, retryLater, retry
	}
	var req struct {
		AbholToken string `json:"abholToken"`
	}
	status, err := c.post(ctx, "/api/player/v1/kopplung", map[string]string{
		"code": code, "csr": csr, "geraetekennung": c.Keys.DeviceID(),
	}, &req)
	switch {
	case err != nil:
		c.Log("Kopplung: Server nicht erreichbar: %v", err)
		c.report(err)
		return nil, retryLater, retry
	case status == http.StatusConflict:
		return nil, newCode, 0 // another device waits with this code
	case status == http.StatusForbidden:
		// Locked in the admin UI: no code until the lock is lifted (asks again hourly).
		c.Log("Kopplung: Gerät ist gesperrt")
		c.report(ErrLocked)
		return nil, retryLater, LockedPause
	case status == http.StatusTooManyRequests:
		c.Log("Kopplung: zu viele Anfragen, Pause")
		c.report(StatusError(status))
		return nil, retryLater, time.Minute
	case status != http.StatusCreated || req.AbholToken == "":
		c.Log("Kopplung: Server antwortet mit %d", status)
		c.report(StatusError(status))
		return nil, retryLater, retry
	}
	c.report(nil)
	c.OnCode(code)
	for {
		select {
		case <-ctx.Done():
			return nil, retryLater, 0
		case <-time.After(poll):
		}
		var res struct {
			Status     string `json:"status"`
			Zertifikat string `json:"zertifikat"`
			Wurzel     string `json:"wurzel"`
			Gateway    string `json:"gateway"`
		}
		status, err := c.post(ctx, "/api/player/v1/kopplung/abholen", map[string]string{"abholToken": req.AbholToken}, &res)
		switch {
		case err != nil:
			continue // keep the code on the display, try again
		case status == http.StatusOK && res.Status == "bestaetigt":
			if !strings.Contains(res.Zertifikat, "BEGIN CERTIFICATE") || !strings.Contains(res.Wurzel, "BEGIN CERTIFICATE") ||
				!strings.HasPrefix(res.Gateway, "wss://") {
				c.Log("Kopplung: %v", ErrIncomplete)
				c.report(ErrIncomplete)
				return nil, newCode, retry
			}
			return &store.Pairing{Zertifikat: res.Zertifikat, Wurzel: res.Wurzel, Gateway: res.Gateway}, paired, 0
		case status == http.StatusOK:
			continue // still waiting
		case status == http.StatusTooManyRequests:
			continue
		default:
			// expired, replaced or unknown: start over with a new code
			return nil, newCode, 0
		}
	}
}

func (c *Client) post(ctx context.Context, path string, body any, out any) (int, error) {
	raw, err := json.Marshal(body)
	if err != nil {
		return 0, err
	}
	ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimRight(c.BaseURL, "/")+path, bytes.NewReader(raw))
	if err != nil {
		return 0, err
	}
	req.Header.Set("Content-Type", "application/json")
	res, err := c.HTTP.Do(req)
	if err != nil {
		return 0, err
	}
	defer res.Body.Close()
	data, err := io.ReadAll(io.LimitReader(res.Body, 64*1024))
	if err != nil {
		return 0, err
	}
	if len(data) > 0 {
		_ = json.Unmarshal(data, out) // error answers may have another shape
	}
	return res.StatusCode, nil
}
