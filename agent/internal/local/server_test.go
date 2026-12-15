package local

import (
	"context"
	"crypto/sha256"
	"crypto/x509"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/extrempro/infobildschirme/agent/internal/control"
	"github.com/extrempro/infobildschirme/agent/internal/manifest"
	"github.com/extrempro/infobildschirme/agent/internal/store"
	"github.com/extrempro/infobildschirme/agent/internal/syncer"
	"github.com/extrempro/infobildschirme/agent/internal/testca"
)

const video = "0123456789 das ist ein Video"

func setup(t *testing.T) (*httptest.Server, *control.Control, string) {
	t.Helper()
	sum := sha256.Sum256([]byte(video))
	sha := hex.EncodeToString(sum[:])
	ca := testca.New("Test")
	signer := ca.ManifestSigner(x509.ExtKeyUsageCodeSigning)
	inhalt := fmt.Sprintf(`{"schema":1,"bildschirm":{"id":"x","kuerzel":"S-01","name":"Foyer"},"playlists":[],"dateien":[{"sha256":"%s","groesse":%d,"mime":"video/mp4"}]}`, sha, len(video))
	version, sig := signer.Sign(inhalt)
	gw := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1/manifest" {
			_ = json.NewEncoder(w).Encode(manifest.Envelope{Version: version, Inhalt: inhalt, Signatur: sig, Zertifikat: signer.Chain})
			return
		}
		_, _ = io.WriteString(w, video)
	}))
	t.Cleanup(gw.Close)
	sy := &syncer.Syncer{Dir: store.Dir(t.TempDir()), HTTP: gw.Client(), BaseURL: gw.URL, Roots: ca.RootPool()}
	if _, err := sy.Sync(context.Background()); err != nil {
		t.Fatal(err)
	}

	web := t.TempDir()
	_ = os.MkdirAll(filepath.Join(web, "assets"), 0o755)
	_ = os.WriteFile(filepath.Join(web, "index.html"), []byte("<!doctype html><title>Player</title>"), 0o644)
	_ = os.WriteFile(filepath.Join(web, "assets", "app.js"), []byte("console.log(1)"), 0o644)
	logo := filepath.Join(t.TempDir(), "logo.svg")
	_ = os.WriteFile(logo, []byte(`<svg xmlns="http://www.w3.org/2000/svg"/>`), 0o644)

	ctl := control.New(control.Enabled{}, t.Logf)
	srv := httptest.NewServer((&Server{Control: ctl, Sync: sy, WebDir: web, LogoPath: logo, Version: "test"}).Handler())
	t.Cleanup(srv.Close)
	return srv, ctl, sha
}

