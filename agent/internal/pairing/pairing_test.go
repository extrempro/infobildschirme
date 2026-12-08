package pairing

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/extrempro/infobildschirme/agent/internal/keystore"
)

func TestNewCode(t *testing.T) {
	for i := 0; i < 200; i++ {
		code, err := NewCode()
		if err != nil {
			t.Fatal(err)
		}
		if len(code) != 6 {
			t.Fatalf("Code %q hat nicht 6 Zeichen", code)
		}
		for _, r := range code {
			if !strings.ContainsRune(Alphabet, r) {
				t.Fatalf("Code %q enthält %q", code, r)
			}
		}
	}
}

func TestCheckServerURL(t *testing.T) {
	for _, ok := range []string{"https://signage.example.com", "http://localhost:4173", "http://127.0.0.1:1"} {
		if _, err := CheckServerURL(ok); err != nil {
			t.Errorf("%s abgelehnt: %v", ok, err)
		}
	}
	for _, bad := range []string{"http://signage.example.com", "signage.example.com", "ftp://x"} {
		if _, err := CheckServerURL(bad); err == nil {
			t.Errorf("%s angenommen", bad)
		}
	}
}

// fakeServer plays the admin server: the first code is taken, the second one is
// accepted, the pick-up says "wartend" twice, then "abgelaufen" once (new code), and
// finally hands out the certificate.
type fakeServer struct {
	mu       sync.Mutex
	requests int
	polls    int
	codes    []string
	csr      string
}

func (f *fakeServer) handler(t *testing.T) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("POST /api/player/v1/kopplung", func(w http.ResponseWriter, r *http.Request) {
		var body map[string]string
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Error(err)
		}
		f.mu.Lock()
		defer f.mu.Unlock()
		f.requests++
		f.codes = append(f.codes, body["code"])
		f.csr = body["csr"]
		if len(body["geraetekennung"]) != 64 {
			t.Errorf("Gerätekennung %q", body["geraetekennung"])
		}
		if f.requests == 1 {
			w.WriteHeader(http.StatusConflict)
			_, _ = w.Write([]byte(`{"code":"code_vergeben"}`))
			return
		}
		w.WriteHeader(http.StatusCreated)
		_, _ = w.Write([]byte(`{"abholToken":"token","gueltigBis":"2027-01-13T10:15:00Z"}`))
	})
	mux.HandleFunc("POST /api/player/v1/kopplung/abholen", func(w http.ResponseWriter, _ *http.Request) {
		f.mu.Lock()
		defer f.mu.Unlock()
		f.polls++
		switch {
		case f.polls <= 2:
			_, _ = w.Write([]byte(`{"status":"wartend"}`))
		case f.polls == 3:
			w.WriteHeader(http.StatusGone)
			_, _ = w.Write([]byte(`{"status":"abgelaufen"}`))
		default:
			_, _ = w.Write([]byte(`{"status":"bestaetigt","zertifikat":"-----BEGIN CERTIFICATE-----\nA\n-----END CERTIFICATE-----\n","wurzel":"-----BEGIN CERTIFICATE-----\nB\n-----END CERTIFICATE-----\n","gateway":"wss://gateway.signage.example.com:8443/v1/verbinden"}`))
		}
	})
	return mux
}

func TestRun(t *testing.T) {
	fake := &fakeServer{}
	srv := httptest.NewServer(fake.handler(t))
	defer srv.Close()
	keys, err := keystore.OpenFile(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	var shown []string
	c := &Client{
		BaseURL: strings.Replace(srv.URL, "127.0.0.1", "localhost", 1),
		HTTP:    srv.Client(),
		Keys:    keys,
		Poll:    time.Millisecond,
		Retry:   time.Millisecond,
		OnCode:  func(code string) { shown = append(shown, code) },
		Log:     t.Logf,
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	p, err := c.Run(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if p.Gateway != "wss://gateway.signage.example.com:8443/v1/verbinden" || !strings.Contains(p.Zertifikat, "BEGIN CERTIFICATE") {
		t.Fatalf("Ergebnis: %+v", p)
	}
	// Three requests: taken code, accepted code, new code after expiry.
	if fake.requests != 3 {
		t.Fatalf("Anfragen = %d, erwartet 3", fake.requests)
	}
	if fake.codes[0] == fake.codes[1] || fake.codes[1] == fake.codes[2] {
		t.Fatalf("Codes wiederholt: %v", fake.codes)
	}
	// Only accepted codes are shown; the display is cleared at the end.
	want := []string{fake.codes[1], fake.codes[2], ""}
	if strings.Join(shown, ",") != strings.Join(want, ",") {
		t.Fatalf("angezeigt %v, erwartet %v", shown, want)
	}
	if !strings.Contains(fake.csr, "BEGIN CERTIFICATE REQUEST") {
		t.Fatal("kein CSR gesendet")
	}
}

func TestRunStopsWithContext(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusServiceUnavailable)
	}))
	defer srv.Close()
	keys, _ := keystore.OpenFile(t.TempDir())
	c := &Client{BaseURL: strings.Replace(srv.URL, "127.0.0.1", "localhost", 1), HTTP: srv.Client(), Keys: keys,
		Poll: time.Millisecond, Retry: time.Millisecond, OnCode: func(string) {}, Log: t.Logf}
	ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
	defer cancel()
	if _, err := c.Run(ctx); err == nil {
		t.Fatal("kein Fehler nach Abbruch")
	}
}

func TestRunReportsErrors(t *testing.T) {
	var mu sync.Mutex
	status := http.StatusServiceUnavailable
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		w.WriteHeader(status)
		if status == http.StatusCreated {
			_, _ = w.Write([]byte(`{"abholToken":"token"}`))
		}
	}))
	defer srv.Close()
	keys, _ := keystore.OpenFile(t.TempDir())
	var reported []error
	c := &Client{BaseURL: strings.Replace(srv.URL, "127.0.0.1", "localhost", 1), HTTP: srv.Client(), Keys: keys,
		Poll: time.Hour, Retry: time.Millisecond, OnCode: func(string) {}, Log: t.Logf,
		OnError: func(err error) {
			mu.Lock()
			defer mu.Unlock()
			reported = append(reported, err)
			if len(reported) == 2 {
				status = http.StatusCreated // server reachable again
			}
		}}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	go func() { _, _ = c.Run(ctx) }()
	for {
		mu.Lock()
		n := len(reported)
		mu.Unlock()
		if n >= 3 || ctx.Err() != nil {
			break
		}
		time.Sleep(5 * time.Millisecond)
	}
	cancel()
	mu.Lock()
	defer mu.Unlock()
	var se StatusError
	if len(reported) < 3 || !errors.As(reported[0], &se) || se.StatusCode() != 503 || reported[2] != nil {
		t.Fatalf("gemeldet: %v", reported)
	}
}

func TestRunReportsUnreachableServer(t *testing.T) {
	srv := httptest.NewServer(http.NotFoundHandler())
	url := strings.Replace(srv.URL, "127.0.0.1", "localhost", 1)
	srv.Close() // nothing listens any more
	keys, _ := keystore.OpenFile(t.TempDir())
	got := make(chan error, 10)
	c := &Client{BaseURL: url, HTTP: &http.Client{Timeout: time.Second}, Keys: keys,
		Retry: time.Hour, OnCode: func(string) {}, Log: t.Logf,
		OnError: func(err error) { got <- err }}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	go func() { _, _ = c.Run(ctx) }()
	select {
	case err := <-got:
		if err == nil {
			t.Fatal("kein Fehler gemeldet")
		}
	case <-ctx.Done():
		t.Fatal("nichts gemeldet")
	}
}
