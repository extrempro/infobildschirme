// Package mdc speaks Samsung MDC (Multiple Display Control) over RS232 (spec 3.3): status,
// model, serial number, software and temperature of a signage display such as the QM43C.
// Frame: 0xAA, command, ID, data length, data, checksum (sum of the bytes after the header,
// low byte). Answer: 0xAA, 0xFF, ID, length, 'A' (ack) or 'N' (nak), command, values,
// checksum. Only fixed commands; nothing here comes from the server.
package mdc

import (
	"bufio"
	"errors"
	"fmt"
	"io"
	"strings"
	"time"
)

// Commands (MDC protocol).
const (
	CmdStatus    byte = 0x00
	CmdSerie     byte = 0x0B
	CmdAnzeige   byte = 0x0D // errors and temperature
	CmdSoftware  byte = 0x0E
	CmdStrom     byte = 0x11
	CmdEingang   byte = 0x14
	CmdModell    byte = 0x8A
	kopf         byte = 0xAA
	antwortKopf  byte = 0xFF
	ack          byte = 'A'
	nak          byte = 'N'
	maxDaten          = 64
	frist             = time.Second
	unbekanntTmp byte = 0xFF
)

// Port is the serial port (or a test double): read, write, a deadline per answer.
type Port interface {
	io.ReadWriter
	SetDeadline(time.Time) error
}

// Befehl builds a frame; without data it is a request ("get").
func Befehl(cmd, id byte, daten ...byte) []byte {
	b := append([]byte{kopf, cmd, id, byte(len(daten))}, daten...)
	return append(b, summe(b[1:]))
}

func summe(b []byte) byte {
	var s byte
	for _, x := range b {
		s += x
	}
	return s
}

// Antwort is an answer of the display.
type Antwort struct {
	ID     byte
	Ack    bool
	Befehl byte
	Werte  []byte
}

// Errors.
var (
	ErrPruefsumme = errors.New("MDC: Prüfsumme falsch")
	ErrNak        = errors.New("MDC: Display lehnt den Befehl ab")
	ErrFremd      = errors.New("MDC: Antwort passt nicht zur Anfrage")
)

// Lesen reads one answer; bytes before the header are skipped (noise on the line).
func Lesen(r *bufio.Reader) (Antwort, error) {
	var a Antwort
	for {
		b, err := r.ReadByte()
		if err != nil {
			return a, err
		}
		if b != kopf {
			continue
		}
		n, err := r.Peek(1)
		if err != nil {
			return a, err
		}
		if n[0] == antwortKopf {
			break
		}
	}
	kopfDaten := make([]byte, 3) // 0xFF, ID, length
	if _, err := io.ReadFull(r, kopfDaten); err != nil {
		return a, err
	}
	laenge := int(kopfDaten[2])
	if laenge < 2 || laenge > maxDaten {
		return a, ErrFremd
	}
	rest := make([]byte, laenge+1)
	if _, err := io.ReadFull(r, rest); err != nil {
		return a, err
	}
	if summe(append(kopfDaten, rest[:laenge]...)) != rest[laenge] {
		return a, ErrPruefsumme
	}
	a.ID, a.Ack, a.Befehl, a.Werte = kopfDaten[1], rest[0] == ack, rest[1], rest[2:laenge]
	if rest[0] != ack && rest[0] != nak {
		return a, ErrFremd
	}
	return a, nil
}

// Broadcast addresses every display on the line; a single display answers with its own ID.
const Broadcast byte = 0xFE

// Display is one display at a port with its MDC ID (usually 0 or 1).
type Display struct {
	Port Port
	ID   byte
	r    *bufio.Reader
}

