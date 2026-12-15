package wartung

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/extrempro/infobildschirme/agent/internal/diagnose"
)

var jetzt = time.Date(2026, 12, 15, 9, 0, 0, 0, time.UTC)

func TestLesen(t *testing.T) {
	dir := t.TempDir()
	pfad := filepath.Join(dir, "anmeldung")
	if Lesen(pfad, jetzt) != nil {
		t.Fatal("ohne Datei kein Stand")
	}
	for inhalt, want := range map[string]string{
		"2026-12-15T08:00:00Z\n":    "2026-12-15T08:00:00Z",
		"2026-12-15T09:00:00+01:00": "2026-12-15T08:00:00Z",
		"gestern":                   "",
		"2026-12-17T08:00:00Z":      "", // more than a day ahead
		strings.Repeat("x", 100):    "",
	} {
		if err := os.WriteFile(pfad, []byte(inhalt), 0o644); err != nil {
			t.Fatal(err)
		}
		got := Lesen(pfad, jetzt)
		if want == "" {
			if got != nil {
				t.Errorf("%q: %v, want nil", inhalt, got)
			}
			continue
		}
		if got == nil || got.Anmeldung != want {
			t.Errorf("%q: %v, want %s", inhalt, got, want)
		}
	}
	// no valid time: the field stays out of the heartbeat (null would be rejected)
	os.WriteFile(pfad, []byte("gestern"), 0o644)
	b, _ := json.Marshal(Lesen(pfad, jetzt))
	if string(b) != "null" {
		t.Errorf("JSON ohne Stand: %s", b)
	}
}

func TestText(t *testing.T) {
	zone, _ := time.LoadLocation("Europe/Berlin")
	info := diagnose.Info{Chain: diagnose.Chain{ProbedAt: "2026-12-15T09:03:12Z", Steps: []diagnose.Step{
		{Name: "Netzwerk", State: diagnose.StepOK, Text: "Kabel verbunden · 1 Gbit/s"},
		{Name: "VPN-Server", State: diagnose.StepFailed, Text: "Zeitüberschreitung – keine Antwort", Detail: "Port 443", Do: "Firewall prüfen „ausgehend“ …"},
		{Name: "Gateway", State: diagnose.StepOpen, Text: "nicht geprüft"},
	}}}
	got := Text(info, zone)
	for _, want := range []string{
		"geprüft um 10:03:12",
		"OK       Netzwerk",
		"FEHLER   VPN-Server         Zeitüberschreitung - keine Antwort",
		"Tun: Firewall prüfen \"ausgehend\" ...",
		"OFFEN    Gateway",
	} {
		if !strings.Contains(got, want) {
			t.Errorf("fehlt %q in\n%s", want, got)
		}
	}
	for _, r := range []string{"–", "„", "…", "·"} {
		if strings.Contains(got, r) {
			t.Errorf("Zeichen %q kann die Textkonsole nicht zeigen:\n%s", r, got)
		}
	}
	if !strings.Contains(Text(diagnose.Info{}, zone), "Keine Prüfschritte") {
		t.Error("leere Kette ohne Hinweis")
	}
}

func TestAdresse(t *testing.T) {
	dir := t.TempDir()
	env := filepath.Join(dir, "agent.env")
	if got := Adresse(env); got != "127.0.0.1:8173" {
		t.Errorf("ohne Datei: %s", got)
	}
	os.WriteFile(env, []byte("INFOBILDSCHIRME_SERVER_URL=https://signage.example.com\nINFOBILDSCHIRME_LISTEN=\"127.0.0.1:9000\"\n"), 0o644)
	if got := Adresse(env); got != "127.0.0.1:9000" {
		t.Errorf("mit LISTEN: %s", got)
	}
	os.WriteFile(env, []byte("INFOBILDSCHIRME_LISTEN=10.0.0.5:9000\n"), 0o644)
	if got := Adresse(env); got != "127.0.0.1:8173" {
		t.Errorf("fremde Adresse übernommen: %s", got)
	}
}

func TestPruefen(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.URL.Path != "/api/diagnose/pruefen" {
			http.NotFound(w, r)
			return
		}
		json.NewEncoder(w).Encode(diagnose.Info{Hostname: "player-test", Chain: diagnose.Chain{Steps: []diagnose.Step{{Name: "Netzwerk", State: "ok"}}}})
	}))
	adresse := strings.TrimPrefix(srv.URL, "http://")
	info, err := Pruefen(context.Background(), srv.Client(), adresse)
	if err != nil || info.Hostname != "player-test" || len(info.Chain.Steps) != 1 {
		t.Fatalf("%v %+v", err, info)
	}
	srv.Close()
	if _, err := Pruefen(context.Background(), http.DefaultClient, adresse); !errors.Is(err, ErrAgent) {
		t.Errorf("ohne Agent: %v", err)
	}
}
