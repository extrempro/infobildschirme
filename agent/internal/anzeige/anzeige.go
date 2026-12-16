// Package anzeige finds out how the player can control its display (spec 3.3, „Display
// prüfen“): a Samsung signage display over MDC on a serial port (onboard /dev/ttyS*, USB
// adapter) and HDMI-CEC (/dev/cec*). It runs once at the start and on the command
// „display_pruefen“ from the admin UI. Requests are read-only; nothing is switched here.
package anzeige

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/extrempro/infobildschirme/agent/internal/mdc"
)

// Port opens a serial port (seriell.Open in the agent).
type Port interface {
	mdc.Port
	Close() error
}

// Runner runs a program and returns its output (cec-ctl).
type Runner func(ctx context.Context, name string, args ...string) ([]byte, error)

// Pruefer holds where to look; the roots can be replaced in tests.
type Pruefer struct {
	SysRoot string // /sys
	DevRoot string // /dev
	// MDCPort and CECGeraet from agent.env take precedence over the search.
	MDCPort   string
	CECGeraet string
	// Merker keeps the port and ID found last (data partition), so a start asks there first.
	Merker  string
	Oeffnen func(path string) (Port, error)
	Run     Runner
	Now     func() time.Time

	mu        sync.Mutex
	stand     *Ergebnis
	korrektur *Korrektur
	// port serialises the serial port: a check and a switch never talk at the same time.
	port sync.Mutex
}

// CEC is the result for HDMI-CEC.
type CEC struct {
	Geraet    string `json:"geraet,omitempty"`
	Antwortet bool   `json:"antwortet"`
	Name      string `json:"name,omitempty"`
	Zustand   string `json:"zustand,omitempty"` // an, standby
}

// MDC is the result for Samsung MDC.
type MDC struct {
	Port        string `json:"port,omitempty"`
	ID          byte   `json:"id"`
	Antwortet   bool   `json:"antwortet"`
	Modell      string `json:"modell,omitempty"`
	Serie       string `json:"serie,omitempty"`
	Software    string `json:"software,omitempty"`
	An          bool   `json:"an"`
	Eingang     string `json:"eingang,omitempty"`
	TemperaturC *int   `json:"temperatur_c,omitempty"`
}

// Ergebnis of one check.
type Ergebnis struct {
	Zeit time.Time
	// Schnittstellen is how many serial ports were tried (0 = the PC has none).
	Schnittstellen int
	MDC            MDC
	CEC            CEC
}

func (p *Pruefer) now() time.Time {
	if p.Now != nil {
		return p.Now()
	}
	return time.Now()
}

var (
	ttyRe  = regexp.MustCompile(`^ttyS[0-9]{1,2}$`)
	cecRe  = regexp.MustCompile(`^cec[0-9]{1,2}$`)
	pfadRe = regexp.MustCompile(`^/[A-Za-z0-9/._:-]{1,160}$`)
)

// Kandidaten are the serial ports to ask, the remembered one first: real onboard ports
// (/sys/class/tty/ttyS*/type is not 0 – Linux creates ttyS0–31 even without hardware) and
// USB adapters (/dev/serial/by-id). A port from agent.env is the only one.
func (p *Pruefer) Kandidaten() []string {
	if p.MDCPort != "" {
		if pfadRe.MatchString(p.MDCPort) {
			return []string{p.MDCPort}
		}
		return nil
	}
	var out []string
	if port, _, ok := p.gemerkt(); ok {
		out = append(out, port)
	}
	typen, _ := filepath.Glob(filepath.Join(p.SysRoot, "class/tty/ttyS*/type"))
	sort.Strings(typen)
	for _, f := range typen {
		name := filepath.Base(filepath.Dir(f))
		raw, err := os.ReadFile(f)
		if err != nil || !ttyRe.MatchString(name) || strings.TrimSpace(string(raw)) == "0" {
			continue
		}
		out = append(out, filepath.Join(p.DevRoot, name))
	}
	usb, _ := filepath.Glob(filepath.Join(p.DevRoot, "serial/by-id/*"))
	sort.Strings(usb)
	out = append(out, usb...)
	seen := map[string]bool{}
	uniq := out[:0]
	for _, x := range out {
		if !seen[x] {
			seen[x] = true
			uniq = append(uniq, x)
		}
	}
	return uniq
}

func (p *Pruefer) gemerkt() (string, byte, bool) {
	if p.Merker == "" {
		return "", 0, false
	}
	raw, err := os.ReadFile(p.Merker)
	if err != nil {
		return "", 0, false
	}
	f := strings.Fields(string(raw))
	if len(f) != 2 || !pfadRe.MatchString(f[0]) {
		return "", 0, false
	}
	id, err := strconv.Atoi(f[1])
	if err != nil || id < 0 || id > 253 {
		return "", 0, false
	}
	return f[0], byte(id), true
}

