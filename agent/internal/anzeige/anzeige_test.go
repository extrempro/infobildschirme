package anzeige

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/extrempro/infobildschirme/agent/internal/mdc"
)

// display answers MDC requests on the far end of a pipe (ID 1, a QM43C at HDMI 2).
func display(c net.Conn, id byte) {
	werte := map[byte][]byte{
		mdc.CmdStatus:   {0x01, 0x10, 0x00, 0x23, 0x00, 0x00, 0x00},
		mdc.CmdModell:   []byte("QM43C"),
		mdc.CmdSerie:    []byte("SERIE-1"),
		mdc.CmdSoftware: []byte("S-TEST-1"),
		mdc.CmdAnzeige:  {0, 0, 0, 0, 38, 0},
	}
	go func() {
		r := bufio.NewReader(c)
		for {
			k := make([]byte, 5)
			if _, err := io(r, k); err != nil {
				return
			}
			if k[2] != id {
				continue
			}
			_, _ = c.Write(mdc.AntwortRahmen(id, k[1], true, werte[k[1]]))
		}
	}()
}

func io(r *bufio.Reader, b []byte) (int, error) {
	n := 0
	for n < len(b) {
		k, err := r.Read(b[n:])
		n += k
		if err != nil {
			return n, err
		}
	}
	return n, nil
}

type pipePort struct{ net.Conn }

func baum(t *testing.T) (sys, dev string) {
	t.Helper()
	root := t.TempDir()
	sys, dev = filepath.Join(root, "sys"), filepath.Join(root, "dev")
	for name, typ := range map[string]string{"ttyS0": "4", "ttyS1": "0", "ttyS2": "4"} {
		d := filepath.Join(sys, "class/tty", name)
		_ = os.MkdirAll(d, 0o755)
		_ = os.WriteFile(filepath.Join(d, "type"), []byte(typ+"\n"), 0o644)
	}
	_ = os.MkdirAll(filepath.Join(dev, "serial/by-id"), 0o755)
	_ = os.WriteFile(filepath.Join(dev, "serial/by-id/usb-Adapter-if00-port0"), nil, 0o644)
	return sys, dev
}

func TestKandidaten(t *testing.T) {
	sys, dev := baum(t)
	p := &Pruefer{SysRoot: sys, DevRoot: dev, Merker: filepath.Join(t.TempDir(), "mdc")}
	got := p.Kandidaten()
	want := []string{dev + "/ttyS0", dev + "/ttyS2", dev + "/serial/by-id/usb-Adapter-if00-port0"}
	if !slices.Equal(got, want) {
		t.Fatalf("%v", got)
	}
	// the remembered port first, no duplicate
	_ = os.WriteFile(p.Merker, []byte(dev+"/ttyS2 1\n"), 0o644)
	if got := p.Kandidaten(); got[0] != dev+"/ttyS2" || len(got) != 3 {
		t.Fatalf("mit Merker: %v", got)
	}
	// agent.env: only this port; a strange value none at all
	p.MDCPort = "/dev/ttyS3"
	if got := p.Kandidaten(); !slices.Equal(got, []string{"/dev/ttyS3"}) {
		t.Fatalf("%v", got)
	}
	p.MDCPort = "/dev/ttyS3; reboot"
	if got := p.Kandidaten(); len(got) != 0 {
		t.Fatalf("%v", got)
	}
}

