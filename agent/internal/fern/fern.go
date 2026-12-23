// Package fern carries out the remote diagnosis commands (spec 6.3): a screenshot of the
// display and the logs of the last hour, uploaded to the gateway (mTLS) for the command.
// Programs and arguments are fixed; nothing configurable is executed.
package fern

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"image/jpeg"
	"image/png"
	"io"
	"net/http"
	"os"
	"os/exec"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"
)

const (
	// MaxScreenshot is the largest screenshot accepted (the gateway has the same limit).
	MaxScreenshot = 5 << 20
	// MaxRohbild is the largest picture file read from the service (PNG of a 4K screen).
	MaxRohbild = 48 << 20
	// MaxZeilen and MaxText limit the log upload.
	MaxZeilen = 3000
	MaxText   = 400
	// ScreenshotUnit takes the picture as the kiosk user (polkit allows the agent to start it).
	ScreenshotUnit = "infobildschirme-screenshot.service"
	// ScreenshotFile is written by the screenshot service as PNG: grim in Debian 13 has no
	// JPEG support (0.133.1). The agent turns it into a JPEG for upload and image check.
	ScreenshotFile = "/run/infobildschirme-bild/screenshot.png"
)

// Units whose journal goes to the server, besides the VPN services of the image.
// uidRe is a numeric account id (journal match _UID=…).
var uidRe = regexp.MustCompile(`^[0-9]{1,10}$`)

var Units = []string{
	"infobildschirme-agent.service",
	"infobildschirme-kiosk.service",
	"infobildschirme-update.service",
	"infobildschirme-gesund.service",
	"infobildschirme-agent-einspielen.service",
	"infobildschirme-agent-bestaetigen.service",
	"infobildschirme-vpn-anmelden.service",
	"systemd-networkd.service",
	"iwd.service",
}

var unitRe = regexp.MustCompile(`^[A-Za-z0-9@._-]{1,80}\.service$`)

// Runner runs a fixed program; replaceable in tests.
type Runner func(ctx context.Context, name string, args ...string) ([]byte, error)

// Run is the real runner (no shell): only the two fixed programs.
func Run(ctx context.Context, name string, args ...string) ([]byte, error) {
	switch name {
	case "systemctl":
		return exec.CommandContext(ctx, "systemctl", args...).Output()
	case "journalctl":
		return exec.CommandContext(ctx, "journalctl", args...).Output()
	default:
		return nil, errors.New("Programm nicht erlaubt")
	}
}

// Diagnose holds what the commands need.
type Diagnose struct {
	HTTP    *http.Client
	BaseURL string
	Run     Runner
	// File is where the screenshot service writes; Stat and Read are replaceable in tests.
	File     string
	ReadFile func(string) ([]byte, error)
	Stat     func(string) (os.FileInfo, error)
	Now      func() time.Time
	// VPNUnits are added to Units (checked names).
	VPNUnits []string
	// KioskUID is the account of the kiosk (cage, Chromium). They run in a session of their
	// own, so their messages are not under infobildschirme-kiosk.service; empty = left out.
	KioskUID string

	// bild serialises the screenshot service (command and image check share the file).
	bild sync.Mutex
}

func (d *Diagnose) now() time.Time {
	if d.Now != nil {
		return d.Now()
	}
	return time.Now()
}

// Screenshot asks the screenshot service for a picture and uploads it for command `id`.
func (d *Diagnose) Screenshot(ctx context.Context, id string) error {
	raw, err := d.Bild(ctx)
	if err != nil {
		return err
	}
	return d.upload(ctx, "/v1/screenshot", id, "image/jpeg", raw)
}

// Bild takes a new picture of the screen and returns it as JPEG without uploading it; also
// used by the image check of the diagnosis (black or frozen picture). The service writes PNG
// (0.133.1); a JPEG from an older service is taken as it is.
func (d *Diagnose) Bild(ctx context.Context) ([]byte, error) {
	d.bild.Lock()
	defer d.bild.Unlock()
	start := d.now().Add(-time.Second)
	if _, err := d.Run(ctx, "systemctl", "start", ScreenshotUnit); err != nil {
		return nil, errors.New("Screenshot nicht möglich: Dienst für Bildschirmfotos fehlgeschlagen")
	}
	file := d.File
	if file == "" {
		file = ScreenshotFile
	}
	info, err := d.Stat(file)
	if err != nil || info.ModTime().Before(start) {
		return nil, errors.New("Screenshot nicht möglich: kein neues Bild")
	}
	if info.Size() <= 0 || info.Size() > MaxRohbild {
		return nil, errors.New("Screenshot zu groß oder leer")
	}
	raw, err := d.ReadFile(file)
	if err != nil {
		return nil, errors.New("Screenshot nicht lesbar")
	}
	if len(raw) >= 3 && raw[0] == 0xFF && raw[1] == 0xD8 && raw[2] == 0xFF {
		if len(raw) > MaxScreenshot {
			return nil, errors.New("Screenshot zu groß oder leer")
		}
		return raw, nil
	}
	if !bytes.HasPrefix(raw, []byte("\x89PNG\r\n\x1a\n")) {
		return nil, errors.New("Screenshot ist weder PNG noch JPEG")
	}
	img, err := png.Decode(bytes.NewReader(raw))
	if err != nil {
		return nil, errors.New("Screenshot nicht lesbar (PNG)")
	}
	var out bytes.Buffer
	if err := jpeg.Encode(&out, img, &jpeg.Options{Quality: 80}); err != nil {
		return nil, errors.New("Screenshot nicht umwandelbar")
	}
	if out.Len() > MaxScreenshot {
		return nil, errors.New("Screenshot zu groß oder leer")
	}
	return out.Bytes(), nil
}

