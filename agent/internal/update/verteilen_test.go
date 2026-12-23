package update

import (
	"context"
	"crypto/x509"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/extrempro/infobildschirme/agent/internal/manifest"
	"github.com/extrempro/infobildschirme/agent/internal/testca"
)

type updaterTest struct {
	u        *Updater
	env      *manifest.Envelope
	starts   int
	startErr error
	served   map[string][]byte
}

// newUpdater serves the files of a signed package (version 0.11.0) like the gateway.
func newUpdater(t *testing.T, running string) *updaterTest {
	t.Helper()
	startFrist = 10 * time.Millisecond
	ca := testca.New("Test")
	src := writePackage(t, ca.ManifestSigner(x509.ExtKeyUsageCodeSigning), nil)
	var env manifest.Envelope
	raw, _ := os.ReadFile(filepath.Join(src, EnvelopeFile))
	must(t, json.Unmarshal(raw, &env))
	ut := &updaterTest{env: &env, served: map[string][]byte{sum(systemData): systemData, sum(kernelData): kernelData}}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		data, ok := ut.served[strings.TrimPrefix(r.URL.Path, "/v1/dateien/")]
		if !ok {
			http.NotFound(w, r)
			return
		}
		_, _ = w.Write(data)
	}))
	t.Cleanup(srv.Close)
	data := t.TempDir()
	ut.u = &Updater{
		Dir: filepath.Join(data, "update"), StatePath: filepath.Join(data, "update-stand.json"),
		Running: running, Roots: ca.RootPool(), HTTP: srv.Client(), BaseURL: srv.URL,
		Window:    func(time.Time) bool { return true },
		FreeBytes: func(string) (int64, error) { return 1 << 40, nil },
		Start: func(context.Context) error {
			ut.starts++
			return ut.startErr
		},
		Log: t.Logf,
	}
	return ut
}

func (ut *updaterTest) want(t *testing.T, zustand, meldung string) {
	t.Helper()
	s := ut.u.Stand()
	if s == nil || s.Zustand != zustand || !strings.Contains(s.Meldung, meldung) {
		t.Fatalf("Stand: %+v, erwartet %s %q", s, zustand, meldung)
	}
}

func TestUpdaterInstalls(t *testing.T) {
	ut := newUpdater(t, "0.10.1")
	ctx := context.Background()
	ut.u.Check(ctx, nil)
	if ut.u.Stand() != nil {
		t.Fatal("Stand ohne Update")
	}
	ut.u.Check(ctx, ut.env)
	ut.want(t, Einspielen, "")
	if ut.starts != 1 {
		t.Fatalf("Dienst %d-mal gestartet", ut.starts)
	}
	b, _ := os.ReadFile(filepath.Join(ut.u.Dir, KernelFile))
	if string(b) != string(kernelData) {
		t.Fatal("Kernel-Paket nicht geladen")
	}
	if st := ut.u.readState(); st.Version != "0.11.0" || st.Zustand != Einspielen {
		t.Fatalf("Zustand: %+v", st)
	}

	// Reboot into the new version: reported as current, package removed.
	ut.u.Running = "0.11.0"
	ut.u.Init()
	ut.want(t, Aktuell, "")
	if _, err := os.Stat(filepath.Join(ut.u.Dir, SystemFile)); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("Paket nicht entfernt")
	}
	ut.u.Check(ctx, ut.env)
	ut.want(t, Aktuell, "")
	if ut.starts != 1 {
		t.Fatal("noch einmal eingespielt")
	}
}

func TestUpdaterRolledBackNenntDenGrund(t *testing.T) {
	for version, want := range map[string]string{
		"0.11.0": "Version 0.11.0 ist nicht gesund (kein Bildschirmfoto möglich), zurück auf 0.10.1",
		"0.9.0":  "Version 0.11.0 ist nicht gestartet oder nicht gesund, zurück auf 0.10.1",
	} {
		ut := newUpdater(t, "0.10.1")
		ut.u.GrundPath = filepath.Join(t.TempDir(), "grund.json")
		raw := []byte(`{"version":"` + version + `","grund":"kein Bildschirmfoto möglich"}`)
		if err := os.WriteFile(ut.u.GrundPath, raw, 0o600); err != nil {
			t.Fatal(err)
		}
		ut.u.Check(context.Background(), ut.env)
		ut.u.Init()
		ut.want(t, Zurueckgesetzt, want)
	}
}

