// Package vpnweg finds out whether the VPN reaches the server directly or over a relay
// (0.134.0). A relayed connection works, but is slower and less stable; on site nobody could
// see the difference without the status command of the VPN client.
//
// The status command comes from the local build settings (VPN_STATUS in bau.conf), the
// repository knows no product: any client works that prints JSON with one object per peer and
// a field "connectionType". Only root gets the details, so a small service of its own runs the
// command; the agent reads one word from a file. Nothing else of the output is kept or logged.
package vpnweg

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net"
	"net/netip"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

// The words in the file.
const (
	Direkt = "direkt"
	Relay  = "relay"
)

const (
	// Datei is written by the service and read by the agent.
	Datei = "/run/infobildschirme-vpn-weg/weg"
	// Takt is the time between two runs, Gueltig how long the agent trusts the file.
	Takt    = time.Minute
	Gueltig = 3 * time.Minute

	maxAusgabe = 4 << 20
)

var befehlRe = regexp.MustCompile(`^[A-Za-z0-9/._-]+( [A-Za-z0-9/._=-]+)*$`)

// Befehl splits the configured command; it is run without a shell.
func Befehl(s string) ([]string, error) {
	if !befehlRe.MatchString(s) || strings.HasPrefix(s, "-") {
		return nil, errors.New("VPN_STATUS: nur ein Befehl mit einfachen Argumenten, z. B. „vpn-client status --json“")
	}
	return strings.Split(s, " "), nil
}

// Ziel is where the player connects to: the host name and its addresses.
type Ziel struct {
	Host     string
	Adressen []netip.Addr
}

// ZielAus takes the host from the gateway address, or from the admin server before pairing.
func ZielAus(ctx context.Context, lookup func(context.Context, string) ([]string, error), adressen ...string) (Ziel, error) {
	for _, a := range adressen {
		u, err := url.Parse(a)
		if err != nil || u.Hostname() == "" {
			continue
		}
		z := Ziel{Host: strings.ToLower(u.Hostname())}
		if ip, err := netip.ParseAddr(z.Host); err == nil {
			z.Adressen = []netip.Addr{ip.Unmap()}
			return z, nil
		}
		// without an address the host name alone may still match
		ips, _ := lookup(ctx, z.Host)
		for _, s := range ips {
			if ip, err := netip.ParseAddr(s); err == nil {
				z.Adressen = append(z.Adressen, ip.Unmap())
			}
		}
		return z, nil
	}
	return Ziel{}, errors.New("keine Adresse des Servers bekannt")
}

// Auswerten finds the peer that leads to the target and returns its way; "" when no peer
// matches or the way is not known. The most specific match wins (address before network).
func Auswerten(raw []byte, z Ziel) (string, error) {
	var v any
	if err := json.Unmarshal(raw, &v); err != nil {
		return "", errors.New("Ausgabe des Statusbefehls ist kein JSON")
	}
	best, weg := 0, ""
	var suchen func(any)
	suchen = func(v any) {
		switch x := v.(type) {
		case []any:
			for _, e := range x {
				suchen(e)
			}
		case map[string]any:
			if art, ok := x["connectionType"].(string); ok {
				r, w := rang(x, z), wegAus(art)
				if r > best || (r > 0 && r == best && weg == "") {
					best, weg = r, w
				}
				return
			}
			for _, e := range x {
				suchen(e)
			}
		}
	}
	suchen(v)
	return weg, nil
}

func wegAus(art string) string {
	switch a := strings.ToLower(art); {
	case strings.Contains(a, "relay"):
		return Relay
	case strings.Contains(a, "p2p"), strings.Contains(a, "direct"):
		return Direkt
	default:
		return ""
	}
}

// rang rates how well any text below v names the target; 0 = not at all.
func rang(v any, z Ziel) int {
	best := 0
	switch x := v.(type) {
	case string:
		return rangText(strings.ToLower(strings.TrimSuffix(x, ".")), z)
	case []any:
		for _, e := range x {
			best = max(best, rang(e, z))
		}
	case map[string]any:
		for _, e := range x {
			best = max(best, rang(e, z))
		}
	}
	return best
}

const rangGenau = 1000

func rangText(s string, z Ziel) int {
	if s == "" {
		return 0
	}
	if s == z.Host {
		return rangGenau
	}
	if rest, ok := strings.CutPrefix(s, "*."); ok && strings.HasSuffix(z.Host, "."+rest) {
		return rangGenau / 2
	}
	if ip, err := netip.ParseAddr(s); err == nil {
		for _, a := range z.Adressen {
			if a == ip.Unmap() {
				return rangGenau
			}
		}
		return 0
	}
	p, err := netip.ParsePrefix(s)
	// a default route (exit node) says nothing about the way to the server
	if err != nil || p.Bits() == 0 {
		return 0
	}
	for _, a := range z.Adressen {
		if p.Contains(a) {
			return p.Bits()
		}
	}
	return 0
}

