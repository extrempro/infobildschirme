package syncer

import (
	"context"
	"crypto/sha256"
	"crypto/x509"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/extrempro/infobildschirme/agent/internal/manifest"
	"github.com/extrempro/infobildschirme/agent/internal/store"
	"github.com/extrempro/infobildschirme/agent/internal/testca"
)

type file struct {
	sha  string
	data []byte
	mime string
}

func newFile(content, mime string) file {
	sum := sha256.Sum256([]byte(content))
	return file{sha: hex.EncodeToString(sum[:]), data: []byte(content), mime: mime}
}

// gateway is a fake of the gateway's HTTPS side (the mTLS part is tested in package gateway).
type gateway struct {
	t      *testing.T
	signer *testca.Signer
	mu     sync.Mutex
	env    *manifest.Envelope
	files  map[string][]byte
	// cutAfter > 0 ends the next file response after that many bytes.
	cutAfter int
	failFile string
	ranges   []string
	etags    []string
	fetched  []string
}

func (g *gateway) publish(files ...file) *manifest.Envelope {
	g.mu.Lock()
	defer g.mu.Unlock()
	var list, slides []string
	for _, f := range files {
		g.files[f.sha] = f.data
		list = append(list, fmt.Sprintf(`{"sha256":"%s","groesse":%d,"mime":"%s"}`, f.sha, len(f.data), f.mime))
		slides = append(slides, fmt.Sprintf(`{"datei":"%s"}`, f.sha))
	}
	inhalt := fmt.Sprintf(`{"schema":1,"bildschirm":{"id":"00000000-0000-4000-8000-000000000001","kuerzel":"S-01","name":"Foyer"},"playlists":[{"folien":[%s]}],"dateien":[%s]}`,
		strings.Join(slides, ","), strings.Join(list, ","))
	version, sig := g.signer.Sign(inhalt)
	g.env = &manifest.Envelope{Version: version, ErstelltAm: "2027-01-13T10:00:00.000Z", Inhalt: inhalt, Signatur: sig, Zertifikat: g.signer.Chain}
	return g.env
}

func (g *gateway) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	g.mu.Lock()
	defer g.mu.Unlock()
	if r.URL.Path == "/v1/manifest" {
		g.etags = append(g.etags, r.Header.Get("If-None-Match"))
		if g.env == nil {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		if r.Header.Get("If-None-Match") == `"`+g.env.Version+`"` {
			w.WriteHeader(http.StatusNotModified)
			return
		}
		_ = json.NewEncoder(w).Encode(g.env)
		return
	}
	sha := strings.TrimPrefix(r.URL.Path, "/v1/dateien/")
	data, ok := g.files[sha]
	if !ok {
		w.WriteHeader(http.StatusNotFound)
		return
	}
	if sha == g.failFile {
		w.WriteHeader(http.StatusInternalServerError)
		return
	}
	g.fetched = append(g.fetched, sha)
	g.ranges = append(g.ranges, r.Header.Get("Range"))
	start := 0
	if rng := r.Header.Get("Range"); rng != "" {
		if _, err := fmt.Sscanf(rng, "bytes=%d-", &start); err != nil || start >= len(data) {
			w.WriteHeader(http.StatusRequestedRangeNotSatisfiable)
			return
		}
		w.Header().Set("Content-Range", fmt.Sprintf("bytes %d-%d/%d", start, len(data)-1, len(data)))
		w.WriteHeader(http.StatusPartialContent)
	}
	body := data[start:]
	if g.cutAfter > 0 && g.cutAfter < len(body) {
		// Announce the full length, send only a part, then drop the connection.
		w.Header().Set("Content-Length", fmt.Sprint(len(body)))
		_, _ = w.Write(body[:g.cutAfter])
		g.cutAfter = 0
		if f, ok := w.(http.Flusher); ok {
			f.Flush()
		}
		conn, _, _ := w.(http.Hijacker).Hijack()
		conn.Close()
		return
	}
	_, _ = w.Write(body)
}

