// Package ws is a small WebSocket client (RFC 6455) on top of the standard library:
// text messages, ping/pong and close, over TLS. It covers what the gateway protocol
// needs (docs/gateway-protokoll.md) and keeps the agent free of third-party modules.
package ws

import (
	"bufio"
	"context"
	"crypto/rand"
	"crypto/sha1" //nolint:gosec // required by RFC 6455 for the handshake, not for security
	"crypto/tls"
	"encoding/base64"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"sync"
	"time"
)

const (
	opContinuation = 0x0
	opText         = 0x1
	opBinary       = 0x2
	opClose        = 0x8
	opPing         = 0x9
	opPong         = 0xA

	guid = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
)

// acceptKey computes the Sec-WebSocket-Accept value. RFC 6455 prescribes SHA-1 here; it
// only proves that the peer speaks WebSocket and protects nothing (TLS does that).
func acceptKey(key string) string {
	// nosemgrep: go.lang.security.audit.crypto.use_of_weak_crypto.use-of-sha1
	sum := sha1.Sum([]byte(key + guid)) //nolint:gosec // prescribed by RFC 6455
	return base64.StdEncoding.EncodeToString(sum[:])
}

// MaxMessage is the largest message accepted from the server.
const MaxMessage = 64 * 1024

// CloseError is returned by ReadText when the server closed the connection.
type CloseError struct {
	Code   int
	Reason string
}

func (e *CloseError) Error() string {
	return fmt.Sprintf("WebSocket geschlossen (%d %s)", e.Code, e.Reason)
}

// HandshakeError is returned by Dial when the server refuses the upgrade.
type HandshakeError struct{ Status int }

func (e *HandshakeError) Error() string {
	return fmt.Sprintf("WebSocket abgelehnt (HTTP %d)", e.Status)
}

// Conn is an open WebSocket connection. ReadText must be called from one goroutine;
// writes are safe from several.
type Conn struct {
	conn net.Conn
	br   *bufio.Reader
	wmu  sync.Mutex
	idle time.Duration
}

// Dial opens a wss:// connection with the given TLS configuration.
func Dial(ctx context.Context, rawURL string, cfg *tls.Config) (*Conn, error) {
	u, err := url.Parse(rawURL)
	if err != nil {
		return nil, err
	}
	if u.Scheme != "wss" {
		return nil, errors.New("nur wss:// wird unterstützt")
	}
	host := u.Host
	if u.Port() == "" {
		host = net.JoinHostPort(u.Hostname(), "443")
	}
	cfg = cfg.Clone()
	if cfg.ServerName == "" {
		cfg.ServerName = u.Hostname()
	}
	// WebSocket runs over HTTP/1.1.
	cfg.NextProtos = []string{"http/1.1"}
	dialer := &tls.Dialer{NetDialer: &net.Dialer{Timeout: 15 * time.Second, KeepAlive: 30 * time.Second}, Config: cfg}
	conn, err := dialer.DialContext(ctx, "tcp", host)
	if err != nil {
		return nil, err
	}
	if deadline, ok := ctx.Deadline(); ok {
		_ = conn.SetDeadline(deadline)
	} else {
		_ = conn.SetDeadline(time.Now().Add(20 * time.Second))
	}
	nonce := make([]byte, 16)
	if _, err := rand.Read(nonce); err != nil {
		conn.Close()
		return nil, err
	}
	key := base64.StdEncoding.EncodeToString(nonce)
	path := u.RequestURI()
	req := "GET " + path + " HTTP/1.1\r\nHost: " + u.Host + "\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n" +
		"Sec-WebSocket-Key: " + key + "\r\nSec-WebSocket-Version: 13\r\n\r\n"
	if _, err := io.WriteString(conn, req); err != nil {
		conn.Close()
		return nil, err
	}
	br := bufio.NewReader(conn)
	res, err := http.ReadResponse(br, &http.Request{Method: http.MethodGet})
	if err != nil {
		conn.Close()
		return nil, err
	}
	if res.StatusCode != http.StatusSwitchingProtocols {
		conn.Close()
		return nil, &HandshakeError{Status: res.StatusCode}
	}
	if res.Header.Get("Sec-WebSocket-Accept") != acceptKey(key) {
		conn.Close()
		return nil, errors.New("WebSocket: falsche Antwort auf den Handshake")
	}
	_ = conn.SetDeadline(time.Time{})
	return &Conn{conn: conn, br: br}, nil
}

// SetReadDeadline limits how long ReadText waits (also for pings from the server).
func (c *Conn) SetReadDeadline(t time.Time) error { return c.conn.SetReadDeadline(t) }

// SetReadIdle makes ReadText fail when no frame at all arrives for d; every frame (also a
// ping or pong) starts the wait again. 0 switches it off (0.107.0: before, a fixed deadline
// ended quiet but healthy connections whose only traffic were pings).
func (c *Conn) SetReadIdle(d time.Duration) { c.idle = d }

