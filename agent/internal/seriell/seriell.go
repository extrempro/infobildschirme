//go:build linux

// Package seriell opens a serial port (onboard /dev/ttyS*, USB adapter /dev/ttyUSB*) raw
// with 9600 baud, 8 data bits, no parity, 1 stop bit and no flow control – the setting of
// Samsung MDC over RS232 (spec 3.3). No dependency: termios through the syscall package.
package seriell

import (
	"errors"
	"os"
	"syscall"
	"unsafe"
)

// Open opens the port for reading and writing. The file supports deadlines
// (SetDeadline), so a display that does not answer never blocks the caller.
func Open(path string) (*os.File, error) {
	f, err := os.OpenFile(path, os.O_RDWR|syscall.O_NOCTTY|syscall.O_NONBLOCK, 0)
	if err != nil {
		return nil, err
	}
	rc, err := f.SyscallConn()
	if err != nil {
		f.Close()
		return nil, err
	}
	var setErr error
	err = rc.Control(func(fd uintptr) { setErr = roh(fd) })
	if err == nil {
		err = setErr
	}
	if err != nil {
		f.Close()
		return nil, err
	}
	return f, nil
}

// Bits of c_cflag missing in package syscall (Linux): baud mask, hardware flow control.
const (
	cbaud   = 0x100f
	crtscts = 0x80000000
)

// ErrKeinTerminal: the path is no serial port (e.g. a regular file).
var ErrKeinTerminal = errors.New("keine serielle Schnittstelle")

func roh(fd uintptr) error {
	var t syscall.Termios
	if _, _, e := syscall.Syscall(syscall.SYS_IOCTL, fd, syscall.TCGETS, uintptr(unsafe.Pointer(&t))); e != 0 {
		if e == syscall.ENOTTY {
			return ErrKeinTerminal
		}
		return e
	}
	t.Iflag &^= syscall.IGNBRK | syscall.BRKINT | syscall.PARMRK | syscall.ISTRIP | syscall.INLCR |
		syscall.IGNCR | syscall.ICRNL | syscall.IXON | syscall.IXOFF | syscall.IXANY
	t.Oflag &^= syscall.OPOST
	t.Lflag &^= syscall.ECHO | syscall.ECHONL | syscall.ICANON | syscall.ISIG | syscall.IEXTEN
	t.Cflag &^= syscall.CSIZE | syscall.PARENB | syscall.CSTOPB | crtscts | cbaud
	t.Cflag |= syscall.CS8 | syscall.CREAD | syscall.CLOCAL | syscall.B9600
	t.Ispeed, t.Ospeed = syscall.B9600, syscall.B9600
	t.Cc[syscall.VMIN], t.Cc[syscall.VTIME] = 0, 0
	if _, _, e := syscall.Syscall(syscall.SYS_IOCTL, fd, syscall.TCSETS, uintptr(unsafe.Pointer(&t))); e != 0 {
		return e
	}
	return nil
}