func setup(t *testing.T) (*gateway, *Syncer) {
	t.Helper()
	ca := testca.New("Test")
	g := &gateway{t: t, signer: ca.ManifestSigner(x509.ExtKeyUsageCodeSigning), files: map[string][]byte{}}
	srv := httptest.NewServer(g)
	t.Cleanup(srv.Close)
	s := &Syncer{
		Dir:     store.Dir(t.TempDir()),
		HTTP:    srv.Client(),
		BaseURL: srv.URL,
		Roots:   ca.RootPool(),
		Log:     t.Logf,
	}
	return g, s
}

func mustSync(t *testing.T, s *Syncer) bool {
	t.Helper()
	changed, err := s.Sync(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	return changed
}

func exists(s *Syncer, name string) bool {
	_, err := os.Stat(filepath.Join(s.Dir.Files(), name))
	return err == nil
}

func TestSyncDownloadsVerifiesAndActivates(t *testing.T) {
	g, s := setup(t)
	if mustSync(t, s) {
		t.Fatal("ohne Manifest darf nichts aktiv werden")
	}
	bild, video := newFile("ein Bild", "image/webp"), newFile(strings.Repeat("Video ", 1000), "video/mp4")
	env := g.publish(bild, video)
	if !mustSync(t, s) {
		t.Fatal("Manifest nicht aktiviert")
	}
	if s.ActiveVersion() != env.Version {
		t.Fatalf("aktiv %q, erwartet %q", s.ActiveVersion(), env.Version)
	}
	if st := s.Stand(); st.OffenDateien != 0 || st.OffenBytes != 0 || st.LetzterAbgleich == nil {
		t.Fatalf("Stand nach Abgleich: %+v", st)
	}
	f, mime, ok := s.OpenFile(video.sha)
	if !ok || mime != "video/mp4" {
		t.Fatalf("OpenFile: %v %q", ok, mime)
	}
	got, _ := io.ReadAll(f)
	f.Close()
	if string(got) != string(video.data) {
		t.Fatal("Datei-Inhalt weicht ab")
	}
	for _, name := range []string{strings.Repeat("0", 64), "../manifest.json", "/etc/passwd"} {
		if _, _, ok := s.OpenFile(name); ok {
			t.Fatalf("%q geöffnet", name)
		}
	}

	// Unchanged: the agent sends the version and gets 304; nothing is downloaded again.
	before := len(g.fetched)
	if mustSync(t, s) {
		t.Fatal("unverändertes Manifest erneut aktiviert")
	}
	if g.etags[len(g.etags)-1] != `"`+env.Version+`"` || len(g.fetched) != before {
		t.Fatalf("If-None-Match %q, Downloads %d → %d", g.etags[len(g.etags)-1], before, len(g.fetched))
	}

	// After a restart the active manifest comes from disk.
	neu := &Syncer{Dir: s.Dir}
	if err := neu.Load(); err != nil || neu.ActiveVersion() != env.Version {
		t.Fatalf("Load: %v, Version %q", err, neu.ActiveVersion())
	}
}

func TestSyncResumesInterruptedDownload(t *testing.T) {
	g, s := setup(t)
	video := newFile(strings.Repeat("0123456789", 5000), "video/mp4")
	g.publish(video)
	g.cutAfter = 12_345
	if _, err := s.Sync(context.Background()); err == nil {
		t.Fatal("abgebrochener Download ohne Fehler")
	}
	if s.ActiveVersion() != "" {
		t.Fatal("Manifest trotz unvollständiger Datei aktiv")
	}
	info, err := os.Stat(filepath.Join(s.Dir.Files(), video.sha+".part"))
	if err != nil || info.Size() != 12_345 {
		t.Fatalf("Teil-Datei: %v, %v", info, err)
	}
	if !mustSync(t, s) {
		t.Fatal("nach Fortsetzen nicht aktiviert")
	}
	if got := g.ranges[len(g.ranges)-1]; got != "bytes=12345-" {
		t.Fatalf("Range = %q, erwartet bytes=12345-", got)
	}
	if got, _ := os.ReadFile(filepath.Join(s.Dir.Files(), video.sha)); string(got) != string(video.data) {
		t.Fatal("fortgesetzte Datei weicht ab")
	}
	if exists(s, video.sha+".part") {
		t.Fatal("Teil-Datei nicht aufgeräumt")
	}
}

func TestSyncRejectsWrongChecksumAndKeepsOldManifest(t *testing.T) {
	g, s := setup(t)
	alt := newFile("alt", "image/webp")
	altEnv := g.publish(alt)
	mustSync(t, s)

	neu := newFile("neu und richtig", "image/webp")
	g.publish(alt, neu)
	g.mu.Lock()
	g.files[neu.sha] = []byte("neu und FALSCH!") // same length, other content
	g.mu.Unlock()
	if _, err := s.Sync(context.Background()); err == nil || !strings.Contains(err.Error(), "Prüfsumme") {
		t.Fatalf("falsche Prüfsumme nicht erkannt: %v", err)
	}
	if s.ActiveVersion() != altEnv.Version {
		t.Fatal("altes Manifest nicht mehr aktiv")
	}
	if exists(s, neu.sha) || exists(s, neu.sha+".part") {
		t.Fatal("falsche Datei liegt noch da")
	}
	if st := s.Stand(); st.Pruefsummenfehler != 1 || st.LetzterFehler != neu.sha[:12] ||
		st.OffenDateien != 1 || st.LetzterAbgleich == nil {
		t.Fatalf("Stand: %+v", st)
	}

	// A file longer than announced is rejected as well.
	g.mu.Lock()
	g.files[neu.sha] = []byte("neu und richtig und zu lang")
	g.mu.Unlock()
	if _, err := s.Sync(context.Background()); err == nil {
		t.Fatal("zu lange Datei angenommen")
	}
}

func TestSyncSwitchesOnlyWhenComplete(t *testing.T) {
	g, s := setup(t)
	a, b := newFile("Datei A", "image/webp"), newFile("Datei B", "image/webp")
	env := g.publish(a, b)
	g.failFile = b.sha
	if _, err := s.Sync(context.Background()); err == nil {
		t.Fatal("fehlende Datei ohne Fehler")
	}
	if s.ActiveVersion() != "" || !exists(s, a.sha) {
		t.Fatalf("aktiv=%q, A vorhanden=%v", s.ActiveVersion(), exists(s, a.sha))
	}
	// the diagnosis says why the new stand is not shown (0.119.1)
	if p := s.Stand().Problem; !strings.HasPrefix(p, "Datei "+b.sha[:12]+"… nicht geladen") {
		t.Fatalf("Problem: %q", p)
	}
	g.mu.Lock()
	g.failFile = ""
	g.fetched = nil
	g.mu.Unlock()
	if !mustSync(t, s) || s.ActiveVersion() != env.Version {
		t.Fatal("nicht aktiviert")
	}
	if p := s.Stand().Problem; p != "" {
		t.Fatalf("Problem nach Erfolg: %q", p)
	}
	if len(g.fetched) != 1 || g.fetched[0] != b.sha {
		t.Fatalf("erneut geladen: %v (erwartet nur B)", g.fetched)
	}
}

func TestSyncRejectsForgedManifest(t *testing.T) {
	g, s := setup(t)
	g.publish(newFile("x", "image/webp"))
	g.mu.Lock()
	g.env.Inhalt = strings.Replace(g.env.Inhalt, "Foyer", "Fremd", 1)
	g.mu.Unlock()
	if _, err := s.Sync(context.Background()); err == nil {
		t.Fatal("verändertes Manifest angenommen")
	}
	if p := s.Stand().Problem; !strings.HasPrefix(p, "Neuer Stand abgelehnt: Manifest:") {
		t.Fatalf("Problem: %q", p)
	}
	fremd := testca.New("Fremd")
	g.signer = fremd.ManifestSigner(x509.ExtKeyUsageCodeSigning)
	g.publish(newFile("x", "image/webp"))
	if _, err := s.Sync(context.Background()); err == nil {
		t.Fatal("Manifest einer fremden CA angenommen")
	}
	if s.ActiveVersion() != "" {
		t.Fatal("gefälschtes Manifest aktiv")
	}
}

func TestCleanupAfterSevenDaysOrWhenSpaceIsShort(t *testing.T) {
	g, s := setup(t)
	alt, bleibt := newFile("alt", "image/webp"), newFile("bleibt", "image/webp")
	g.publish(alt, bleibt)
	mustSync(t, s)
	g.publish(bleibt)
	mustSync(t, s)
	if !exists(s, alt.sha) {
		t.Fatal("nicht mehr benötigte Datei sofort gelöscht")
	}
	s.Now = func() time.Time { return time.Now().Add(6 * 24 * time.Hour) }
	s.Cleanup()
	if !exists(s, alt.sha) {
		t.Fatal("nach 6 Tagen gelöscht")
	}
	s.Now = func() time.Time { return time.Now().Add(8 * 24 * time.Hour) }
	s.Cleanup()
	if exists(s, alt.sha) || !exists(s, bleibt.sha) {
		t.Fatal("nach 8 Tagen: alt muss weg, bleibt muss da sein")
	}

	// Space short: unused files go at once, before the download.
	s.Now = nil
	weg := newFile("wird Platz machen", "image/webp")
	g.publish(bleibt, weg)
	mustSync(t, s)
	g.publish(bleibt)
	mustSync(t, s)
	gross := newFile("neue Datei", "image/webp")
	g.publish(bleibt, gross)
	calls := 0
	s.FreeBytes = func(string) (int64, error) {
		calls++
		if calls == 1 {
			return 10, nil
		}
		return 1 << 40, nil
	}
	mustSync(t, s)
	if exists(s, weg.sha) || !exists(s, gross.sha) {
		t.Fatal("bei knappem Speicher nicht sofort aufgeräumt")
	}
	s.FreeBytes = func(string) (int64, error) { return 10, nil }
	g.publish(bleibt, newFile("passt nicht mehr", "image/webp"))
	if _, err := s.Sync(context.Background()); err == nil || !strings.Contains(err.Error(), "Speicherplatz") {
		t.Fatalf("voller Speicher nicht gemeldet: %v", err)
	}
}

func TestNightWindowDefersLargeVideos(t *testing.T) {
	g, s := setup(t)
	s.NightOnly, s.NightFrom, s.NightTo, s.LargeBytes = true, 1, 5, 100
	hour := 14
	s.Now = func() time.Time {
		n := time.Now()
		return time.Date(n.Year(), n.Month(), n.Day(), hour, 0, 0, 0, time.Local)
	}
	gross := newFile(strings.Repeat("v", 500), "video/mp4")
	// First filling: at once, whatever the time.
	g.publish(gross)
	if !mustSync(t, s) {
		t.Fatal("Erstbefüllung wurde verschoben")
	}
	neu := newFile(strings.Repeat("w", 500), "video/mp4")
	env := g.publish(gross, neu)
	if _, err := s.Sync(context.Background()); !errors.Is(err, ErrDeferred) {
		t.Fatalf("erwartet Verschieben, bekam %v", err)
	}
	// Small files and images are not deferred.
	g.publish(gross, newFile("kleines Bild", "image/webp"))
	if !mustSync(t, s) {
		t.Fatal("kleine Datei verschoben")
	}
	g.mu.Lock()
	g.env = env
	g.mu.Unlock()
	hour = 2
	if !mustSync(t, s) || s.ActiveVersion() != env.Version {
		t.Fatal("im Nacht-Fenster nicht geladen")
	}
}