// Dienst runs the status command every minute and keeps the file up to date.
type Dienst struct {
	Befehl []string
	Datei  string
	// Adressen are the addresses of the server, the preferred one first (read every time:
	// the pairing may come later).
	Adressen func() []string
	Lookup   func(ctx context.Context, host string) ([]string, error)
	Run      func(ctx context.Context, befehl []string) ([]byte, error)
	Log      func(format string, args ...any)

	letzter string
}

// Neu returns the service for the real machine.
func Neu(befehl []string, adressen func() []string, log func(string, ...any)) *Dienst {
	return &Dienst{Befehl: befehl, Datei: Datei, Adressen: adressen,
		Lookup: net.DefaultResolver.LookupHost, Run: ausfuehren, Log: log}
}

// Laufen repeats Einmal until the context ends.
func (d *Dienst) Laufen(ctx context.Context) {
	t := time.NewTicker(Takt)
	defer t.Stop()
	for {
		d.Einmal(ctx)
		select {
		case <-ctx.Done():
			_ = os.Remove(d.Datei)
			return
		case <-t.C:
		}
	}
}

// Einmal asks once; without a clear answer the file goes away.
func (d *Dienst) Einmal(ctx context.Context) {
	ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	weg, err := d.fragen(ctx)
	meldung := weg
	switch {
	case err != nil:
		meldung = "nicht ermittelbar (" + err.Error() + ")"
	case weg == "":
		meldung = "nicht ermittelbar (kein VPN-Gerät führt zum Server)"
	}
	// one line per change, not one per minute
	if meldung != d.letzter {
		d.letzter = meldung
		d.Log("VPN-Weg zum Server: %s", meldung)
	}
	if weg == "" {
		_ = os.Remove(d.Datei)
		return
	}
	if err := schreiben(d.Datei, weg); err != nil {
		d.Log("VPN-Weg nicht gespeichert: %v", err)
	}
}

func (d *Dienst) fragen(ctx context.Context) (string, error) {
	z, err := ZielAus(ctx, d.Lookup, d.Adressen()...)
	if err != nil {
		return "", err
	}
	raw, err := d.Run(ctx, d.Befehl)
	if err != nil {
		// never the output of the client: it may hold names and addresses
		return "", errors.New("Statusbefehl fehlgeschlagen")
	}
	return Auswerten(raw, z)
}

func schreiben(datei, weg string) error {
	neu, err := os.CreateTemp(filepath.Dir(datei), ".weg-*")
	if err != nil {
		return err
	}
	defer os.Remove(neu.Name())
	_, err = neu.WriteString(weg + "\n")
	if err == nil {
		err = neu.Chmod(0o644)
	}
	if cerr := neu.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		return err
	}
	return os.Rename(neu.Name(), datei)
}

// begrenzt does not embed the buffer: its ReadFrom would bypass the limit in Write.
type begrenzt struct{ buf bytes.Buffer }

func (b *begrenzt) Write(p []byte) (int, error) {
	if b.buf.Len()+len(p) > maxAusgabe {
		return 0, errors.New("Ausgabe zu groß")
	}
	return b.buf.Write(p)
}

func ausfuehren(ctx context.Context, befehl []string) ([]byte, error) {
	var out begrenzt
	// The command is part of the read-only image (vpn.env from bau.conf), never input from the
	// network, runs without a shell and passed the allow list in Befehl.
	// nosemgrep: go.lang.security.audit.dangerous-exec-command.dangerous-exec-command
	cmd := exec.CommandContext(ctx, befehl[0], befehl[1:]...)
	cmd.Stdout = &out
	cmd.WaitDelay = time.Second
	err := cmd.Run()
	return out.buf.Bytes(), err
}

// Lesen returns the way for the info panel; "" when unknown or older than Gueltig.
func Lesen(datei string, jetzt time.Time) string {
	if datei == "" {
		return ""
	}
	st, err := os.Stat(datei)
	if err != nil || jetzt.Sub(st.ModTime()) > Gueltig {
		return ""
	}
	raw, err := os.ReadFile(datei)
	if err != nil {
		return ""
	}
	switch w := strings.TrimSpace(string(raw)); w {
	case Direkt, Relay:
		return w
	default:
		return ""
	}
}