// Frage sends a request and returns the values of the answer.
func (d *Display) Frage(cmd byte, daten ...byte) ([]byte, error) {
	if d.r == nil {
		d.r = bufio.NewReader(d.Port)
	}
	if err := d.Port.SetDeadline(time.Now().Add(frist)); err != nil {
		return nil, err
	}
	if _, err := d.Port.Write(Befehl(cmd, d.ID, daten...)); err != nil {
		return nil, err
	}
	a, err := Lesen(d.r)
	if err != nil {
		return nil, err
	}
	if a.Befehl != cmd || (a.ID != d.ID && d.ID != Broadcast) {
		return nil, ErrFremd
	}
	if d.ID == Broadcast {
		// all displays: the one that answered tells its own ID (0.110.0)
		d.ID = a.ID
	}
	if !a.Ack {
		return nil, ErrNak
	}
	return a.Werte, nil
}

// Status of the display.
type Status struct {
	An      bool
	Eingang byte
}

// Status reads power and input (command 0x00: power, volume, mute, input, …).
func (d *Display) Status() (Status, error) {
	w, err := d.Frage(CmdStatus)
	if err != nil {
		return Status{}, err
	}
	if len(w) < 4 {
		return Status{}, ErrFremd
	}
	return Status{An: w[0] == 0x01, Eingang: w[3]}, nil
}

// Text reads a text answer (model, serial number, software): printable ASCII, trimmed.
func (d *Display) Text(cmd byte) (string, error) {
	w, err := d.Frage(cmd)
	if err != nil {
		return "", err
	}
	return Lesbar(w), nil
}

// Lesbar keeps printable ASCII up to the first zero byte, trimmed, at most 40 characters.
func Lesbar(b []byte) string {
	var s strings.Builder
	for _, x := range b {
		if x == 0 {
			break
		}
		if x >= 0x20 && x < 0x7F {
			s.WriteByte(x)
		}
	}
	t := strings.TrimSpace(s.String())
	if len(t) > 40 {
		t = t[:40]
	}
	return t
}

// Temperatur reads the current temperature (command 0x0D, fifth value); ok is false when
// the display does not know it.
func (d *Display) Temperatur() (grad int, ok bool, err error) {
	w, err := d.Frage(CmdAnzeige)
	if err != nil {
		return 0, false, err
	}
	if len(w) < 5 || w[4] == unbekanntTmp {
		return 0, false, nil
	}
	return int(int8(w[4])), true, nil
}

var eingaenge = map[byte]string{
	0x14: "PC", 0x18: "DVI", 0x20: "MagicInfo",
	0x21: "HDMI 1", 0x22: "HDMI 1", 0x23: "HDMI 2", 0x24: "HDMI 2",
	0x25: "DisplayPort 1", 0x26: "DisplayPort 2", 0x27: "DisplayPort 3",
	0x31: "HDMI 3", 0x32: "HDMI 3", 0x33: "HDMI 4", 0x34: "HDMI 4",
}

// EingangName is the input in plain words ("HDMI 1"); unknown codes as hex.
func EingangName(code byte) string {
	if n, ok := eingaenge[code]; ok {
		return n
	}
	return fmt.Sprintf("Eingang 0x%02X", code)
}

// AntwortRahmen builds an answer as a display sends it (for test doubles of the display).
func AntwortRahmen(id, cmd byte, ok bool, werte []byte) []byte {
	status := ack
	if !ok {
		status = nak
	}
	b := append([]byte{kopf, antwortKopf, id, byte(2 + len(werte)), status, cmd}, werte...)
	return append(b, summe(b[1:]))
}

// EingangCode is the MDC code of an input name ("HDMI 1" → 0x21, "Eingang 0x2A" → 0x2A);
// for names with two codes (HDMI 1 / HDMI 1 PC) the lower one.
func EingangCode(name string) (byte, bool) {
	var best byte
	found := false
	for code, n := range eingaenge {
		if n == name && (!found || code < best) {
			best, found = code, true
		}
	}
	if found {
		return best, true
	}
	var c byte
	if _, err := fmt.Sscanf(name, "Eingang 0x%02X", &c); err == nil && name == EingangName(c) {
		return c, true
	}
	return 0, false
}