func TestPruefenFindetDisplay(t *testing.T) {
	sys, dev := baum(t)
	var gefragt []string
	p := &Pruefer{SysRoot: sys, DevRoot: dev, Merker: filepath.Join(t.TempDir(), "mdc"),
		Now: func() time.Time { return time.Date(2026, 12, 15, 9, 0, 0, 0, time.UTC) },
		Oeffnen: func(pfad string) (Port, error) {
			gefragt = append(gefragt, filepath.Base(pfad))
			if !strings.HasSuffix(pfad, "ttyS2") {
				player, _ := net.Pipe() // nobody answers
				return pipePort{player}, nil
			}
			player, d := net.Pipe()
			display(d, 1)
			return pipePort{player}, nil
		}}
	e := p.Pruefen(context.Background())
	if !e.MDC.Antwortet || e.MDC.ID != 1 || e.MDC.Modell != "QM43C" || e.MDC.Eingang != "HDMI 2" || *e.MDC.TemperaturC != 38 {
		t.Fatalf("%+v", e.MDC)
	}
	if !slices.Equal(gefragt, []string{"ttyS0", "ttyS2"}) {
		t.Fatalf("gefragt: %v", gefragt)
	}
	if raw, _ := os.ReadFile(p.Merker); strings.TrimSpace(string(raw)) != dev+"/ttyS2 1" {
		t.Fatalf("Merker: %q", raw)
	}
	text := e.Text()
	for _, w := range []string{"✓ Display per RS232 (MDC) an ttyS2: QM43C, an, Eingang HDMI 2, 38 °C", "✗ Kein CEC am Player"} {
		if !strings.Contains(text, w) {
			t.Errorf("fehlt %q in %q", w, text)
		}
	}
	s := e.Steuerung()
	if s.Art != "mdc" || s.Modell != "QM43C" || !*s.An || s.Geprueft != "2026-12-15T09:00:00Z" {
		t.Fatalf("%+v", s)
	}
	if !e.Ok() || p.Stand() == nil {
		t.Fatal("Stand")
	}
}

func TestPruefenOhneSchnittstelle(t *testing.T) {
	root := t.TempDir()
	p := &Pruefer{SysRoot: root, DevRoot: root, Oeffnen: func(string) (Port, error) { return nil, errors.New("x") }}
	e := p.Pruefen(context.Background())
	if e.Ok() || !strings.Contains(e.Text(), "Keine serielle Schnittstelle") || e.Steuerung().Art != "keine" {
		t.Fatalf("%+v %s", e, e.Text())
	}
}

func TestCEC(t *testing.T) {
	root := t.TempDir()
	_ = os.WriteFile(filepath.Join(root, "cec0"), nil, 0o644)
	antworten := map[string]string{
		"--give-device-power-status": "Transmit from Playback Device 1 to TV (4 to 0):\n\tpwr-state: standby (0x01)\n",
		"--give-osd-name":            "\tname: Display A\n",
	}
	var aufrufe []string
	p := &Pruefer{SysRoot: root, DevRoot: root, Run: func(_ context.Context, name string, a ...string) ([]byte, error) {
		aufrufe = append(aufrufe, strings.Join(a, " "))
		return []byte(antworten[a[len(a)-1]]), nil
	}}
	e := p.Pruefen(context.Background())
	if !e.CEC.Antwortet || e.CEC.Zustand != "standby" || e.CEC.Name != "Display A" || e.CEC.Geraet != root+"/cec0" {
		t.Fatalf("%+v", e.CEC)
	}
	if !strings.Contains(e.Text(), "✓ Display per CEC: Display A, im Standby") || e.Steuerung().Art != "cec" {
		t.Fatalf("%s", e.Text())
	}
	if !strings.HasPrefix(aufrufe[0], "-d "+root+"/cec0 --playback") {
		t.Fatalf("%v", aufrufe)
	}
	// TV does not answer
	antworten["--give-device-power-status"] = "Transmit from Playback Device 1 to TV (4 to 0):\n\tTx, Not Acknowledged (4), Max Retries\n"
	e = p.Pruefen(context.Background())
	if e.CEC.Antwortet || !strings.Contains(e.Text(), "Display antwortet nicht") {
		t.Fatalf("%+v", e.CEC)
	}
}

// schalter answers a power command (0x11 with one data byte) and notes the value.
func schalter(c net.Conn, id byte, werte chan<- byte) {
	go func() {
		r := bufio.NewReader(c)
		k := make([]byte, 6)
		if _, err := io(r, k); err != nil {
			return
		}
		if k[1] == mdc.CmdStrom && k[2] == id && k[3] == 1 {
			werte <- k[4]
			_, _ = c.Write(mdc.AntwortRahmen(id, mdc.CmdStrom, true, []byte{k[4]}))
		}
	}()
}

