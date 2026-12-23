// Package gateway keeps the connection to the player gateway (spec 3.2): WebSocket over
// TLS 1.3 with the device certificate, hello, heartbeat every 30 seconds, commands with
// acknowledgement and the notice of new manifest versions. Without a connection the
// player keeps playing; the client reconnects with a growing pause.
// Protocol: docs/gateway-protokoll.md, section 2.
package gateway

import (
	"context"
	"crypto"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"errors"
	"math/big"
	"net/http"
	"net/url"
	"time"

	"github.com/extrempro/infobildschirme/agent/internal/metrics"
	"github.com/extrempro/infobildschirme/agent/internal/ws"
)

// Close codes of the gateway.
const (
	closeReplaced = 4001
	closeLocked   = 4003
)

// ErrLocked means the certificate was revoked or replaced: do not reconnect.
var ErrLocked = errors.New("Gerät ist gesperrt")

// TLSConfig builds the client configuration: device certificate with chain, key from
// the key store, and the root CA from the pairing as the only trust anchor.
func TLSConfig(chainPEM string, key crypto.Signer, roots *x509.CertPool) (*tls.Config, error) {
	var chain [][]byte
	rest := []byte(chainPEM)
	for {
		var block *pem.Block
		block, rest = pem.Decode(rest)
		if block == nil {
			break
		}
		if block.Type == "CERTIFICATE" {
			chain = append(chain, block.Bytes)
		}
	}
	if len(chain) == 0 {
		return nil, errors.New("Gerätezertifikat ist nicht lesbar")
	}
	leaf, err := x509.ParseCertificate(chain[0])
	if err != nil {
		return nil, err
	}
	return &tls.Config{
		Certificates: []tls.Certificate{{Certificate: chain, PrivateKey: key, Leaf: leaf}},
		RootCAs:      roots,
		MinVersion:   tls.VersionTLS13,
	}, nil
}

// BaseURL turns the WebSocket address from the pairing into the HTTPS base of the
// gateway (manifest and files).
func BaseURL(wsURL string) (string, error) {
	u, err := url.Parse(wsURL)
	if err != nil || u.Scheme != "wss" || u.Host == "" {
		return "", errors.New("Gateway-Adresse ungültig")
	}
	return "https://" + u.Host, nil
}

// Client is the connection loop.
type Client struct {
	URL string
	TLS *tls.Config
	// Version and Image go into the hello message.
	Version string
	Image   string
	// Geraet (manufacturer, model, CPU …) goes into the hello message too; nil = none.
	Geraet any
	// Metrics returns the measurements for a heartbeat.
	Metrics func() metrics.Values
	// Execute carries out a command and returns the result for the acknowledgement.
	Execute func(id, befehl string) (ok bool, meldung string)
	// OnManifest is called with the current manifest version announced by the gateway.
	OnManifest func(version string)
	// OnConnected reports the connection state (for logs and the status).
	OnConnected func(connected bool)
	// OnGeplant is called before OnConnected(false) when the connection ended on purpose:
	// the server restarts (close 1001/1012) or the device is locked. Not a network break.
	OnGeplant func()
	// OnError reports why a session ended (for the info panel); optional.
	OnError func(err error)
	// UpdateStand returns the state of the image update (message update_stand, spec 6.6)
	// or nil; sent after connecting and with a heartbeat when it changed. Optional.
	UpdateStand func() any
	// AgentStand is the same for the agent package; sent with „art“: „agent“. Optional.
	AgentStand func() any
	Log        func(format string, args ...any)

	Heartbeat time.Duration // 30 s
	// UpdateTakt is how often a changed update state (e.g. download progress) goes out
	// between heartbeats; 5 s.
	UpdateTakt time.Duration
	ReadIdle   time.Duration // 90 s without any frame: reconnect
	MinBackoff time.Duration // 1 s
	MaxBackoff time.Duration // 30 s, see maxPause
}

// maxPause limits the wait between two attempts. The agent does not notice when the network
// is back, so this is about how long a player stays offline for nothing (0.135.1: before,
// 5 min).
const maxPause = 30 * time.Second

type incoming struct {
	V       int    `json:"v"`
	Typ     string `json:"typ"`
	ID      string `json:"id"`
	Befehl  string `json:"befehl"`
	Version string `json:"version"`
}

// jitter returns a random duration up to max, so players do not reconnect in step.
func jitter(max time.Duration) time.Duration {
	if max <= 0 {
		return 0
	}
	n, err := rand.Int(rand.Reader, big.NewInt(int64(max)+1))
	if err != nil {
		return 0
	}
	return time.Duration(n.Int64())
}

func orDefault(d, def time.Duration) time.Duration {
	if d <= 0 {
		return def
	}
	return d
}

// Geplant tells whether a session ended on purpose: the server restarts (close 1001 „going
// away“, 1012 „service restart“) or the device is locked.
func Geplant(err error) bool {
	if errors.Is(err, ErrLocked) {
		return true
	}
	var ce *ws.CloseError
	return errors.As(err, &ce) && (ce.Code == 1001 || ce.Code == 1012)
}

