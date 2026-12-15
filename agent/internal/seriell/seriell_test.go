//go:build linux

package seriell

import (
	"os"
	"path/filepath"
	"strconv"
	"syscall"
	"testing"
	"time"
	"unsafe"
)

// pty opens a pseudo terminal: the master end plays the display, the slave is the port.
func pty(t *testing.T) (*os.File, string) {
	t.Helper()
	m, err := os.OpenFile("/dev/ptmx", os.O_RDWR|syscall.O_NOCTTY, 0)
	if err != nil {
		t.Skipf("kein /dev/ptmx: %v", err)
	}
	t.Cleanup(func() { m.Close() })
	var entsperren int32
	if _, _, e := syscall.Syscall(syscall.SYS_IOCTL, m.Fd(), syscall.TIOCSPTLCK, uintptr(unsafe.Pointer(&entsperren))); e != 0 {
		t.Skipf("pty: %v", e)
	}
	var n uint32
	if _, _, e := syscall.Syscall(syscall.SYS_IOCTL, m.Fd(), syscall.TIOCGPTN, uintptr(unsafe.Pointer(&n))); e != 0 {
		t.Skipf("pty: %v", e)
	}
	return m, "/dev/pts/" + strconv.Itoa(int(n))
}

func TestOpenRohUndMitFrist(t *testing.T) {
	m, pfad := pty(t)
	p, err := Open(pfad)
	if err != nil {
		t.Fatal(err)
	}
	defer p.Close()
	// raw: bytes like 0x0D and 0x11 (XON) arrive unchanged
	if _, err := m.Write([]byte{0xAA, 0x0D, 0x11, 0x0A}); err != nil {
		t.Fatal(err)
	}
	buf := make([]byte, 4)
	_ = p.SetDeadline(time.Now().Add(time.Second))
	if _, err := ioReadFull(p, buf); err != nil || buf[1] != 0x0D || buf[2] != 0x11 || buf[3] != 0x0A {
		t.Fatalf("%v %x", err, buf)
	}
	// nothing more: the deadline ends the read
	_ = p.SetDeadline(time.Now().Add(50 * time.Millisecond))
	if _, err := p.Read(buf); err == nil {
		t.Fatal("Lesen ohne Daten kehrt nicht zurück")
	}
}

func TestOpenKeineSchnittstelle(t *testing.T) {
	f := filepath.Join(t.TempDir(), "datei")
	_ = os.WriteFile(f, nil, 0o644)
	if _, err := Open(f); err == nil {
		t.Fatal("Datei als Schnittstelle angenommen")
	}
}

func ioReadFull(f *os.File, b []byte) (int, error) {
	n := 0
	for n < len(b) {
		k, err := f.Read(b[n:])
		n += k
		if err != nil {
			return n, err
		}
	}
	return n, nil
}
