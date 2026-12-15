// Package wartung connects the agent with the maintenance menu of the emergency console
// (os-image: infobildschirme-wartung on tty9): the menu notes the last login in a file, the
// agent sends its time with the heartbeat (the server logs it once), and the command
// "infobildschirme-agent pruefen" prints the check chain of the info panel as plain text.
package wartung

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/extrempro/infobildschirme/agent/internal/diagnose"
)

// AnmeldungDatei is written by the menu at each login (UTC, RFC 3339).
const AnmeldungDatei = "/var/lib/infobildschirme-wartung/anmeldung"

// Stand is the heartbeat field "wartung".
type Stand struct {
	Anmeldung string `json:"anmeldung"`
}

// Lesen returns the last login or nil (no file, unreadable or no valid time). Times more
// than a day ahead are dropped: a wrong clock must not create entries in the future.
func Lesen(pfad string, now time.Time) *Stand {
	b, err := os.ReadFile(pfad)
	if err != nil || len(b) > 64 {
		return nil
	}
	t, err := time.Parse(time.RFC3339, strings.TrimSpace(string(b)))
	if err != nil || t.After(now.Add(24*time.Hour)) {
		return nil
	}
	return &Stand{Anmeldung: t.UTC().Format(time.RFC3339)}
}

// Ersetzen makes a text safe for the Linux text console: its built-in font has no dashes,
// typographic quotes or check marks (they would appear as boxes).
func Ersetzen(s string) string {
	return strings.NewReplacer(
		"–", "-", "—", "-", "…", "...", "„", `"`, "“", `"`, "”", `"`, "‚", "'", "‘", "'",
		"’", "'", "›", ">", "‹", "<", "·", ",", "✓", "ok", "✗", "x", "→", "->", " ", " ",
	).Replace(s)
}

var zustandWort = map[string]string{
	diagnose.StepOK:      "OK",
	diagnose.StepWarning: "WARNUNG",
	diagnose.StepFailed:  "FEHLER",
	diagnose.StepOpen:    "OFFEN",
}

// Text prints the check chain: one line per step with its state as a word (not only a
// sign), details and what to do indented below.
func Text(info diagnose.Info, zone *time.Location) string {
	var b strings.Builder
	kopf := "Verbindung prüfen"
	if t, err := time.Parse(time.RFC3339, info.Chain.ProbedAt); err == nil {
		kopf += ", geprüft um " + t.In(zone).Format("15:04:05")
	}
	b.WriteString(kopf + "\n\n")
	for _, s := range info.Chain.Steps {
		wort := zustandWort[s.State]
		if wort == "" {
			wort = strings.ToUpper(s.State)
		}
		fmt.Fprintf(&b, "  %-8s %-18s %s\n", wort, Ersetzen(s.Name), Ersetzen(s.Text))
		if s.Detail != "" {
			fmt.Fprintf(&b, "           %s\n", Ersetzen(s.Detail))
		}
		if s.Do != "" {
			fmt.Fprintf(&b, "           Tun: %s\n", Ersetzen(s.Do))
		}
	}
	if len(info.Chain.Steps) == 0 {
		b.WriteString("  Keine Prüfschritte erhalten.\n")
	}
	return b.String()
}

// Adresse finds the local address of the agent in its environment file
// (INFOBILDSCHIRME_LISTEN); without it the default 127.0.0.1:8173.
func Adresse(envDatei string) string {
	adresse := "127.0.0.1:8173"
	b, err := os.ReadFile(envDatei)
	if err != nil {
		return adresse
	}
	for _, zeile := range strings.Split(string(b), "\n") {
		k, v, ok := strings.Cut(strings.TrimSpace(zeile), "=")
		if !ok || k != "INFOBILDSCHIRME_LISTEN" {
			continue
		}
		v = strings.Trim(strings.TrimSpace(v), `"'`)
		if host, _, err := net.SplitHostPort(v); err == nil && net.ParseIP(host).IsLoopback() {
			adresse = v
		}
	}
	return adresse
}

// ErrAgent: the agent does not answer (not running, starting).
var ErrAgent = errors.New("agent antwortet nicht")

// Pruefen runs the active tests of the running agent and returns the panel content (the
// endpoint answers like GET /api/diagnose).
func Pruefen(ctx context.Context, c *http.Client, adresse string) (diagnose.Info, error) {
	var info diagnose.Info
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "http://"+adresse+"/api/diagnose/pruefen", nil)
	if err != nil {
		return info, err
	}
	res, err := c.Do(req)
	if err != nil {
		return info, ErrAgent
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return info, fmt.Errorf("%w (Status %d)", ErrAgent, res.StatusCode)
	}
	err = json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&info)
	return info, err
}