// Run connects and reconnects until the context ends or the device is locked.
func (c *Client) Run(ctx context.Context) error {
	minB, maxB := orDefault(c.MinBackoff, time.Second), orDefault(c.MaxBackoff, maxPause)
	pause := min(minB, maxB)
	for {
		start := time.Now()
		err := c.session(ctx)
		if c.OnGeplant != nil && (ctx.Err() != nil || Geplant(err)) {
			c.OnGeplant()
		}
		if c.OnConnected != nil {
			c.OnConnected(false)
		}
		if ctx.Err() != nil {
			return ctx.Err()
		}
		if errors.Is(err, ErrLocked) {
			return err
		}
		if c.OnError != nil {
			c.OnError(err)
		}
		// A session that lasted a while starts again with the short pause.
		if time.Since(start) > time.Minute {
			pause = minB
		}
		wait := pause + jitter(pause/2)
		c.Log("Gateway: %v – nächster Versuch in %d s", err, int(wait.Round(time.Second).Seconds()))
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(wait):
		}
		pause = min(pause*2, maxB)
	}
}

func (c *Client) session(ctx context.Context) error {
	dialCtx, cancel := context.WithTimeout(ctx, 30*time.Second)
	conn, err := ws.Dial(dialCtx, c.URL, c.TLS)
	cancel()
	if err != nil {
		var he *ws.HandshakeError
		if errors.As(err, &he) && he.Status == http.StatusForbidden {
			return ErrLocked
		}
		return err
	}
	defer conn.Close(1000)
	if c.OnConnected != nil {
		c.OnConnected(true)
	}
	hallo := map[string]any{"v": 1, "typ": "hello", "version": c.Version, "image": c.Image}
	if c.Geraet != nil {
		hallo["geraet"] = c.Geraet
	}
	if err := c.send(conn, hallo); err != nil {
		return err
	}
	var last gemeldet
	if err := c.heartbeat(conn, &last); err != nil {
		return err
	}

	ctx, stop := context.WithCancel(ctx)
	defer stop()
	go func() {
		ticker := time.NewTicker(orDefault(c.Heartbeat, 30*time.Second))
		defer ticker.Stop()
		stand := time.NewTicker(orDefault(c.UpdateTakt, 5*time.Second))
		defer stand.Stop()
		for {
			select {
			case <-ctx.Done():
				_ = conn.Close(1000)
				return
			case <-ticker.C:
				if err := c.heartbeat(conn, &last); err != nil {
					_ = conn.Close(1000)
					return
				}
			case <-stand.C:
				if err := c.updateStand(conn, &last); err != nil {
					_ = conn.Close(1000)
					return
				}
			}
		}
	}()

	// Every frame (also the gateway's ping every 15 s) restarts the wait, so only a really
	// silent connection ends after 90 s.
	conn.SetReadIdle(orDefault(c.ReadIdle, 90*time.Second))
	for {
		text, err := conn.ReadText()
		if err != nil {
			var ce *ws.CloseError
			if errors.As(err, &ce) {
				switch ce.Code {
				case closeLocked:
					return ErrLocked
				case closeReplaced:
					return errors.New("von einer neuen Verbindung dieses Geräts ersetzt")
				}
			}
			return err
		}
		var msg incoming
		if json.Unmarshal([]byte(text), &msg) != nil || msg.V != 1 {
			continue
		}
		switch msg.Typ {
		case "command":
			// Outside the read loop: a screenshot or log upload takes seconds, pings must
			// still be answered. Writes are serialised by the connection.
			go func(id, befehl string) {
				ok, meldung := c.Execute(id, befehl)
				ack := map[string]any{"v": 1, "typ": "ack", "id": id, "ok": ok}
				if meldung != "" {
					ack["meldung"] = meldung
				}
				_ = c.send(conn, ack)
			}(msg.ID, msg.Befehl)
		case "manifest":
			if c.OnManifest != nil {
				c.OnManifest(msg.Version)
			}
		}
	}
}

// gemeldet are the update states sent last on this connection.
type gemeldet struct{ image, agent string }

// heartbeat sends the measurements and, when it changed since `last`, the update state.
func (c *Client) heartbeat(conn *ws.Conn, last *gemeldet) error {
	if err := c.send(conn, map[string]any{"v": 1, "typ": "heartbeat", "messwerte": c.Metrics()}); err != nil {
		return err
	}
	return c.updateStand(conn, last)
}

// updateStand sends the update state when it changed since `last` (between heartbeats too,
// so the admin UI follows a download almost live).
func (c *Client) updateStand(conn *ws.Conn, last *gemeldet) error {
	if err := c.standSenden(conn, "", c.UpdateStand, &last.image); err != nil {
		return err
	}
	return c.standSenden(conn, "agent", c.AgentStand, &last.agent)
}

// standSenden sends one update state; art "" is the image (the field came with 0.136.0).
func (c *Client) standSenden(conn *ws.Conn, art string, stand func() any, last *string) error {
	if stand == nil {
		return nil
	}
	st := stand()
	if st == nil {
		return nil
	}
	raw, err := json.Marshal(st)
	if err != nil || string(raw) == *last {
		return err
	}
	var msg map[string]any
	if err := json.Unmarshal(raw, &msg); err != nil {
		return err
	}
	msg["v"], msg["typ"] = 1, "update_stand"
	if art != "" {
		msg["art"] = art
	}
	if err := c.send(conn, msg); err != nil {
		return err
	}
	*last = string(raw)
	return nil
}

func (c *Client) send(conn *ws.Conn, v any) error {
	raw, err := json.Marshal(v)
	if err != nil {
		return err
	}
	return conn.WriteText(string(raw))
}