func TestUpdaterRolledBack(t *testing.T) {
	ut := newUpdater(t, "0.10.1")
	ctx := context.Background()
	ut.u.Check(ctx, ut.env)
	// The new version ran once, then the boot menu went back to 0.10.1.
	ut.u.Running = "0.11.0"
	ut.u.Init()
	ut.u.Running = "0.10.1"
	ut.u.Init()
	ut.want(t, Zurueckgesetzt, "zurück auf 0.10.1")
	ut.u.Check(ctx, ut.env)
	ut.want(t, Zurueckgesetzt, "")
	if ut.starts != 1 {
		t.Fatal("zurückgesetzte Version erneut eingespielt")
	}
}

func TestUpdaterStartFails(t *testing.T) {
	ut := newUpdater(t, "0.10.1")
	ut.startErr = errors.New("exit 1")
	ctx := context.Background()
	ut.u.Check(ctx, ut.env)
	ut.want(t, Fehler, "journalctl -u infobildschirme-update")
	ut.u.Check(ctx, ut.env)
	if ut.starts != 1 {
		t.Fatal("nach Fehler erneut eingespielt")
	}
}

func TestUpdaterWindow(t *testing.T) {
	ut := newUpdater(t, "0.10.1")
	ctx := context.Background()
	ut.u.Window = func(time.Time) bool { return false }
	ut.u.Check(ctx, ut.env)
	ut.want(t, Wartet, "Nacht-Fenster")
	if _, err := os.Stat(filepath.Join(ut.u.Dir, SystemFile)); err == nil {
		t.Fatal("außerhalb des Fensters geladen")
	}
	// Loaded (e.g. last night), the window closed before installing: ready, waits.
	in, err := imageArt.Parse(ut.env, ut.u.Roots, time.Now())
	must(t, err)
	must(t, ut.u.fetch(ctx, ut.env, in))
	ut.u.Check(ctx, ut.env)
	ut.want(t, Bereit, "Wartungsfenster")
}

func TestUpdaterRefuses(t *testing.T) {
	ctx := context.Background()
	cases := map[string]struct {
		running string
		change  func(ut *updaterTest)
		zustand string
		meldung string
	}{
		"gleiche Version":      {running: "0.11.0", zustand: Aktuell},
		"neuere läuft":         {running: "0.12.0", zustand: Wartet, meldung: "neuere Version"},
		"Entwicklungsstand":    {running: "dev", zustand: Fehler, meldung: "Entwicklungsstand"},
		"ohne Wurzel im Image": {running: "0.10.1", change: func(ut *updaterTest) { ut.u.Roots = nil }, zustand: Fehler, meldung: "update-wurzel.pem"},
		"fremde Wurzel":        {running: "0.10.1", change: func(ut *updaterTest) { ut.u.Roots = testca.New("Fremd").RootPool() }, zustand: Fehler, meldung: "nicht vertrauenswürdig"},
		"Datei verändert":      {running: "0.10.1", change: func(ut *updaterTest) { ut.served[sum(kernelData)] = []byte("anderer-kern") }, zustand: Fehler, meldung: "kernel.efi"},
		"zu wenig Platz":       {running: "0.10.1", change: func(ut *updaterTest) { ut.u.FreeBytes = func(string) (int64, error) { return 1, nil } }, zustand: Fehler, meldung: "Speicherplatz"},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			ut := newUpdater(t, c.running)
			if c.change != nil {
				c.change(ut)
			}
			ut.u.Check(ctx, ut.env)
			ut.want(t, c.zustand, c.meldung)
			if ut.starts != 0 {
				t.Fatal("eingespielt")
			}
			if s := ut.u.Stand(); s.Version != "0.11.0" {
				t.Fatalf("Version im Stand: %q", s.Version)
			}
		})
	}
}

