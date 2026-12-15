package ws

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func serve(t *testing.T, fn func(s *ServerConn)) (url string, cfg *tls.Config) {
	t.Helper()
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/nein" {
			w.WriteHeader(http.StatusForbidden)
			return
		}
		s, err := Accept(w, r)
		if err != nil {
			t.Error(err)
			return
		}
		defer s.Close()
		fn(s)
	}))
	t.Cleanup(srv.Close)
	pool := x509.NewCertPool()
	pool.AddCert(srv.Certificate())
	return "wss" + strings.TrimPrefix(srv.URL, "https"), &tls.Config{RootCAs: pool, MinVersion: tls.VersionTLS13}
}

func dial(t *testing.T, url string, cfg *tls.Config) *Conn {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	c, err := Dial(ctx, url, cfg)
	if err != nil {
		t.Fatal(err)
	}
	return c
}

func TestTextPingFragmentsAndClose(t *testing.T) {
	big := strings.Repeat("ä", 300) // 600 bytes: 16-bit length
	url, cfg := serve(t, func(s *ServerConn) {
		op, payload, err := s.Read()
		if err != nil || op != OpText || string(payload) != "hallo "+big {
			t.Errorf("Server las op=%d %q %v", op, payload, err)
		}
		_ = s.Write(true, OpPing, []byte("p"))
		if op, payload, _ := s.Read(); op != OpPong || string(payload) != "p" {
			t.Errorf("kein Pong: op=%d %q", op, payload)
		}
		_ = s.Write(false, OpText, []byte("teil 1, "))
		_ = s.Write(true, OpContinuation, []byte("teil 2"))
		_ = s.WriteText(big)
		_ = s.WriteClose(4003)
		_, _, _ = s.Read()
	})
	c := dial(t, url, cfg)
	if err := c.WriteText("hallo " + big); err != nil {
		t.Fatal(err)
	}
	if got, err := c.ReadText(); err != nil || got != "teil 1, teil 2" {
		t.Fatalf("ReadText = %q, %v", got, err)
	}
	if got, err := c.ReadText(); err != nil || got != big {
		t.Fatalf("große Nachricht: %d Zeichen, %v", len(got), err)
	}
	_, err := c.ReadText()
	var ce *CloseError
	if !errors.As(err, &ce) || ce.Code != 4003 {
		t.Fatalf("erwartet Close 4003, bekam %v", err)
	}
}

func TestHandshakeRejected(t *testing.T) {
	url, cfg := serve(t, func(*ServerConn) {})
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_, err := Dial(ctx, url+"/nein", cfg)
	var he *HandshakeError
	if !errors.As(err, &he) || he.Status != http.StatusForbidden {
		t.Fatalf("erwartet HTTP 403, bekam %v", err)
	}
}

func TestRejectsOversizedAndUntrusted(t *testing.T) {
	url, cfg := serve(t, func(s *ServerConn) {
		_ = s.WriteText(strings.Repeat("x", MaxMessage+1))
		_, _, _ = s.Read()
	})
	c := dial(t, url, cfg)
	if _, err := c.ReadText(); err == nil {
		t.Fatal("zu große Nachricht angenommen")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if _, err := Dial(ctx, url, &tls.Config{RootCAs: x509.NewCertPool(), MinVersion: tls.VersionTLS13}); err == nil {
		t.Fatal("Server ohne vertrauenswürdiges Zertifikat angenommen")
	}
}

func TestReadDeadline(t *testing.T) {
	url, cfg := serve(t, func(s *ServerConn) { _, _, _ = s.Read() })
	c := dial(t, url, cfg)
	_ = c.SetReadDeadline(time.Now().Add(30 * time.Millisecond))
	if _, err := c.ReadText(); err == nil {
		t.Fatal("kein Fehler nach Ablauf der Wartezeit")
	}
	_ = c.Close(1000)
}

func TestReadIdlePingsKeepAlive(t *testing.T) {
	url, cfg := serve(t, func(s *ServerConn) {
		// only pings for three times the idle time, then a text
		for range 9 {
			time.Sleep(20 * time.Millisecond)
			if err := s.Write(true, OpPing, nil); err != nil {
				return
			}
		}
		_ = s.WriteText("da")
		_, _, _ = s.Read()
	})
	c := dial(t, url, cfg)
	defer c.Close(1000)
	c.SetReadIdle(60 * time.Millisecond)
	if text, err := c.ReadText(); err != nil || text != "da" {
		t.Fatalf("Pings halten die Verbindung nicht offen: %q %v", text, err)
	}
}

func TestReadIdleSilence(t *testing.T) {
	url, cfg := serve(t, func(s *ServerConn) { _, _, _ = s.Read() })
	c := dial(t, url, cfg)
	defer c.Close(1000)
	c.SetReadIdle(30 * time.Millisecond)
	if _, err := c.ReadText(); err == nil {
		t.Fatal("kein Fehler ohne jeden Rahmen")
	}
}

func TestWriteRejectsOversized(t *testing.T) {
	url, cfg := serve(t, func(s *ServerConn) { _, _, _ = s.Read() })
	c := dial(t, url, cfg)
	if err := c.WriteText(strings.Repeat("x", MaxMessage+1)); !errors.Is(err, ErrTooLarge) {
		t.Fatalf("erwartet ErrTooLarge, bekam %v", err)
	}
	_ = c.Close(1000)
}
