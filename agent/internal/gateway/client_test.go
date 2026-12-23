package gateway

import (
	"context"
	"crypto/ecdsa"
	"crypto/tls"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/extrempro/infobildschirme/agent/internal/diagnose"
	"github.com/extrempro/infobildschirme/agent/internal/keystore"
	"github.com/extrempro/infobildschirme/agent/internal/metrics"
	"github.com/extrempro/infobildschirme/agent/internal/testca"
	"github.com/extrempro/infobildschirme/agent/internal/ws"
)

// testGateway is a gateway with mutual TLS like the real one: TLS 1.3, client
// certificate required and checked against the CA.
type testGateway struct {
	t       *testing.T
	srv     *httptest.Server
	mu      sync.Mutex
	got     []map[string]any
	script  func(s *ws.ServerConn, g *testGateway)
	reject  int
	dialled int
}

func newGateway(t *testing.T, ca *testca.CA) *testGateway {
	g := &testGateway{t: t}
	g.srv = httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		g.mu.Lock()
		g.dialled++
		reject, script := g.reject, g.script
		g.mu.Unlock()
		if r.URL.Path != "/v1/verbinden" || len(r.TLS.PeerCertificates) == 0 {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		if reject != 0 {
			w.WriteHeader(reject)
			return
		}
		s, err := ws.Accept(w, r)
		if err != nil {
			t.Error(err)
			return
		}
		defer s.Close()
		script(s, g)
	}))
	clients := ca.RootPool()
	clients.AddCert(ca.Intermediate)
	g.srv.TLS = &tls.Config{
		Certificates: []tls.Certificate{ca.Server("localhost", "127.0.0.1")},
		ClientAuth:   tls.RequireAndVerifyClientCert,
		ClientCAs:    clients,
		MinVersion:   tls.VersionTLS13,
	}
	g.srv.StartTLS()
	t.Cleanup(g.srv.Close)
	return g
}

func (g *testGateway) url() string {
	return "wss" + strings.TrimPrefix(g.srv.URL, "https") + "/v1/verbinden"
}

// read returns the next JSON message from the player.
func (g *testGateway) read(s *ws.ServerConn) map[string]any {
	for {
		op, payload, err := s.Read()
		if err != nil {
			return nil
		}
		if op != ws.OpText {
			continue
		}
		var m map[string]any
		if err := json.Unmarshal(payload, &m); err != nil {
			g.t.Errorf("kein JSON: %q", payload)
		}
		g.mu.Lock()
		g.got = append(g.got, m)
		g.mu.Unlock()
		return m
	}
}