func TestCompareVersions(t *testing.T) {
	for _, c := range []struct {
		a, b string
		want int
	}{
		{"0.10.0", "0.9.0", 1},
		{"0.9.10", "0.10.0", -1},
		{"0.11.0", "0.11.0", 0},
		{"0.11", "0.11.0", 0},
		{"0.11.0-rc1", "0.11.0", -1},
		{"1.0.0", "0.99.99", 1},
	} {
		if got := CompareVersions(c.a, c.b); got != c.want {
			t.Errorf("%s vs %s: %d", c.a, c.b, got)
		}
	}
}

func TestUpdaterJetzt(t *testing.T) {
	ut := newUpdater(t, "0.10.1")
	ctx := context.Background()
	// Real time: the test certificates are valid around now.
	jetzt := time.Now()
	ut.u.Now = func() time.Time { return jetzt }
	ut.u.Window = func(time.Time) bool { return false }
	ut.u.Check(ctx, ut.env)
	ut.want(t, Wartet, "Nacht-Fenster")
	// The IT asks for it: loaded and installed at once.
	if ok, msg := ut.u.Jetzt(ut.env); !ok || !strings.Contains(msg, "0.11.0") {
		t.Fatalf("Jetzt: %v %q", ok, msg)
	}
	ut.u.Check(ctx, ut.env)
	if ut.starts != 1 {
		t.Fatal("nicht sofort eingespielt")
	}
}

func TestUpdaterJetztFrist(t *testing.T) {
	ut := newUpdater(t, "0.10.1")
	ctx := context.Background()
	// Real time: the test certificates are valid around now.
	jetzt := time.Now()
	ut.u.Now = func() time.Time { return jetzt }
	ut.u.Window = func(time.Time) bool { return false }
	if ok, _ := ut.u.Jetzt(ut.env); !ok {
		t.Fatal("abgelehnt")
	}
	jetzt = jetzt.Add(JetztFrist)
	ut.u.Check(ctx, ut.env)
	ut.want(t, Wartet, "Nacht-Fenster")
}

func TestUpdaterJetztAbgelehnt(t *testing.T) {
	ut := newUpdater(t, "0.10.1")
	if ok, msg := ut.u.Jetzt(nil); ok || !strings.Contains(msg, "kein Update freigegeben") {
		t.Fatalf("ohne Freigabe: %v %q", ok, msg)
	}
	aktuell := newUpdater(t, "0.11.0")
	if ok, msg := aktuell.u.Jetzt(aktuell.env); ok || !strings.Contains(msg, "läuft bereits") {
		t.Fatalf("gleiche Version: %v %q", ok, msg)
	}
	ut.startErr = errors.New("exit 1")
	ut.u.Check(context.Background(), ut.env)
	if ok, msg := ut.u.Jetzt(ut.env); ok || !strings.Contains(msg, "schon gescheitert") {
		t.Fatalf("nach Fehler: %v %q", ok, msg)
	}
}

func TestFortschrittMisstDateien(t *testing.T) {
	alt := fortschrittTakt
	fortschrittTakt = 10 * time.Millisecond
	defer func() { fortschrittTakt = alt }()
	dir := t.TempDir()
	u := &Updater{Dir: dir}
	in := &Paket{Dateien: []Datei{{Datei: "system.zst", Groesse: 300}, {Datei: "kernel.efi", Groesse: 100}}}
	// kernel finished, system half loaded
	if err := os.WriteFile(filepath.Join(dir, "kernel.efi"), make([]byte, 100), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "system.zst.part"), make([]byte, 150), 0o600); err != nil {
		t.Fatal(err)
	}
	stop := u.fortschritt("0.41.0", in)
	time.Sleep(50 * time.Millisecond)
	stop()
	s := u.Stand()
	if s == nil || s.Zustand != Laedt || s.Bytes != 250 || s.Gesamt != 400 {
		t.Fatalf("Stand: %+v", s)
	}
}