func TestSchaltenRS232(t *testing.T) {
	sys, dev := baum(t)
	merker := filepath.Join(t.TempDir(), "mdc")
	_ = os.WriteFile(merker, []byte(dev+"/ttyS2 1\n"), 0o644)
	werte := make(chan byte, 2)
	p := &Pruefer{SysRoot: sys, DevRoot: dev, Merker: merker,
		Oeffnen: func(pfad string) (Port, error) {
			player, d := net.Pipe()
			schalter(d, 1, werte)
			return pipePort{player}, nil
		},
		Run: func(context.Context, string, ...string) ([]byte, error) {
			t.Fatal("CEC trotz RS232")
			return nil, nil
		}}
	if !p.Steuerbar() {
		t.Fatal("gemerkter Anschluss gilt nicht als steuerbar")
	}
	for _, an := range []bool{false, true} {
		weg, err := p.Schalten(context.Background(), an)
		if err != nil || weg != "RS232" {
			t.Fatalf("%v %q %v", an, weg, err)
		}
		want := byte(0)
		if an {
			want = 1
		}
		if got := <-werte; got != want {
			t.Fatalf("Wert %d statt %d", got, want)
		}
	}
}

func TestSchaltenRueckfallCEC(t *testing.T) {
	sys, dev := baum(t)
	_ = os.WriteFile(filepath.Join(dev, "cec0"), nil, 0o644)
	merker := filepath.Join(t.TempDir(), "mdc")
	_ = os.WriteFile(merker, []byte(dev+"/ttyS2 1\n"), 0o644)
	var aufrufe []string
	p := &Pruefer{SysRoot: sys, DevRoot: dev, Merker: merker,
		Oeffnen: func(string) (Port, error) { return nil, errors.New("belegt") },
		Run: func(_ context.Context, _ string, a ...string) ([]byte, error) {
			aufrufe = append(aufrufe, strings.Join(a, " "))
			return nil, nil
		}}
	weg, err := p.Schalten(context.Background(), false)
	if err != nil || weg != "HDMI-CEC" || !strings.HasSuffix(aufrufe[len(aufrufe)-1], "--to 0 --standby") {
		t.Fatalf("%q %v %v", weg, err, aufrufe)
	}
	p.Run = func(context.Context, string, ...string) ([]byte, error) { return nil, errors.New("kein TV") }
	if _, err := p.Schalten(context.Background(), true); err == nil ||
		!strings.Contains(err.Error(), "RS232: belegt") || !strings.Contains(err.Error(), "HDMI-CEC: kein TV") {
		t.Fatalf("%v", err)
	}
}

func TestSchaltenOhneWeg(t *testing.T) {
	root := t.TempDir()
	p := &Pruefer{SysRoot: root, DevRoot: root}
	if p.Steuerbar() {
		t.Fatal("steuerbar ohne alles")
	}
	if _, err := p.Schalten(context.Background(), true); !errors.Is(err, ErrKeinWeg) {
		t.Fatalf("%v", err)
	}
	// a check without RS232 answer: the noted port no longer counts
	merker := filepath.Join(t.TempDir(), "mdc")
	_ = os.WriteFile(merker, []byte(root+"/ttyS0 0\n"), 0o644)
	p.Merker = merker
	p.Oeffnen = func(string) (Port, error) { return nil, errors.New("x") }
	p.Pruefen(context.Background())
	if p.Steuerbar() {
		t.Fatal("nach Prüfung ohne Antwort weiter steuerbar")
	}
}

func TestKurz(t *testing.T) {
	mdcE := &Ergebnis{MDC: MDC{Antwortet: true}}
	cecE := &Ergebnis{CEC: CEC{Antwortet: true}}
	for _, c := range []struct {
		e              *Ergebnis
		steuerbar, aus bool
		want           string
	}{
		{mdcE, true, true, "steuerbar per RS232, von der IT ausgeschaltet"},
		{cecE, true, false, "steuerbar per HDMI-CEC"},
		{nil, true, false, "steuerbar (noch nicht geprüft)"},
		{&Ergebnis{}, false, false, "nicht steuerbar"},
	} {
		if got := Kurz(c.e, c.steuerbar, c.aus); got != c.want {
			t.Errorf("%q statt %q", got, c.want)
		}
	}
}

// samsung is a display with state: power and input; it answers status, power and input.
type samsung struct {
	mu      sync.Mutex
	id      byte
	an      bool
	eingang byte
	befehle []string
}

