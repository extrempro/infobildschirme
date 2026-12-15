package mdc

import (
	"bufio"
	"bytes"
	"errors"
	"net"
	"testing"
)

// Simulator plays a display: it answers requests with the values in `werte`.
type Simulator struct {
	ID    byte
	Werte map[byte][]byte
	Nak   map[byte]bool
	// Kaputt flips the checksum of every answer.
	Kaputt bool
}

// Antwort builds the answer frame for a request.
func (s *Simulator) Antwort(cmd byte) []byte {
	werte := s.Werte[cmd]
	if s.Nak[cmd] {
		werte = []byte{0x01}
	}
	b := AntwortRahmen(s.ID, cmd, !s.Nak[cmd], werte)
	if s.Kaputt {
		b[len(b)-1]++
	}
	return b
}

// Starten serves requests on the display end of a pipe until it is closed.
func (s *Simulator) Starten(c net.Conn) {
	go func() {
		r := bufio.NewReader(c)
		for {
			k := make([]byte, 4)
			if _, err := ioReadFull(r, k); err != nil {
				return
			}
			rest := make([]byte, int(k[3])+1)
			if _, err := ioReadFull(r, rest); err != nil {
				return
			}
			if k[2] != s.ID && k[2] != Broadcast {
				continue // another ID: no answer
			}
			// noise before the answer is skipped by the reader
			_, _ = c.Write(append([]byte{0x00, 0x13}, s.Antwort(k[1])...))
		}
	}()
}

func ioReadFull(r *bufio.Reader, b []byte) (int, error) {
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

func qm43() *Simulator {
	return &Simulator{Werte: map[byte][]byte{
		CmdStatus:   {0x01, 0x10, 0x00, 0x21, 0x00, 0x00, 0x00},
		CmdModell:   []byte("QM43C\x00\x00"),
		CmdSerie:    append([]byte("SERIE-0000001"), 0, 0, 0, 0, 0),
		CmdSoftware: []byte("S-TEST-1000.0 "),
		CmdAnzeige:  {0, 0, 0, 0, 41, 0},
	}}
}

func TestBefehl(t *testing.T) {
	// example of the specification: 0x11, 0xFE, 0x01, 0x01 → checksum 0x11
	if got := Befehl(0x11, 0xFE, 0x01); !bytes.Equal(got, []byte{0xAA, 0x11, 0xFE, 0x01, 0x01, 0x11}) {
		t.Fatalf("% X", got)
	}
	if got := Befehl(CmdStatus, 0); !bytes.Equal(got, []byte{0xAA, 0x00, 0x00, 0x00, 0x00}) {
		t.Fatalf("% X", got)
	}
}

func TestDisplay(t *testing.T) {
	player, display := net.Pipe()
	defer player.Close()
	qm43().Starten(display)
	d := &Display{Port: player}
	st, err := d.Status()
	if err != nil || !st.An || EingangName(st.Eingang) != "HDMI 1" {
		t.Fatalf("%+v %v", st, err)
	}
	if m, err := d.Text(CmdModell); err != nil || m != "QM43C" {
		t.Fatalf("%q %v", m, err)
	}
	if s, _ := d.Text(CmdSerie); s != "SERIE-0000001" {
		t.Fatalf("%q", s)
	}
	if g, ok, err := d.Temperatur(); err != nil || !ok || g != 41 {
		t.Fatalf("%d %v %v", g, ok, err)
	}
}

func TestDisplayFehler(t *testing.T) {
	sim := qm43()
	sim.Nak = map[byte]bool{CmdModell: true}
	sim.Werte[CmdAnzeige] = []byte{0, 0, 0, 0, 0xFF, 0}
	player, display := net.Pipe()
	defer player.Close()
	sim.Starten(display)
	d := &Display{Port: player}
	if _, err := d.Text(CmdModell); !errors.Is(err, ErrNak) {
		t.Fatalf("Nak: %v", err)
	}
	if _, ok, err := d.Temperatur(); ok || err != nil {
		t.Fatalf("unbekannte Temperatur: %v %v", ok, err)
	}
	// another ID: no answer, the deadline ends the wait
	d2 := &Display{Port: player, ID: 5}
	if _, err := d2.Status(); err == nil {
		t.Fatal("Antwort ohne Display")
	}
}

func TestPruefsummeFalsch(t *testing.T) {
	sim := qm43()
	sim.Kaputt = true
	player, display := net.Pipe()
	defer player.Close()
	sim.Starten(display)
	if _, err := (&Display{Port: player}).Status(); !errors.Is(err, ErrPruefsumme) {
		t.Fatalf("%v", err)
	}
}

func TestLesbar(t *testing.T) {
	if got := Lesbar([]byte("  QM43C\x01\x1b[31m\x00rest")); got != "QM43C[31m" {
		t.Fatalf("%q", got)
	}
	if EingangName(0x99) != "Eingang 0x99" || EingangName(0x25) != "DisplayPort 1" {
		t.Fatal("Eingänge")
	}
}

func TestBroadcastLerntID(t *testing.T) {
	player, display := net.Pipe()
	defer player.Close()
	sim := qm43()
	sim.ID = 7
	sim.Starten(display)
	d := &Display{Port: player, ID: Broadcast}
	if _, err := d.Status(); err != nil || d.ID != 7 {
		t.Fatalf("ID %d %v", d.ID, err)
	}
	// from now on with its own ID
	if m, err := d.Text(CmdModell); err != nil || m != "QM43C" {
		t.Fatalf("%q %v", m, err)
	}
}

func TestEingangCode(t *testing.T) {
	for name, want := range map[string]byte{"HDMI 1": 0x21, "HDMI 2": 0x23, "DisplayPort 1": 0x25, "Eingang 0x2A": 0x2A} {
		if c, ok := EingangCode(name); !ok || c != want {
			t.Errorf("%s: %#x %v", name, c, ok)
		}
	}
	for _, name := range []string{"", "HDMI 9", "Eingang 0x21", "Eingang 0xZZ"} {
		if _, ok := EingangCode(name); ok {
			t.Errorf("%q angenommen", name)
		}
	}
}
