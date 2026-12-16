// Package konsole lets the maintenance menu of the emergency console (root on tty9) ask the
// running agent: state of device, display and connection, and check or switch the display.
// A Unix socket in the runtime directory, mode 0600: only the agent's user and root reach
// it – not the kiosk, which can reach the local HTTP server.
package konsole

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"os"
	"strings"
	"time"
)

// Pfad is the socket of the agent.
const Pfad = "/run/infobildschirme/konsole.sock"

// Befehle the socket accepts; anything else is refused.
var Befehle = []string{"stand", "display-pruefen", "display-an", "display-aus"}

// Handler carries out an allowed command.
type Handler func(ctx context.Context, befehl string) (ok bool, text string)

func erlaubt(b string) bool {
	for _, x := range Befehle {
		if b == x {
			return true
		}
	}
	return false
}

// Bedienen listens on pfad until ctx ends; one command per connection.
func Bedienen(ctx context.Context, pfad string, h Handler, log func(string, ...any)) error {
	_ = os.Remove(pfad)
	l, err := net.Listen("unix", pfad)
	if err != nil {
		return err
	}
	if err := os.Chmod(pfad, 0o600); err != nil {
		l.Close()
		return err
	}
	go func() {
		<-ctx.Done()
		l.Close()
	}()
	for {
		c, err := l.Accept()
		if err != nil {
			if ctx.Err() != nil {
				return nil
			}
			return err
		}
		go bedienen(ctx, c, h, log)
	}
}

func bedienen(ctx context.Context, c net.Conn, h Handler, log func(string, ...any)) {
	defer c.Close()
	_ = c.SetDeadline(time.Now().Add(90 * time.Second))
	zeile, err := bufio.NewReader(io.LimitReader(c, 64)).ReadString('\n')
	if err != nil {
		return
	}
	befehl := strings.TrimSpace(zeile)
	if !erlaubt(befehl) {
		fmt.Fprint(c, "FEHLER\nUnbekannter Befehl\n")
		return
	}
	if log != nil {
		log("Notfall-Konsole: %s", befehl)
	}
	ok, text := h(ctx, befehl)
	kopf := "OK"
	if !ok {
		kopf = "FEHLER"
	}
	fmt.Fprintf(c, "%s\n%s\n", kopf, strings.TrimRight(text, "\n"))
}

// ErrAgent: the agent does not answer (not running, socket missing).
var ErrAgent = errors.New("der Agent antwortet nicht")

// Fragen sends a command and returns the answer.
func Fragen(ctx context.Context, pfad, befehl string) (bool, string, error) {
	if !erlaubt(befehl) {
		return false, "", fmt.Errorf("unbekannter Befehl %q", befehl)
	}
	var d net.Dialer
	c, err := d.DialContext(ctx, "unix", pfad)
	if err != nil {
		return false, "", ErrAgent
	}
	defer c.Close()
	if dl, ok := ctx.Deadline(); ok {
		_ = c.SetDeadline(dl)
	}
	if _, err := fmt.Fprintln(c, befehl); err != nil {
		return false, "", ErrAgent
	}
	raw, err := io.ReadAll(io.LimitReader(c, 64<<10))
	if err != nil && len(raw) == 0 {
		return false, "", ErrAgent
	}
	kopf, rest, _ := strings.Cut(string(raw), "\n")
	return kopf == "OK", strings.TrimRight(rest, "\n"), nil
}

// Stand is what „stand“ answers: device, Secure Boot, display and connection.
type Stand struct {
	Hersteller, Modell, BIOS string
	// SecureBoot: an, aus, setup or empty (no UEFI).
	SecureBoot string
	// Daten: state of the data partition in words (hardware.Daten.Text, 0.123.0).
	Daten     string
	Steuerbar bool
	// AusVonHand: switched off by the IT („Display aus“, also from the console).
	AusVonHand bool
	// Pruefung: text and time of the last display check; empty before the first.
	Pruefung     string
	GeprueftUm   time.Time
	Abbrueche2h  int
	Abbrueche24h int
}

// Text formats the state for the menu, one line per point.
func (s Stand) Text(zone *time.Location) string {
	var b strings.Builder
	geraet := strings.TrimSpace(s.Hersteller + " " + s.Modell)
	if geraet == "" {
		geraet = "unbekannt"
	}
	if s.BIOS != "" {
		geraet += " (BIOS " + s.BIOS + ")"
	}
	fmt.Fprintf(&b, "  Gerät:        %s\n", geraet)
	sb := map[string]string{"an": "an", "aus": "aus", "setup": "Setup-Modus (Schlüssel noch nicht eingetragen)"}[s.SecureBoot]
	if sb == "" {
		sb = "unbekannt"
	}
	fmt.Fprintf(&b, "  Secure Boot:  %s\n", sb)
	if s.Daten != "" {
		fmt.Fprintf(&b, "  Daten:        %s\n", s.Daten)
	}
	display := "nicht steuerbar"
	if s.Steuerbar {
		display = "steuerbar"
	}
	if s.AusVonHand {
		display += ", von der IT ausgeschaltet"
	}
	fmt.Fprintf(&b, "  Display:      %s\n", display)
	if s.Pruefung != "" {
		fmt.Fprintf(&b, "  Geprüft %s:\n", s.GeprueftUm.In(zone).Format("02.01. 15:04"))
		for _, p := range strings.Split(s.Pruefung, " · ") {
			fmt.Fprintf(&b, "    %s\n", p)
		}
	}
	fmt.Fprintf(&b, "  Abbrüche:     %d in 2 Std., %d in 24 Std. (zum Gateway)\n", s.Abbrueche2h, s.Abbrueche24h)
	return b.String()
}

// Textkonsole replaces what the Linux text console cannot show (check marks, typographic
// quotes and dashes) and puts every point of a „ · “ list on its own line.
func Textkonsole(s string) string {
	return strings.NewReplacer(
		"✓ ", "OK      ", "✗ ", "FEHLER  ", " · ", "\n", "„", "\"", "“", "\"", "”", "\"",
		"–", "-", "—", "-", "…", "...", "›", ">",
	).Replace(s)
}