func (p *Pruefer) merken(port string, id byte) {
	if p.Merker == "" {
		return
	}
	tmp := p.Merker + ".neu"
	if os.WriteFile(tmp, fmt.Appendf(nil, "%s %d\n", port, id), 0o644) == nil {
		_ = os.Rename(tmp, p.Merker)
	}
}

// IDs asked on each port: Samsung displays usually use 0 or 1; then all (broadcast), so a
// display with another ID is found too and tells its own (0.110.0).
var ids = []byte{0, 1, mdc.Broadcast}

// Pruefen asks all candidates and CEC; the result is kept for Stand.
func (p *Pruefer) Pruefen(ctx context.Context) Ergebnis {
	e := Ergebnis{Zeit: p.now()}
	kandidaten := p.Kandidaten()
	e.Schnittstellen = len(kandidaten)
	for _, k := range kandidaten {
		if ctx.Err() != nil || p.Oeffnen == nil {
			break
		}
		if m, ok := p.frageMDC(k); ok {
			e.MDC = m
			p.merken(k, m.ID)
			break
		}
	}
	e.CEC = p.frageCEC(ctx)
	p.mu.Lock()
	p.stand = &e
	p.mu.Unlock()
	return e
}

// Stand is the last result (nil before the first check).
func (p *Pruefer) Stand() *Ergebnis {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.stand == nil {
		return nil
	}
	e := *p.stand
	return &e
}

func (p *Pruefer) frageMDC(pfad string) (MDC, bool) {
	p.port.Lock()
	defer p.port.Unlock()
	port, err := p.Oeffnen(pfad)
	if err != nil {
		return MDC{}, false
	}
	defer port.Close()
	for _, id := range ids {
		d := &mdc.Display{Port: port, ID: id}
		st, err := d.Status()
		if err != nil {
			continue
		}
		// d.ID: with the broadcast ID the display told its own one
		m := MDC{Port: pfad, ID: d.ID, Antwortet: true, An: st.An, Eingang: mdc.EingangName(st.Eingang)}
		m.Modell, _ = d.Text(mdc.CmdModell)
		m.Serie, _ = d.Text(mdc.CmdSerie)
		m.Software, _ = d.Text(mdc.CmdSoftware)
		if g, ok, err := d.Temperatur(); err == nil && ok {
			m.TemperaturC = &g
		}
		return m, true
	}
	return MDC{}, false
}

// CECGeraetFinden is the configured device or the first /dev/cec*.
func (p *Pruefer) CECGeraetFinden() string {
	if p.CECGeraet != "" {
		return p.CECGeraet
	}
	geraete, _ := filepath.Glob(filepath.Join(p.DevRoot, "cec*"))
	sort.Strings(geraete)
	for _, g := range geraete {
		if cecRe.MatchString(filepath.Base(g)) {
			return g
		}
	}
	return ""
}

var (
	zustandRe = regexp.MustCompile(`pwr-state:\s*(on|standby|to-on|to-standby|in transition[^\n]*)`)
	nameRe    = regexp.MustCompile(`name:\s*([A-Za-z0-9 ._-]{1,14})`)
)