func (s *samsung) bedienen(c net.Conn) {
	go func() {
		r := bufio.NewReader(c)
		for {
			k := make([]byte, 4)
			if _, err := io(r, k); err != nil {
				return
			}
			rest := make([]byte, int(k[3])+1)
			if _, err := io(r, rest); err != nil {
				return
			}
			if k[2] != s.id && k[2] != mdc.Broadcast {
				continue
			}
			s.mu.Lock()
			var werte []byte
			switch {
			case k[1] == mdc.CmdStatus:
				an := byte(0)
				if s.an {
					an = 1
				}
				werte = []byte{an, 0x10, 0x00, s.eingang, 0, 0, 0}
			case k[1] == mdc.CmdStrom && k[3] == 1:
				s.an = rest[0] == 1
				s.befehle = append(s.befehle, fmt.Sprintf("strom %d", rest[0]))
				werte = []byte{rest[0]}
			case k[1] == mdc.CmdEingang && k[3] == 1:
				s.eingang = rest[0]
				s.befehle = append(s.befehle, fmt.Sprintf("eingang %#x", rest[0]))
				werte = []byte{rest[0]}
			}
			s.mu.Unlock()
			_, _ = c.Write(mdc.AntwortRahmen(s.id, k[1], true, werte))
		}
	}()
}

func (s *samsung) gesehen() []string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return append([]string(nil), s.befehle...)
}

func TestAngleichen(t *testing.T) {
	sys, dev := baum(t)
	merker := filepath.Join(t.TempDir(), "mdc")
	_ = os.WriteFile(merker, []byte(dev+"/ttyS2 3\n"), 0o644)
	d := &samsung{id: 3, an: false, eingang: 0x23}
	p := &Pruefer{SysRoot: sys, DevRoot: dev, Merker: merker,
		Now: func() time.Time { return time.Date(2026, 12, 15, 9, 0, 0, 0, time.UTC) },
		Oeffnen: func(string) (Port, error) {
			player, x := net.Pipe()
			d.bedienen(x)
			return pipePort{player}, nil
		}}
	soll := Soll{An: true, Eingang: "HDMI 1"}
	// off: first wake it up, the input follows in the next run
	k, err := p.Angleichen(soll)
	if err != nil || k == nil || k.Art != "an" {
		t.Fatalf("%+v %v", k, err)
	}
	k, err = p.Angleichen(soll)
	if err != nil || k == nil || k.Art != "eingang" || k.Vorher != "HDMI 2" || k.Eingang != "HDMI 1" {
		t.Fatalf("%+v %v", k, err)
	}
	// all as it should be: nothing to do
	if k, err := p.Angleichen(soll); err != nil || k != nil {
		t.Fatalf("%+v %v", k, err)
	}
	// shutdown time: to standby; no input correction while off
	if k, _ := p.Angleichen(Soll{An: false, Eingang: "HDMI 2"}); k == nil || k.Art != "standby" {
		t.Fatalf("%+v", k)
	}
	if got := strings.Join(d.gesehen(), ","); got != "strom 1,eingang 0x21,strom 0" {
		t.Fatalf("%s", got)
	}
	if l := p.LetzteKorrektur(); l == nil || l.Art != "standby" || l.Zeit != "2026-12-15T09:00:00Z" {
		t.Fatalf("%+v", l)
	}
	// without RS232: nothing
	q := &Pruefer{SysRoot: t.TempDir(), DevRoot: t.TempDir()}
	if k, err := q.Angleichen(soll); k != nil || err != nil {
		t.Fatal("ohne RS232 angeglichen")
	}
}

func TestPruefenMitBroadcast(t *testing.T) {
	sys, dev := baum(t)
	d := &samsung{id: 9, an: true, eingang: 0x21}
	p := &Pruefer{SysRoot: sys, DevRoot: dev, Merker: filepath.Join(t.TempDir(), "mdc"),
		Oeffnen: func(pfad string) (Port, error) {
			player, x := net.Pipe()
			if strings.HasSuffix(pfad, "ttyS0") {
				d.bedienen(x)
			}
			return pipePort{player}, nil
		}}
	e := p.Pruefen(context.Background())
	if !e.MDC.Antwortet || e.MDC.ID != 9 {
		t.Fatalf("%+v", e.MDC)
	}
	if raw, _ := os.ReadFile(p.Merker); strings.TrimSpace(string(raw)) != dev+"/ttyS0 9" {
		t.Fatalf("Merker %q", raw)
	}
}