func newClient(t *testing.T, ca *testca.CA, g *testGateway) *Client {
	keys, err := keystore.OpenFile(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	chain := ca.Device(keys.Signer().Public().(*ecdsa.PublicKey))
	cfg, err := TLSConfig(chain, keys.Signer(), ca.RootPool())
	if err != nil {
		t.Fatal(err)
	}
	temp := 48.0
	return &Client{
		URL: g.url(), TLS: cfg, Version: "infobildschirme-agent/test", Image: "debian-13-test",
		Geraet:  map[string]any{"hersteller": "Hersteller A"},
		Metrics: func() metrics.Values { return metrics.Values{TemperaturC: &temp, ManifestVersion: "abc"} },
		Execute: func(_, b string) (bool, string) {
			if b == "identifizieren" {
				return true, ""
			}
			return false, "Unbekannter Befehl"
		},
		Log:       t.Logf,
		Heartbeat: 20 * time.Millisecond, MinBackoff: time.Millisecond, MaxBackoff: 5 * time.Millisecond,
	}
}

func TestSessionWithMutualTLS(t *testing.T) {
	ca := testca.New("Test")
	g := newGateway(t, ca)
	done := make(chan struct{})
	g.script = func(s *ws.ServerConn, g *testGateway) {
		hello := g.read(s)
		geraet, _ := hello["geraet"].(map[string]any)
		if hello["typ"] != "hello" || hello["version"] != "infobildschirme-agent/test" || hello["image"] != "debian-13-test" ||
			geraet["hersteller"] != "Hersteller A" {
			t.Errorf("hello: %v", hello)
		}
		hb := g.read(s)
		werte, _ := hb["messwerte"].(map[string]any)
		if hb["typ"] != "heartbeat" || werte["temperatur_c"] != 48.0 || werte["manifest_version"] != "abc" || len(werte) != 2 {
			t.Errorf("heartbeat: %v", hb)
		}
		_ = s.WriteText(`{"v":1,"typ":"manifest","version":"0123456789abcdef0123456789abcdef"}`)
		_ = s.WriteText(`{"v":1,"typ":"command","id":"11111111-1111-4111-8111-111111111111","befehl":"identifizieren"}`)
		_ = s.WriteText(`{"v":1,"typ":"command","id":"22222222-2222-4222-8222-222222222222","befehl":"formatieren"}`)
		_ = s.WriteText(`kein JSON`)
		acks := 0
		for acks < 2 {
			m := g.read(s)
			if m == nil {
				return
			}
			if m["typ"] != "ack" {
				continue // further heartbeats
			}
			acks++
			switch m["id"] {
			case "11111111-1111-4111-8111-111111111111":
				if m["ok"] != true {
					t.Errorf("ack: %v", m)
				}
			case "22222222-2222-4222-8222-222222222222":
				if m["ok"] != false || m["meldung"] != "Unbekannter Befehl" {
					t.Errorf("ack: %v", m)
				}
			}
		}
		_ = s.WriteClose(4003)
		close(done)
	}
	c := newClient(t, ca, g)
	var manifestVersion string
	c.OnManifest = func(v string) { manifestVersion = v }
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	// Close code 4003: locked, no reconnect.
	if err := c.Run(ctx); !errors.Is(err, ErrLocked) {
		t.Fatalf("Run endete mit %v, erwartet gesperrt", err)
	}
	<-done
	if manifestVersion != "0123456789abcdef0123456789abcdef" {
		t.Fatalf("Manifest-Version %q", manifestVersion)
	}
	if g.dialled != 1 {
		t.Fatalf("%d Verbindungen, erwartet 1 (nach Sperre nicht neu verbinden)", g.dialled)
	}
}

func TestSendsUpdateStandOnChange(t *testing.T) {
	ca := testca.New("Test")
	g := newGateway(t, ca)
	var mu sync.Mutex
	stand := map[string]string{"version": "0.12.0", "zustand": "laedt"}
	done := make(chan []map[string]any, 1)
	g.script = func(s *ws.ServerConn, g *testGateway) {
		var staende []map[string]any
		for len(staende) < 2 {
			m := g.read(s)
			if m == nil {
				return
			}
			if m["typ"] != "update_stand" {
				continue
			}
			staende = append(staende, m)
			mu.Lock()
			stand = map[string]string{"version": "0.12.0", "zustand": "bereit"}
			mu.Unlock()
		}
		_ = s.WriteClose(4003)
		done <- staende
	}
	c := newClient(t, ca, g)
	c.UpdateStand = func() any {
		mu.Lock()
		defer mu.Unlock()
		return stand
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = c.Run(ctx)
	staende := <-done
	if staende[0]["zustand"] != "laedt" || staende[1]["zustand"] != "bereit" || staende[0]["v"] != 1.0 {
		t.Fatalf("Meldungen: %v", staende)
	}
	// Unchanged states are not sent again with every heartbeat.
	g.mu.Lock()
	defer g.mu.Unlock()
	n := 0
	for _, m := range g.got {
		if m["typ"] == "update_stand" {
			n++
		}
	}
	if n != 2 {
		t.Fatalf("%d Meldungen update_stand, erwartet 2", n)
	}
}

func TestReconnectsAfterDrop(t *testing.T) {
	ca := testca.New("Test")
	g := newGateway(t, ca)
	sessions := make(chan int, 10)
	n := 0
	g.script = func(s *ws.ServerConn, g *testGateway) {
		g.read(s)
		n++
		sessions <- n
		// drop the connection without a close frame
	}
	c := newClient(t, ca, g)
	var reported atomic.Int32
	c.OnError = func(err error) {
		if err != nil {
			reported.Add(1)
		}
	}
	ctx, cancel := context.WithCancel(context.Background())
	finished := make(chan error, 1)
	go func() { finished <- c.Run(ctx) }()
	for i := 0; i < 3; i++ {
		select {
		case <-sessions:
		case <-time.After(5 * time.Second):
			t.Fatal("keine neue Verbindung nach Abbruch")
		}
	}
	cancel()
	if err := <-finished; !errors.Is(err, context.Canceled) {
		t.Fatalf("Run endete mit %v", err)
	}
	if reported.Load() < 2 {
		t.Fatalf("%d Abbrüche gemeldet, erwartet mindestens 2", reported.Load())
	}
}

// After a long outage the player is back soon: with the default limit the pause stays at 30 s
// plus jitter, however many attempts failed before.
func TestPauseIsLimited(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	var waits []int
	c := &Client{
		URL: "wss://127.0.0.1:1/v1/verbinden", TLS: &tls.Config{MinVersion: tls.VersionTLS13},
		MinBackoff: time.Hour, // far beyond the limit
		Log: func(_ string, args ...any) {
			waits = append(waits, args[1].(int))
			cancel()
		},
	}
	if err := c.Run(ctx); !errors.Is(err, context.Canceled) {
		t.Fatalf("Run endete mit %v", err)
	}
	if len(waits) != 1 || waits[0] < 30 || waits[0] > 45 {
		t.Fatalf("Wartezeit %v s, erwartet 30 bis 45", waits)
	}
}

func TestReportsUntrustedGateway(t *testing.T) {
	ca := testca.New("Test")
	g := newGateway(t, ca)
	g.script = func(s *ws.ServerConn, g *testGateway) { g.read(s) }
	c := newClient(t, ca, g)
	keys, _ := keystore.OpenFile(t.TempDir())
	cfg, _ := TLSConfig(ca.Device(keys.Signer().Public().(*ecdsa.PublicKey)), keys.Signer(), testca.New("Fremd").RootPool())
	c.TLS = cfg
	got := make(chan error, 10)
	c.OnError = func(err error) { got <- err }
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	go func() { _ = c.Run(ctx) }()
	select {
	case err := <-got:
		if text := diagnose.Explain(err); text != "Zertifikat des Servers ungültig oder nicht vertrauenswürdig" {
			t.Fatalf("%v → %q", err, text)
		}
	case <-ctx.Done():
		t.Fatal("kein Fehler gemeldet")
	}
}

func TestRejectedCertificates(t *testing.T) {
	ca := testca.New("Test")
	g := newGateway(t, ca)
	g.script = func(s *ws.ServerConn, g *testGateway) { g.read(s) }

	// HTTP 403 from the gateway: locked or replaced, no reconnect.
	g.reject = http.StatusForbidden
	c := newClient(t, ca, g)
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := c.Run(ctx); !errors.Is(err, ErrLocked) {
		t.Fatalf("403: %v", err)
	}
	g.reject = 0

	// A device certificate of another CA fails in the TLS handshake.
	fremd := testca.New("Fremd")
	keys, _ := keystore.OpenFile(t.TempDir())
	cfg, _ := TLSConfig(fremd.Device(keys.Signer().Public().(*ecdsa.PublicKey)), keys.Signer(), ca.RootPool())
	ctx2, cancel2 := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel2()
	if conn, err := ws.Dial(ctx2, g.url(), cfg); err == nil {
		// TLS 1.3 reports the rejected client certificate on the first read.
		_ = conn.SetReadDeadline(time.Now().Add(2 * time.Second))
		if _, err := conn.ReadText(); err == nil {
			t.Fatal("fremdes Gerätezertifikat angenommen")
		}
	}

	// A gateway whose certificate does not chain to the root from the pairing is refused.
	cfg, _ = TLSConfig(ca.Device(keys.Signer().Public().(*ecdsa.PublicKey)), keys.Signer(), fremd.RootPool())
	if _, err := ws.Dial(ctx2, g.url(), cfg); err == nil {
		t.Fatal("Gateway mit fremder CA angenommen")
	}
}

func TestBaseURLAndTLSConfig(t *testing.T) {
	if got, err := BaseURL("wss://gateway.signage.example.com:8443/v1/verbinden"); err != nil || got != "https://gateway.signage.example.com:8443" {
		t.Fatalf("BaseURL = %q, %v", got, err)
	}
	if _, err := BaseURL("ws://gateway.signage.example.com/x"); err == nil {
		t.Fatal("ws:// angenommen")
	}
	if _, err := TLSConfig("kein PEM", nil, nil); err == nil {
		t.Fatal("kaputtes Zertifikat angenommen")
	}
}

// Progress of a download goes out between heartbeats (UpdateTakt), not only every 30 s.
func TestSendsAgentStandSeparately(t *testing.T) {
	ca := testca.New("Test")
	g := newGateway(t, ca)
	done := make(chan []map[string]any, 1)
	g.script = func(s *ws.ServerConn, g *testGateway) {
		var staende []map[string]any
		for len(staende) < 2 {
			m := g.read(s)
			if m == nil {
				return
			}
			if m["typ"] == "update_stand" {
				staende = append(staende, m)
			}
		}
		_ = s.WriteClose(4003)
		done <- staende
	}
	c := newClient(t, ca, g)
	c.UpdateStand = func() any { return map[string]string{"version": "0.135.0", "zustand": "aktuell"} }
	c.AgentStand = func() any { return map[string]string{"version": "0.136.0", "zustand": "wartet"} }
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = c.Run(ctx)
	staende := <-done
	// The image without „art“ (as before), the agent package with it.
	if _, da := staende[0]["art"]; da || staende[0]["version"] != "0.135.0" {
		t.Fatalf("Image-Stand: %v", staende[0])
	}
	if staende[1]["art"] != "agent" || staende[1]["version"] != "0.136.0" {
		t.Fatalf("Agent-Stand: %v", staende[1])
	}
}

func TestSendsUpdateStandBetweenHeartbeats(t *testing.T) {
	ca := testca.New("Test")
	g := newGateway(t, ca)
	var mu sync.Mutex
	bytes := 0
	done := make(chan []map[string]any, 1)
	g.script = func(s *ws.ServerConn, g *testGateway) {
		var staende []map[string]any
		for len(staende) < 3 {
			m := g.read(s)
			if m == nil {
				return
			}
			if m["typ"] != "update_stand" {
				continue
			}
			staende = append(staende, m)
			mu.Lock()
			bytes += 100
			mu.Unlock()
		}
		_ = s.WriteClose(4003)
		done <- staende
	}
	c := newClient(t, ca, g)
	c.Heartbeat = time.Hour
	c.UpdateTakt = 20 * time.Millisecond
	c.UpdateStand = func() any {
		mu.Lock()
		defer mu.Unlock()
		return map[string]any{"version": "0.41.0", "zustand": "laedt", "bytes": bytes, "gesamt": 1000}
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = c.Run(ctx)
	staende := <-done
	if staende[2]["bytes"] != 200.0 || staende[2]["gesamt"] != 1000.0 {
		t.Fatalf("Meldungen: %v", staende)
	}
}

func TestGeplant(t *testing.T) {
	for _, c := range []struct {
		err  error
		want bool
	}{
		{&ws.CloseError{Code: 1012}, true},
		{&ws.CloseError{Code: 1001}, true},
		{ErrLocked, true},
		{&ws.CloseError{Code: 1006}, false},
		{errors.New("i/o timeout"), false},
		{nil, false},
	} {
		if got := Geplant(c.err); got != c.want {
			t.Errorf("Geplant(%v) = %v", c.err, got)
		}
	}
}