func (p *Pruefer) frageCEC(ctx context.Context) CEC {
	g := p.CECGeraetFinden()
	c := CEC{Geraet: g}
	if g == "" || p.Run == nil || !pfadRe.MatchString(g) {
		return c
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	// announce as playback device, then ask the TV (logical address 0)
	_, _ = p.Run(ctx, "cec-ctl", "-d", g, "--playback")
	out, err := p.Run(ctx, "cec-ctl", "-d", g, "--to", "0", "--give-device-power-status")
	if err != nil {
		return c
	}
	if m := zustandRe.FindStringSubmatch(string(out)); m != nil {
		c.Antwortet = true
		c.Zustand = "standby"
		if m[1] == "on" || m[1] == "to-on" {
			c.Zustand = "an"
		}
	}
	if !c.Antwortet {
		return c
	}
	if out, err := p.Run(ctx, "cec-ctl", "-d", g, "--to", "0", "--give-osd-name"); err == nil {
		if m := nameRe.FindStringSubmatch(string(out)); m != nil {
			c.Name = strings.TrimSpace(m[1])
		}
	}
	return c
}

// Text is the answer for the admin UI: one point per check with ✓ or ✗ (like the selftest).
func (e Ergebnis) Text() string {
	var p []string
	switch {
	case e.MDC.Antwortet:
		s := "✓ Display per RS232 (MDC) an " + filepath.Base(e.MDC.Port)
		if e.MDC.Modell != "" {
			s += ": " + e.MDC.Modell
		}
		s += ", " + anAus(e.MDC.An) + ", Eingang " + e.MDC.Eingang
		if e.MDC.TemperaturC != nil {
			s += fmt.Sprintf(", %d °C", *e.MDC.TemperaturC)
		}
		p = append(p, s)
	case e.Schnittstellen == 0:
		p = append(p, "✗ Keine serielle Schnittstelle (RS232) am Player")
	default:
		p = append(p, fmt.Sprintf("✗ Kein Display per RS232 (MDC) – %d Schnittstelle(n) gefragt; Kabel und „RS232C IN“ am Display prüfen", e.Schnittstellen))
	}
	switch {
	case e.CEC.Geraet == "":
		p = append(p, "✗ Kein CEC am Player")
	case e.CEC.Antwortet:
		s := "✓ Display per CEC"
		if e.CEC.Name != "" {
			s += ": " + e.CEC.Name
		}
		p = append(p, s+", "+map[string]string{"an": "an", "standby": "im Standby"}[e.CEC.Zustand])
	default:
		p = append(p, "✗ CEC am Player, Display antwortet nicht (am Display „Anynet+ (HDMI-CEC)“ einschalten)")
	}
	return strings.Join(p, " · ")
}

func anAus(an bool) string {
	if an {
		return "an"
	}
	return "aus"
}

// Ok: the player can control the display in at least one way.
func (e Ergebnis) Ok() bool { return e.MDC.Antwortet || e.CEC.Antwortet }

// Steuerung is the heartbeat summary (field display.steuerung).
type Steuerung struct {
	Art         string `json:"art"` // mdc, cec, keine
	Modell      string `json:"modell,omitempty"`
	An          *bool  `json:"an,omitempty"`
	Eingang     string `json:"eingang,omitempty"`
	TemperaturC *int   `json:"temperatur_c,omitempty"`
	Geprueft    string `json:"geprueft"`
}

var modellRe = regexp.MustCompile(`^[A-Za-z0-9 ._-]{1,40}$`)

// Steuerung sums the result up for the heartbeat; the model only when it is plain text.
func (e Ergebnis) Steuerung() Steuerung {
	s := Steuerung{Art: "keine", Geprueft: e.Zeit.UTC().Format(time.RFC3339)}
	switch {
	case e.MDC.Antwortet:
		an := e.MDC.An
		s.Art, s.An, s.Eingang, s.TemperaturC = "mdc", &an, e.MDC.Eingang, e.MDC.TemperaturC
		if modellRe.MatchString(e.MDC.Modell) {
			s.Modell = e.MDC.Modell
		}
	case e.CEC.Antwortet:
		an := e.CEC.Zustand == "an"
		s.Art, s.An = "cec", &an
		if modellRe.MatchString(e.CEC.Name) {
			s.Modell = e.CEC.Name
		}
	}
	return s
}

// ErrKeinWeg: neither RS232 nor HDMI-CEC is available on this device.
var ErrKeinWeg = errors.New("keine Display-Steuerung (weder RS232 noch HDMI-CEC)")

// mdcZiel is the port and ID to switch over RS232: from the last check, else the one noted
// on the data partition (before the first check after a start).
func (p *Pruefer) mdcZiel() (string, byte, bool) {
	if e := p.Stand(); e != nil {
		if e.MDC.Antwortet {
			return e.MDC.Port, e.MDC.ID, true
		}
		return "", 0, false
	}
	return p.gemerkt()
}

// Steuerbar: the display can be switched – RS232 answered (or is noted) or there is a CEC
// adapter (configured or found).
func (p *Pruefer) Steuerbar() bool {
	if _, _, ok := p.mdcZiel(); ok {
		return true
	}
	return p.CECGeraetFinden() != ""
}

// Schalten switches the display on or off: over RS232 (MDC power, command 0x11) when the
// display answered there, otherwise or when that fails over HDMI-CEC. It returns the way
// used ("RS232" or "HDMI-CEC").
func (p *Pruefer) Schalten(ctx context.Context, an bool) (string, error) {
	var fehler []string
	if pfad, id, ok := p.mdcZiel(); ok && p.Oeffnen != nil {
		err := p.mdcSchalten(pfad, id, an)
		if err == nil {
			p.mu.Lock()
			if p.stand != nil && p.stand.MDC.Antwortet {
				p.stand.MDC.An = an
			}
			p.mu.Unlock()
			return "RS232", nil
		}
		fehler = append(fehler, "RS232: "+err.Error())
	}
	if g := p.CECGeraetFinden(); g != "" && pfadRe.MatchString(g) && p.Run != nil {
		c, cancel := context.WithTimeout(ctx, 15*time.Second)
		defer cancel()
		was := "--standby"
		if an {
			was = "--image-view-on"
		}
		_, _ = p.Run(c, "cec-ctl", "-d", g, "--playback")
		_, err := p.Run(c, "cec-ctl", "-d", g, "--to", "0", was)
		if err == nil {
			p.mu.Lock()
			if p.stand != nil && p.stand.CEC.Antwortet {
				p.stand.CEC.Zustand = map[bool]string{true: "an", false: "standby"}[an]
			}
			p.mu.Unlock()
			return "HDMI-CEC", nil
		}
		fehler = append(fehler, "HDMI-CEC: "+err.Error())
	}
	if len(fehler) == 0 {
		return "", ErrKeinWeg
	}
	return "", errors.New(strings.Join(fehler, "; "))
}

// mdcSchalten sends power on (0x01) or off (0x00); the display confirms with ACK.
func (p *Pruefer) mdcSchalten(pfad string, id byte, an bool) error {
	p.port.Lock()
	defer p.port.Unlock()
	port, err := p.Oeffnen(pfad)
	if err != nil {
		return err
	}
	defer port.Close()
	wert := byte(0x00)
	if an {
		wert = 0x01
	}
	d := &mdc.Display{Port: port, ID: id}
	_, err = d.Frage(mdc.CmdStrom, wert)
	return err
}

// Kurz is the display line of the info panel (Strg+Alt+I): how the player switches the
// display and whether the IT switched it off.
func Kurz(e *Ergebnis, steuerbar, aus bool) string {
	var s string
	switch {
	case e != nil && e.MDC.Antwortet:
		s = "steuerbar per RS232"
	case e != nil && e.CEC.Antwortet:
		s = "steuerbar per HDMI-CEC"
	case steuerbar:
		s = "steuerbar (noch nicht geprüft)"
	default:
		s = "nicht steuerbar"
	}
	if aus {
		s += ", von der IT ausgeschaltet"
	}
	return s
}

// Soll is what the display should be: on (outside the shutdown time, not switched off by
// the IT) and on which input ("" = do not correct).
type Soll struct {
	An      bool
	Eingang string
}

// Korrektur is the last correction of the display watch, for the heartbeat
// (display.korrektur): switched on, to standby, or another input.
type Korrektur struct {
	Zeit    string `json:"zeit"`
	Art     string `json:"art"` // an, standby, eingang
	Eingang string `json:"eingang,omitempty"`
	Vorher  string `json:"vorher,omitempty"`
}

// LetzteKorrektur returns the last correction (nil if none since the start).
func (p *Pruefer) LetzteKorrektur() *Korrektur {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.korrektur == nil {
		return nil
	}
	k := *p.korrektur
	return &k
}

// Angleichen asks the display over RS232 and corrects power and input (spec: display
// watch every 5 minutes, 0.110.0). Only with RS232: CEC cannot read the input reliably.
// The input is corrected only when the display was already on (a display just waking up
// may refuse it); the next run does it then. Returns the correction or nil.
func (p *Pruefer) Angleichen(soll Soll) (*Korrektur, error) {
	pfad, id, ok := p.mdcZiel()
	if !ok || p.Oeffnen == nil {
		return nil, nil
	}
	p.port.Lock()
	defer p.port.Unlock()
	port, err := p.Oeffnen(pfad)
	if err != nil {
		return nil, err
	}
	defer port.Close()
	d := &mdc.Display{Port: port, ID: id}
	st, err := d.Status()
	if err != nil {
		return nil, err
	}
	var k *Korrektur
	jetzt := p.now().UTC().Format(time.RFC3339)
	switch {
	case st.An != soll.An:
		wert, art := byte(0x00), "standby"
		if soll.An {
			wert, art = 0x01, "an"
		}
		if _, err := d.Frage(mdc.CmdStrom, wert); err != nil {
			return nil, err
		}
		k = &Korrektur{Zeit: jetzt, Art: art}
		st.An = soll.An
	case st.An && soll.Eingang != "" && mdc.EingangName(st.Eingang) != soll.Eingang:
		code, ok := mdc.EingangCode(soll.Eingang)
		if !ok {
			return nil, fmt.Errorf("unbekannter Eingang %q", soll.Eingang)
		}
		if _, err := d.Frage(mdc.CmdEingang, code); err != nil {
			return nil, err
		}
		k = &Korrektur{Zeit: jetzt, Art: "eingang", Eingang: soll.Eingang, Vorher: mdc.EingangName(st.Eingang)}
		st.Eingang = code
	}
	p.mu.Lock()
	if p.stand != nil && p.stand.MDC.Antwortet {
		p.stand.MDC.An, p.stand.MDC.Eingang = st.An, mdc.EingangName(st.Eingang)
	}
	if k != nil {
		p.korrektur = k
	}
	p.mu.Unlock()
	return k, nil
}
