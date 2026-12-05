package ws

import (
	"bufio"
	"crypto/sha1" //nolint:gosec // RFC 6455 handshake
	"encoding/base64"
	"encoding/binary"
	"io"
	"net"
	"net/http"
)

// ServerConn is the server side of a WebSocket for tests of this module (the real
// server is the gateway in apps/server). It is not used by the agent itself.
type ServerConn struct {
	conn net.Conn
	rw   *bufio.ReadWriter
}

// Accept upgrades an HTTP request to a WebSocket (test helper).
func Accept(w http.ResponseWriter, r *http.Request) (*ServerConn, error) {
	hj, ok := w.(http.Hijacker)
	if !ok {
		return nil, http.ErrNotSupported
	}
	conn, rw, err := hj.Hijack()
	if err != nil {
		return nil, err
	}
	sum := sha1.Sum([]byte(r.Header.Get("Sec-WebSocket-Key") + guid)) //nolint:gosec // see import
	_, _ = rw.WriteString("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " +
		base64.StdEncoding.EncodeToString(sum[:]) + "\r\n\r\n")
	if err := rw.Flush(); err != nil {
		conn.Close()
		return nil, err
	}
	return &ServerConn{conn: conn, rw: rw}, nil
}

// Write sends an unmasked frame; payloads may be split by the caller into fragments.
func (s *ServerConn) Write(fin bool, op byte, payload []byte) error {
	head := []byte{op}
	if fin {
		head[0] |= 0x80
	}
	switch n := len(payload); {
	case n <= 125:
		head = append(head, byte(n))
	case n <= 0xFFFF:
		head = append(head, 126, byte(n>>8), byte(n))
	default:
		head = append(head, 127)
		head = binary.BigEndian.AppendUint64(head, uint64(n))
	}
	if _, err := s.rw.Write(append(head, payload...)); err != nil {
		return err
	}
	return s.rw.Flush()
}

// WriteText sends a text message.
func (s *ServerConn) WriteText(text string) error { return s.Write(true, opText, []byte(text)) }

// WriteClose sends a close frame with code.
func (s *ServerConn) WriteClose(code int) error {
	return s.Write(true, opClose, []byte{byte(code >> 8), byte(code)})
}

// Read returns the next frame from the client, unmasked.
func (s *ServerConn) Read() (op byte, payload []byte, err error) {
	var head [2]byte
	if _, err = io.ReadFull(s.rw, head[:]); err != nil {
		return
	}
	op = head[0] & 0x0F
	length := uint64(head[1] & 0x7F)
	switch length {
	case 126:
		var ext [2]byte
		if _, err = io.ReadFull(s.rw, ext[:]); err != nil {
			return
		}
		length = uint64(binary.BigEndian.Uint16(ext[:]))
	case 127:
		var ext [8]byte
		if _, err = io.ReadFull(s.rw, ext[:]); err != nil {
			return
		}
		length = binary.BigEndian.Uint64(ext[:])
	}
	var mask [4]byte
	if head[1]&0x80 != 0 {
		if _, err = io.ReadFull(s.rw, mask[:]); err != nil {
			return
		}
	}
	payload = make([]byte, length)
	if _, err = io.ReadFull(s.rw, payload); err != nil {
		return
	}
	for i := range payload {
		payload[i] ^= mask[i%4]
	}
	return
}

// Close closes the underlying connection.
func (s *ServerConn) Close() error { return s.conn.Close() }

// Frame types for tests.
const (
	OpContinuation = opContinuation
	OpText         = opText
	OpPing         = opPing
	OpPong         = opPong
	OpClose        = opClose
)