// Zeile is one log line for the server.
type Zeile struct {
	// T is the time (RFC 3339, UTC), P the syslog priority (0 emerg … 7 debug).
	T string `json:"t"`
	P int    `json:"p"`
	// Q is the source: unit or "kernel".
	Q string `json:"q"`
	M string `json:"m"`
}

// Logs collects the journal of the last hour (own units at all levels, kernel from
// warnings) and uploads it for command `id`.
func (d *Diagnose) Logs(ctx context.Context, id string) error {
	units := append([]string{}, Units...)
	for _, u := range d.VPNUnits {
		if unitRe.MatchString(u) {
			units = append(units, u)
		}
	}
	args := []string{"--no-pager", "-o", "json", "--since", "-1h"}
	for _, u := range units {
		args = append(args, "-u", u)
	}
	eigen, err := d.Run(ctx, "journalctl", args...)
	if err != nil {
		return errors.New("Logs nicht lesbar (journalctl)")
	}
	kernel, err := d.Run(ctx, "journalctl", "--no-pager", "-o", "json", "--since", "-1h", "-k", "-p", "warning")
	if err != nil {
		kernel = nil // kernel messages are optional
	}
	zeilen := append(Parse(eigen, ""), Parse(kernel, "kernel")...)
	if uidRe.MatchString(d.KioskUID) {
		// cage and Chromium (why the UI does not start); optional like the kernel
		if kiosk, err := d.Run(ctx, "journalctl", "--no-pager", "-o", "json", "--since", "-1h", "_UID="+d.KioskUID); err == nil {
			zeilen = append(zeilen, Parse(kiosk, "")...)
		}
	}
	sort.SliceStable(zeilen, func(i, j int) bool { return zeilen[i].T < zeilen[j].T })
	if len(zeilen) > MaxZeilen {
		zeilen = zeilen[len(zeilen)-MaxZeilen:]
	}
	raw, err := json.Marshal(map[string]any{"zeilen": zeilen})
	if err != nil {
		return err
	}
	return d.upload(ctx, "/v1/logs", id, "application/json", raw)
}

// Parse reads `journalctl -o json` output. Messages that are not text (byte arrays) are
// marked; control characters except tab are removed, long messages shortened.
func Parse(raw []byte, quelle string) []Zeile {
	var out []Zeile
	sc := bufio.NewScanner(bytes.NewReader(raw))
	sc.Buffer(make([]byte, 0, 64*1024), 1<<20)
	for sc.Scan() {
		var e map[string]json.RawMessage
		if json.Unmarshal(sc.Bytes(), &e) != nil {
			continue
		}
		var ts, prio, unit, ident, msg string
		_ = json.Unmarshal(e["__REALTIME_TIMESTAMP"], &ts)
		_ = json.Unmarshal(e["PRIORITY"], &prio)
		_ = json.Unmarshal(e["_SYSTEMD_UNIT"], &unit)
		_ = json.Unmarshal(e["SYSLOG_IDENTIFIER"], &ident)
		if json.Unmarshal(e["MESSAGE"], &msg) != nil {
			msg = "[keine Textmeldung]"
		}
		us, err := strconv.ParseInt(ts, 10, 64)
		if err != nil {
			continue
		}
		p, err := strconv.Atoi(prio)
		if err != nil || p < 0 || p > 7 {
			p = 6
		}
		// a login session or the user's service manager says nothing: the program does
		// (cage, chromium)
		if strings.HasPrefix(unit, "session-") || strings.HasPrefix(unit, "user@") {
			unit = ""
		}
		q := quelle
		if q == "" {
			q = unit
			if q == "" {
				q = ident
			}
		}
		out = append(out, Zeile{
			T: time.UnixMicro(us).UTC().Format(time.RFC3339Nano),
			P: p,
			Q: bereinigen(q, 80),
			M: bereinigen(msg, MaxText),
		})
	}
	return out
}

func bereinigen(s string, max int) string {
	if !utf8.ValidString(s) {
		s = strings.ToValidUTF8(s, "?")
	}
	s = strings.Map(func(r rune) rune {
		if r == '\t' {
			return ' '
		}
		if unicode.IsControl(r) {
			return -1
		}
		return r
	}, s)
	if utf8.RuneCountInString(s) > max {
		s = string([]rune(s)[:max-1]) + "…"
	}
	return s
}

func (d *Diagnose) upload(ctx context.Context, pfad, id, typ string, body []byte) error {
	ctx, cancel := context.WithTimeout(ctx, 60*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, d.BaseURL+pfad, bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", typ)
	req.Header.Set("X-Befehl", id)
	res, err := d.HTTP.Do(req)
	if err != nil {
		return errors.New("Hochladen fehlgeschlagen: Gateway nicht erreichbar")
	}
	defer res.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(res.Body, 4096))
	if res.StatusCode != http.StatusNoContent {
		return fmt.Errorf("Hochladen fehlgeschlagen: Gateway antwortet mit %d", res.StatusCode)
	}
	return nil
}