func get(t *testing.T, url string, header ...string) (*http.Response, string) {
	t.Helper()
	req, _ := http.NewRequest(http.MethodGet, url, nil)
	for i := 0; i+1 < len(header); i += 2 {
		if header[i] == "Host" {
			req.Host = header[i+1]
		} else {
			req.Header.Set(header[i], header[i+1])
		}
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	body, _ := io.ReadAll(res.Body)
	return res, string(body)
}

func TestStatusManifestAndMedia(t *testing.T) {
	srv, ctl, sha := setup(t)
	ctl.SetCode("AB3K7M")
	res, body := get(t, srv.URL+"/api/status")
	if res.StatusCode != 200 || !strings.Contains(body, `"zustand":"koppeln"`) || !strings.Contains(body, `"code":"AB3K7M"`) ||
		!strings.Contains(body, `"logo":true`) || !strings.Contains(body, `"manifest_version":"`) {
		t.Fatalf("Status: %d %s", res.StatusCode, body)
	}
	if res.Header.Get("Content-Security-Policy") == "" || res.Header.Get("X-Content-Type-Options") != "nosniff" {
		t.Fatal("Sicherheits-Header fehlen")
	}

	res, body = get(t, srv.URL+"/api/manifest")
	if res.StatusCode != 200 || !strings.Contains(body, `"kuerzel":"S-01"`) {
		t.Fatalf("Manifest: %d %s", res.StatusCode, body)
	}
	if res, _ := get(t, srv.URL+"/api/manifest", "If-None-Match", res.Header.Get("ETag")); res.StatusCode != http.StatusNotModified {
		t.Fatalf("ETag: %d", res.StatusCode)
	}

	res, body = get(t, srv.URL+"/medien/"+sha)
	if res.StatusCode != 200 || body != video || res.Header.Get("Content-Type") != "video/mp4" {
		t.Fatalf("Medium: %d %q %q", res.StatusCode, body, res.Header.Get("Content-Type"))
	}
	// Videos are fetched in ranges by the browser.
	res, body = get(t, srv.URL+"/medien/"+sha, "Range", "bytes=0-9")
	if res.StatusCode != http.StatusPartialContent || body != "0123456789" {
		t.Fatalf("Range: %d %q", res.StatusCode, body)
	}
	for _, path := range []string{"/medien/" + strings.Repeat("0", 64), "/medien/abc", "/medien/" + sha + "/x"} {
		if res, _ := get(t, srv.URL+path); res.StatusCode != http.StatusNotFound {
			t.Errorf("%s: %d", path, res.StatusCode)
		}
	}
	// Paths out of the media folder end at the UI's start page, never in the data directory.
	if _, body := get(t, srv.URL+"/medien/../kopplung.json"); !strings.Contains(body, "<title>Player</title>") {
		t.Errorf("Pfad nach oben lieferte: %q", body)
	}
}

func TestStaticAndLogo(t *testing.T) {
	srv, _, _ := setup(t)
	if res, body := get(t, srv.URL+"/"); res.StatusCode != 200 || !strings.Contains(body, "<title>Player</title>") {
		t.Fatalf("Startseite: %d", res.StatusCode)
	}
	if res, body := get(t, srv.URL+"/assets/app.js"); res.StatusCode != 200 || body != "console.log(1)" || !strings.Contains(res.Header.Get("Cache-Control"), "immutable") {
		t.Fatalf("Asset: %d %q", res.StatusCode, res.Header.Get("Cache-Control"))
	}
	if res, _ := get(t, srv.URL+"/assets/fehlt.js"); res.StatusCode != http.StatusNotFound {
		t.Fatalf("fehlendes Asset: %d", res.StatusCode)
	}
	if res, _ := get(t, srv.URL+"/../../etc/passwd"); res.StatusCode == 200 && res.Header.Get("Content-Type") != "text/html; charset=utf-8" {
		t.Fatal("Pfad außerhalb des Web-Ordners ausgeliefert")
	}
	res, body := get(t, srv.URL+"/logo")
	if res.StatusCode != 200 || !strings.Contains(body, "<svg") || !strings.Contains(res.Header.Get("Content-Security-Policy"), "sandbox") {
		t.Fatalf("Logo: %d %q", res.StatusCode, res.Header.Get("Content-Security-Policy"))
	}
}

func TestOnlyLocal(t *testing.T) {
	srv, _, _ := setup(t)
	// Another website pointing its name at 127.0.0.1 arrives with a foreign Host header.
	if res, _ := get(t, srv.URL+"/api/status", "Host", "fremd.example.com"); res.StatusCode != http.StatusForbidden {
		t.Fatalf("fremder Host: %d", res.StatusCode)
	}
	if res, _ := get(t, srv.URL+"/api/status", "Host", "localhost:8173"); res.StatusCode != 200 {
		t.Fatalf("localhost: %d", res.StatusCode)
	}
}

func post(t *testing.T, url, contentType, body string, header ...string) int {
	t.Helper()
	req, _ := http.NewRequest(http.MethodPost, url, strings.NewReader(body))
	req.Header.Set("Content-Type", contentType)
	for i := 0; i+1 < len(header); i += 2 {
		req.Header.Set(header[i], header[i+1])
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	return res.StatusCode
}

func TestLifeSign(t *testing.T) {
	srv, _, _ := setup(t)
	url := srv.URL + "/api/lebenszeichen"
	if code := post(t, url, "application/json", `{"zustand":"playlist"}`, "Sec-Fetch-Site", "same-origin"); code != http.StatusNoContent {
		t.Fatalf("Lebenszeichen: %d", code)
	}
	if code := post(t, url, "application/json", `{"zustand":"kaputt"}`); code != http.StatusBadRequest {
		t.Fatalf("unbekannter Zustand: %d", code)
	}
	if code := post(t, url, "text/plain", `{"zustand":"playlist"}`); code != http.StatusUnsupportedMediaType {
		t.Fatalf("ohne JSON: %d", code)
	}
	if code := post(t, url, "application/json", `{"zustand":"playlist"}`, "Sec-Fetch-Site", "cross-site"); code != http.StatusForbidden {
		t.Fatalf("fremde Seite: %d", code)
	}
	if code := post(t, url, "application/json", `{"zustand":"notfall"}`); code != http.StatusNoContent {
		t.Fatalf("Notfall: %d", code)
	}
	if code := post(t, url, "application/json", `{"zustand":"wegweiser"}`); code != http.StatusNoContent {
		t.Fatalf("Wegweiser: %d", code)
	}
	gut := `{"zustand":"playlist","playlist_id":"00000000-0000-4000-8000-000000000001","playlist":"Foyer","folie":2,"folien":3,"fehler":2,"verworfen":5}`
	if code := post(t, url, "application/json", gut); code != http.StatusNoContent {
		t.Fatalf("mit Wiedergabe: %d", code)
	}
	for _, schlecht := range []string{
		`{"zustand":"playlist","playlist_id":"x"}`,
		`{"zustand":"playlist","folie":4,"folien":3}`,
		`{"zustand":"playlist","folien":501}`,
		`{"zustand":"playlist","playlist":"a\u0007b"}`,
		`{"zustand":"playlist","playlist":"` + strings.Repeat("x", 81) + `"}`,
		`{"zustand":"playlist","fehler":-1}`,
		`{"zustand":"playlist","verworfen":100001}`,
	} {
		if code := post(t, url, "application/json", schlecht); code != http.StatusBadRequest {
			t.Fatalf("%s: %d", schlecht, code)
		}
	}
}

func TestDiagnose(t *testing.T) {
	srv, _, _ := setup(t)
	// Without a source the route does not exist.
	if res, _ := get(t, srv.URL+"/api/diagnose"); res.StatusCode != http.StatusNotFound {
		t.Fatalf("ohne Quelle: %d", res.StatusCode)
	}
	s := &Server{Diagnose: func() any { return map[string]string{"rechnername": "player-1f3e"} }}
	d := httptest.NewServer(s.Handler())
	defer d.Close()
	res, body := get(t, d.URL+"/api/diagnose")
	if res.StatusCode != 200 || !strings.Contains(body, `"rechnername":"player-1f3e"`) || res.Header.Get("Cache-Control") != "no-store" {
		t.Fatalf("Diagnose: %d %s", res.StatusCode, body)
	}
	if res, _ := get(t, d.URL+"/api/diagnose", "Host", "fremd.example.com"); res.StatusCode != http.StatusForbidden {
		t.Fatalf("fremder Host: %d", res.StatusCode)
	}
}

func TestDiagnoseProbe(t *testing.T) {
	probed := 0
	s := &Server{
		Diagnose: func() any { return map[string]int{"pruefungen": probed} },
		Probe:    func(context.Context) { probed++ },
	}
	d := httptest.NewServer(s.Handler())
	defer d.Close()
	res, err := http.Post(d.URL+"/api/diagnose/pruefen", "application/json", nil)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	body, _ := io.ReadAll(res.Body)
	if res.StatusCode != 200 || !strings.Contains(string(body), `"pruefungen":1`) {
		t.Fatalf("%d %s", res.StatusCode, body)
	}
	// GET does not probe.
	if res, _ := get(t, d.URL+"/api/diagnose/pruefen"); res.StatusCode == http.StatusOK || probed != 1 {
		t.Fatalf("GET: %d", res.StatusCode)
	}
	// Without a probe function the route does not exist.
	n := httptest.NewServer((&Server{Diagnose: s.Diagnose}).Handler())
	defer n.Close()
	res2, _ := http.Post(n.URL+"/api/diagnose/pruefen", "application/json", nil)
	if res2.StatusCode != http.StatusNotFound {
		t.Fatalf("ohne Probe: %d", res2.StatusCode)
	}
	res2.Body.Close()
}

func TestLive(t *testing.T) {
	srv, _, _ := setup(t)
	if res, _ := get(t, srv.URL+"/api/live"); res.StatusCode != http.StatusNotFound {
		t.Fatalf("ohne Quelle: %d", res.StatusCode)
	}
	var daten []byte
	d := httptest.NewServer((&Server{Live: func() []byte { return daten }}).Handler())
	defer d.Close()
	if res, _ := get(t, d.URL+"/api/live"); res.StatusCode != http.StatusNotFound {
		t.Fatalf("noch keine Daten: %d", res.StatusCode)
	}
	daten = []byte(`{"abgerufen_am":"2026-12-15T10:00:00Z","quellen":{}}`)
	res, body := get(t, d.URL+"/api/live")
	if res.StatusCode != 200 || body != string(daten) || res.Header.Get("Cache-Control") != "no-store" ||
		!strings.HasPrefix(res.Header.Get("Content-Type"), "application/json") {
		t.Fatalf("Live: %d %s", res.StatusCode, body)
	}
	if res, _ := get(t, d.URL+"/api/live", "Host", "fremd.example.com"); res.StatusCode != http.StatusForbidden {
		t.Fatalf("fremder Host: %d", res.StatusCode)
	}
}