// ReadText returns the next text message. Pings are answered, pongs and binary
// messages are skipped. A close frame ends the connection with a *CloseError.
func (c *Conn) ReadText() (string, error) {
	var message []byte
	var messageOp byte
	for {
		if c.idle > 0 {
			_ = c.conn.SetReadDeadline(time.Now().Add(c.idle))
		}
		fin, op, payload, err := c.readFrame()
		if err != nil {
			return "", err
		}
		switch op {
		case opPing:
			if err := c.writeFrame(opPong, payload); err != nil {
				return "", err
			}
		case opPong:
		case opClose:
			ce := &CloseError{Code: 1005}
			if len(payload) >= 2 {
				ce.Code = int(binary.BigEndian.Uint16(payload))
				ce.Reason = string(payload[2:])
			}
			_ = c.writeFrame(opClose, payload[:min(len(payload), 2)])
			c.conn.Close()
			return "", ce
		case opText, opBinary, opContinuation:
			if op != opContinuation {
				message, messageOp = message[:0], op
			} else if messageOp == 0 {
				return "", errors.New("WebSocket: Fortsetzung ohne Anfang")
			}
			if len(message)+len(payload) > MaxMessage {
				return "", errors.New("WebSocket: Nachricht zu groß")
			}
			message = append(message, payload...)
			if fin {
				done := messageOp
				messageOp = 0
				if done == opText {
					return string(message), nil
				}
			}
		default:
			return "", fmt.Errorf("WebSocket: unbekannter Rahmen %#x", op)
		}
	}
}

func (c *Conn) readFrame() (fin bool, op byte, payload []byte, err error) {
	var head [2]byte
	if _, err = io.ReadFull(c.br, head[:]); err != nil {
		return
	}
	fin = head[0]&0x80 != 0
	if head[0]&0x70 != 0 {
		return false, 0, nil, errors.New("WebSocket: Erweiterungen werden nicht unterstützt")
	}
	op = head[0] & 0x0F
	if head[1]&0x80 != 0 {
		return false, 0, nil, errors.New("WebSocket: Rahmen vom Server ist maskiert")
	}
	length := uint64(head[1] & 0x7F)
	switch length {
	case 126:
		var ext [2]byte
		if _, err = io.ReadFull(c.br, ext[:]); err != nil {
			return
		}
		length = uint64(binary.BigEndian.Uint16(ext[:]))
	case 127:
		var ext [8]byte
		if _, err = io.ReadFull(c.br, ext[:]); err != nil {
			return
		}
		length = binary.BigEndian.Uint64(ext[:])
	}
	if length > MaxMessage {
		return false, 0, nil, errors.New("WebSocket: Rahmen zu groß")
	}
	if op >= 0x8 && (length > 125 || !fin) {
		return false, 0, nil, errors.New("WebSocket: ungültiger Steuerrahmen")
	}
	payload = make([]byte, length)
	_, err = io.ReadFull(c.br, payload)
	return
}

// WriteText sends a text message.
func (c *Conn) WriteText(text string) error {
	return c.writeFrame(opText, []byte(text))
}

// ErrTooLarge is returned for messages above MaxMessage (the gateway accepts 64 KiB).
var ErrTooLarge = errors.New("WebSocket: Nachricht zu groß")

// Frames from the client are masked (RFC 6455, 5.3).
func (c *Conn) writeFrame(op byte, payload []byte) error {
	if len(payload) > MaxMessage {
		return ErrTooLarge
	}
	frame := make([]byte, 0, MaxMessage+14)
	frame = append(frame, 0x80|op)
	switch n := len(payload); {
	case n <= 125:
		frame = append(frame, 0x80|byte(n))
	case n <= 0xFFFF:
		frame = append(frame, 0x80|126, byte(n>>8), byte(n))
	default:
		frame = append(frame, 0x80|127)
		frame = binary.BigEndian.AppendUint64(frame, uint64(n))
	}
	var mask [4]byte
	if _, err := rand.Read(mask[:]); err != nil {
		return err
	}
	frame = append(frame, mask[:]...)
	for i, b := range payload {
		frame = append(frame, b^mask[i%4])
	}
	c.wmu.Lock()
	defer c.wmu.Unlock()
	_ = c.conn.SetWriteDeadline(time.Now().Add(15 * time.Second))
	_, err := c.conn.Write(frame)
	return err
}

// Close sends a close frame with the code and closes the connection.
func (c *Conn) Close(code int) error {
	var payload [2]byte
	binary.BigEndian.PutUint16(payload[:], uint16(code))
	_ = c.writeFrame(opClose, payload[:])
	return c.conn.Close()
}
