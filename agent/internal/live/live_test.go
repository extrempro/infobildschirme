package live

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

const gut = `{"abgerufen_am":"2026-12-15T10:00:00.000Z","quellen":{"11111111-1111-4111-8111-111111111111":{"name":"Monitoring A","stand":null,"stand_am":null,"fehler":null}}}`

func TestHolenBehaeltLetztenGutenStand(t *testing.T) {
	var antwort atomic.Value
	antwort.Store(gut)
	var status atomic.Int32
	status.Store(200)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/live" {
			http.NotFound(w, r)
			return
		}
		w.WriteHeader(int(status.Load()))
		_, _ = w.Write([]byte(antwort.Load().(string)))
	}))
	defer srv.Close()
	pfad := filepath.Join(t.TempDir(), "live.json")
	h := &Holer{HTTP: srv.Client(), BaseURL: srv.URL, Pfad: pfad}
	if err := h.Holen(context.Background()); err != nil {
		t.Fatal(err)
	}
	if string(h.Daten()) != gut {
		t.Fatalf("Daten = %s", h.Daten())
	}
	// broken, too big or an error status: the last good answer stays
	for _, f := range []struct {
		status int
		body   string
	}{{200, `{"quellen":{}}`}, {200, "kein json"}, {500, gut}, {200, `{"abgerufen_am":"2026-12-15T10:00:00Z","quellen":{"x":"` + strings.Repeat("a", MaxBytes) + `"}}`}} {
		status.Store(int32(f.status))
		antwort.Store(f.body)
		if err := h.Holen(context.Background()); err == nil {
			t.Fatalf("kein Fehler bei %d %.40s", f.status, f.body)
		}
		if string(h.Daten()) != gut {
			t.Fatal("letzter Stand verloren")
		}
	}
	// after a restart from disk
	neu := &Holer{Pfad: pfad}
	neu.Load()
	if string(neu.Daten()) != gut {
		t.Fatalf("nach Neustart: %s", neu.Daten())
	}
	// a broken file counts as none
	_ = os.WriteFile(pfad, []byte("{"), 0o600)
	kaputt := &Holer{Pfad: pfad}
	kaputt.Load()
	if kaputt.Daten() != nil {
		t.Fatal("kaputte Datei geladen")
	}
}

func TestRunNurWennNoetigUndMeldetEinmal(t *testing.T) {
	var abrufe atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		abrufe.Add(1)
		w.WriteHeader(http.StatusBadGateway)
	}))
	defer srv.Close()
	var meldungen atomic.Int32
	h := &Holer{HTTP: srv.Client(), BaseURL: srv.URL,
		Log: func(string, ...any) { meldungen.Add(1) }}
	var noetig atomic.Bool
	ctx, cancel := context.WithCancel(context.Background())
	fertig := make(chan struct{})
	go func() { h.Run(ctx, 5*time.Millisecond, noetig.Load); close(fertig) }()
	time.Sleep(30 * time.Millisecond)
	if abrufe.Load() != 0 {
		t.Fatal("Abruf ohne Zabbix-Folie")
	}
	noetig.Store(true)
	time.Sleep(60 * time.Millisecond)
	cancel()
	<-fertig
	if abrufe.Load() < 2 {
		t.Fatalf("Abrufe = %d", abrufe.Load())
	}
	if meldungen.Load() != 1 {
		t.Fatalf("Meldungen = %d, erwartet 1", meldungen.Load())
	}
}