func TestUpdaterErneut(t *testing.T) {
	ut := newUpdater(t, "0.10.1")
	ctx := context.Background()
	ut.startErr = errors.New("exit 1")
	ut.u.Check(ctx, ut.env)
	ut.want(t, Fehler, "")
	if ok, msg := ut.u.Erneut(nil); ok || !strings.Contains(msg, "kein Update freigegeben") {
		t.Fatalf("ohne Freigabe: %v %q", ok, msg)
	}
	if ok, msg := ut.u.Erneut(ut.env); !ok || !strings.Contains(msg, "0.11.0") {
		t.Fatalf("Erneut: %v %q", ok, msg)
	}
	ut.startErr = nil
	ut.u.Check(ctx, ut.env)
	ut.want(t, Einspielen, "")
	if ut.starts != 2 {
		t.Fatalf("Dienst %d-mal gestartet", ut.starts)
	}
	// Nothing failed: nothing to forget.
	if ok, msg := ut.u.Erneut(ut.env); ok || !strings.Contains(msg, "kein Fehler vermerkt") {
		t.Fatalf("ohne Fehler: %v %q", ok, msg)
	}
}

func TestUpdaterZurueckgezogenWaehrendDownload(t *testing.T) {
	ut := newUpdater(t, "0.10.1")
	gestartet := make(chan struct{})
	weiter := make(chan struct{})
	once := false
	// The server hangs on the first file until the test lets it go.
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !once {
			once = true
			close(gestartet)
		}
		select {
		case <-weiter:
		case <-r.Context().Done():
		}
	}))
	defer srv.Close()
	defer close(weiter)
	ut.u.HTTP, ut.u.BaseURL = srv.Client(), srv.URL
	fertig := make(chan struct{})
	go func() {
		ut.u.Check(context.Background(), ut.env)
		close(fertig)
	}()
	<-gestartet
	ut.u.Ziel(ut.env) // same release: goes on
	select {
	case <-fertig:
		t.Fatal("Download trotz gleicher Freigabe beendet")
	case <-time.After(50 * time.Millisecond):
	}
	ut.u.Ziel(nil) // withdrawn
	select {
	case <-fertig:
	case <-time.After(5 * time.Second):
		t.Fatal("Download nicht abgebrochen")
	}
	if s := ut.u.Stand(); s != nil {
		t.Fatalf("Stand nach Rückzug: %+v", s)
	}
	if ut.starts != 0 {
		t.Fatal("zurückgezogenes Update eingespielt")
	}
	for _, f := range []string{EnvelopeFile, SystemFile + ".part", KernelFile + ".part"} {
		if _, err := os.Stat(filepath.Join(ut.u.Dir, f)); !errors.Is(err, os.ErrNotExist) {
			t.Fatalf("%s nicht gelöscht", f)
		}
	}
}

func TestUpdaterZurueckgezogenLoeschtPaket(t *testing.T) {
	ut := newUpdater(t, "0.10.1")
	ut.u.Window = func(time.Time) bool { return false }
	jetzt := time.Now()
	ut.u.Now = func() time.Time { return jetzt }
	if ok, _ := ut.u.Jetzt(ut.env); !ok {
		t.Fatal("abgelehnt")
	}
	ut.startErr = errors.New("exit 1")
	ut.u.Check(context.Background(), ut.env)
	ut.u.Check(context.Background(), nil)
	if _, err := os.Stat(filepath.Join(ut.u.Dir, SystemFile)); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("Paket nach Rückzug nicht gelöscht")
	}
}

func TestUpdaterPruefzeitNichtAktuell(t *testing.T) {
	ut := newUpdater(t, "0.11.0")
	offen := true
	ut.u.Pruefzeit = func() bool { return offen }
	ut.u.writeState(state{Version: "0.11.0", Zustand: Einspielen})
	ut.u.Init()
	ut.want(t, Einspielen, PruefzeitText)
	ut.u.Check(context.Background(), ut.env)
	ut.want(t, Einspielen, PruefzeitText)
	// withdrawn meanwhile: the end is still reported
	ut.u.Check(context.Background(), nil)
	ut.want(t, Einspielen, PruefzeitText)
	offen = false
	ut.want(t, Aktuell, "")
	if ut.starts != 0 {
		t.Fatal("noch einmal eingespielt")
	}
	// went back: not hidden by the check of the previous version
	offen = true
	ut.u.Running = "0.10.1"
	ut.u.Init()
	ut.want(t, Zurueckgesetzt, "zurück auf 0.10.1")
}
