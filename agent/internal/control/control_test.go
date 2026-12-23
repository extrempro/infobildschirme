package control

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

type recorder struct {
	mu    sync.Mutex
	calls []string
}

var names = map[Action]string{Reboot: "reboot", KioskRestart: "kiosk restart", DisplayOn: "display an", DisplayOff: "display aus"}

func (r *recorder) run(_ context.Context, a Action) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.calls = append(r.calls, names[a])
	return nil
}

func (r *recorder) snapshot() []string {
	r.mu.Lock()
	defer r.mu.Unlock()
	return append([]string(nil), r.calls...)
}

func (r *recorder) wait(t *testing.T, n int) []string {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for {
		r.mu.Lock()
		calls := append([]string(nil), r.calls...)
		r.mu.Unlock()
		if len(calls) >= n || time.Now().After(deadline) {
			return calls
		}
		time.Sleep(time.Millisecond)
	}
}

func newControl(t *testing.T) (*Control, *recorder) {
	rec := &recorder{}
	c := New(Enabled{Reboot: true, KioskRestart: true, CECDevice: "/dev/cec0"}, t.Logf)
	c.Run = rec.run
	c.RebootDelay = time.Millisecond
	return c, rec
}

func TestStatusAndCommands(t *testing.T) {
	c, rec := newControl(t)
	now := time.Date(2027, 1, 13, 10, 0, 0, 0, time.UTC)
	c.Now = func() time.Time { return now }
	c.SetCode("AB3K7M")
	if s := c.Status(); s.Zustand != "koppeln" || s.Code != "AB3K7M" || s.IdentifizierenBis != nil {
		t.Fatalf("Status: %+v", s)
	}
	c.SetZustand("bereit")
	if s := c.Status(); s.Code != "" {
		t.Fatal("Code nach der Kopplung noch sichtbar")
	}

	if ok, _ := c.Execute("id", "neu_laden"); !ok || c.Status().NeuLaden != 1 {
		t.Fatal("neu_laden")
	}
	if ok, _ := c.Execute("id", "identifizieren"); !ok || c.Status().IdentifizierenBis == nil {
		t.Fatal("identifizieren")
	}
	now = now.Add(IdentifyFor + time.Second)
	if c.Status().IdentifizierenBis != nil {
		t.Fatal("Identifizieren endet nicht")
	}
	if ok, _ := c.Execute("id", "neu_starten"); !ok {
		t.Fatal("neu_starten")
	}
	if calls := rec.wait(t, 1); len(calls) != 1 || calls[0] != "reboot" {
		t.Fatalf("Aufrufe: %v", calls)
	}
	if ok, msg := c.Execute("id", "formatieren"); ok || msg == "" {
		t.Fatal("unbekannter Befehl angenommen")
	}
}

func TestRebootNotConfigured(t *testing.T) {
	c := New(Enabled{}, t.Logf)
	if ok, msg := c.Execute("id", "neu_starten"); ok || !strings.Contains(msg, "nicht eingerichtet") {
		t.Fatalf("ok=%v %q", ok, msg)
	}
}

func TestDisplayFollowsShutdownTime(t *testing.T) {
	c, rec := newControl(t)
	c.LifeSign(Lebenszeichen{Wiedergabe: Wiedergabe{Zustand: "playlist"}})
	c.LifeSign(Lebenszeichen{Wiedergabe: Wiedergabe{Zustand: "rueckfall"}}) // still on: no second call
	c.LifeSign(Lebenszeichen{Wiedergabe: Wiedergabe{Zustand: "aus"}})
	c.LifeSign(Lebenszeichen{Wiedergabe: Wiedergabe{Zustand: "aus"}})
	c.LifeSign(Lebenszeichen{Wiedergabe: Wiedergabe{Zustand: "playlist"}})
	calls := rec.wait(t, 3)
	time.Sleep(10 * time.Millisecond)
	if got := strings.Join(rec.wait(t, 3), ","); len(calls) != 3 || !strings.Contains(got, "display aus") || strings.Count(got, "display an") != 2 {
		t.Fatalf("Aufrufe: %v", got)
	}
}

func TestWatchdogRestartsSilentKiosk(t *testing.T) {
	c, rec := newControl(t)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	// The UI reports during the grace time and then falls silent.
	c.LifeSign(Lebenszeichen{Wiedergabe: Wiedergabe{Zustand: "playlist"}})
	go c.Watchdog(ctx, 5*time.Millisecond, 40*time.Millisecond, 20*time.Millisecond)
	calls := rec.wait(t, 2)
	found := false
	for _, call := range calls {
		found = found || call == "kiosk restart"
	}
	if !found {
		t.Fatalf("Kiosk nicht neu gestartet: %v", calls)
	}
	if c.Gesundheit().UINeustarts < 1 {
		t.Fatal("Neustart der Oberfläche nicht gezählt")
	}
}

func TestAnzeigeNeu(t *testing.T) {
	c, rec := newControl(t)
	c.AnzeigeNeu(context.Background())
	if calls := rec.wait(t, 1); calls[0] != "kiosk restart" || c.Gesundheit().UINeustarts != 1 {
		t.Fatalf("%v %+v", calls, c.Gesundheit())
	}
	c.On.KioskRestart = false
	c.AnzeigeNeu(context.Background())
	if c.Gesundheit().UINeustarts != 1 {
		t.Fatal("ohne Freigabe neu gestartet")
	}
}

func TestWatchdogKeepsQuietWhileUIReports(t *testing.T) {
	c, rec := newControl(t)
	ctx, cancel := context.WithCancel(context.Background())
	go c.Watchdog(ctx, 5*time.Millisecond, 60*time.Millisecond, 0)
	for i := 0; i < 20; i++ {
		c.LifeSign(Lebenszeichen{Wiedergabe: Wiedergabe{Zustand: "playlist"}})
		time.Sleep(5 * time.Millisecond)
	}
	cancel()
	for _, call := range rec.wait(t, 1) {
		if call == "kiosk restart" {
			t.Fatal("Kiosk trotz Lebenszeichen neu gestartet")
		}
	}
}

func TestCECDeviceMustBeADevicePath(t *testing.T) {
	for _, ok := range []string{"/dev/cec0", "/dev/cec12"} {
		if !ValidCECDevice(ok) {
			t.Errorf("%s abgelehnt", ok)
		}
	}
	for _, bad := range []string{"", "cec0", "/dev/cec0; reboot", "/dev/sda", "/dev/cec0 --help", "../dev/cec0"} {
		if ValidCECDevice(bad) {
			t.Errorf("%q angenommen", bad)
		}
	}
	// Without a valid device the display action does not start any program.
	if err := execute(context.Background(), DisplayOff, "/dev/sda"); err == nil {
		t.Fatal("ungültiges Gerät ausgeführt")
	}
}

func TestDrehung(t *testing.T) {
	c, rec := newControl(t)
	if changed, err := c.SetDrehung(90); changed || err != nil {
		t.Fatal("ohne Verzeichnis keine Drehung")
	}
	c.DisplayDir = t.TempDir()
	if c.Drehung() != 0 {
		t.Fatal("ohne Datei 0°")
	}
	// 0 without a file: nothing to do, the kiosk already shows 0°
	if changed, _ := c.SetDrehung(0); changed {
		t.Fatal("0° ohne Datei ist keine Änderung")
	}
	if changed, err := c.SetDrehung(270); !changed || err != nil {
		t.Fatal(err)
	}
	if got := rec.wait(t, 1); len(got) != 1 || got[0] != "kiosk restart" {
		t.Fatalf("Kiosk nicht neu gestartet: %v", got)
	}
	info, err := os.Stat(filepath.Join(c.DisplayDir, "drehung"))
	if err != nil || info.Mode().Perm() != 0o644 {
		t.Fatalf("Datei: %v %v", info, err)
	}
	raw, _ := os.ReadFile(filepath.Join(c.DisplayDir, "drehung"))
	if string(raw) != "270\n" || c.Drehung() != 270 {
		t.Fatalf("Inhalt %q", raw)
	}
	// unchanged: no restart
	if changed, _ := c.SetDrehung(270); changed {
		t.Fatal("gleiche Drehung neu geschrieben")
	}
	if _, err := c.SetDrehung(45); err == nil {
		t.Fatal("45° angenommen")
	}
	if len(rec.wait(t, 2)) != 1 {
		t.Fatal("unnötiger Neustart")
	}
	// back to 0: restart again
	if changed, _ := c.SetDrehung(0); !changed || c.Drehung() != 0 {
		t.Fatal("zurück auf 0° nicht übernommen")
	}
	// garbage in the file counts as 0
	_ = os.WriteFile(filepath.Join(c.DisplayDir, "drehung"), []byte("quer"), 0o644)
	if c.Drehung() != 0 {
		t.Fatal("unlesbare Datei nicht 0°")
	}
}

func TestMarkHealthy(t *testing.T) {
	c, _ := newControl(t)
	path := filepath.Join(t.TempDir(), "gesund")
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	var ready atomic.Bool
	done := make(chan struct{})
	go func() {
		c.MarkHealthy(ctx, time.Millisecond, func() bool { return ready.Load() && c.UISeen() }, path)
		close(done)
	}()
	time.Sleep(20 * time.Millisecond)
	if _, err := os.Stat(path); err == nil {
		t.Fatal("zu früh gesund")
	}
	c.LifeSign(Lebenszeichen{Wiedergabe: Wiedergabe{Zustand: "playlist"}})
	ready.Store(true)
	<-done
	info, err := os.Stat(path)
	if err != nil || info.Mode().Perm() != 0o644 {
		t.Fatalf("Meldung: %v %v", info, err)
	}
}

func TestWiedergabeNurFrisch(t *testing.T) {
	jetzt := time.Date(2027, 1, 13, 10, 0, 0, 0, time.UTC)
	c := New(Enabled{}, func(string, ...any) {})
	c.Now = func() time.Time { return jetzt }
	if c.Wiedergabe(time.Minute) != nil {
		t.Fatal("ohne Meldung erwartet nil")
	}
	c.LifeSign(Lebenszeichen{Wiedergabe: Wiedergabe{Zustand: "playlist", Playlist: "Foyer", Folie: 1, Folien: 2}})
	if w := c.Wiedergabe(time.Minute); w == nil || w.Playlist != "Foyer" || w.Folie != 1 {
		t.Fatalf("%+v", w)
	}
	jetzt = jetzt.Add(2 * time.Minute)
	if c.Wiedergabe(time.Minute) != nil {
		t.Fatal("veraltete Meldung")
	}
}

func TestDiagnoseBefehle(t *testing.T) {
	c := New(Enabled{}, func(string, ...any) {})
	if ok, msg := c.Execute("id", "screenshot"); ok || !strings.Contains(msg, "nicht eingerichtet") {
		t.Fatalf("ohne Screenshot: %v %q", ok, msg)
	}
	var bekommen string
	c.Screenshot = func(_ context.Context, id string) error { bekommen = id; return nil }
	c.Logs = func(context.Context, string) error { return errors.New("Logs nicht lesbar (journalctl)") }
	if ok, _ := c.Execute("b-1", "screenshot"); !ok || bekommen != "b-1" {
		t.Fatalf("Screenshot: %v %q", ok, bekommen)
	}
	if ok, msg := c.Execute("b-2", "logs"); ok || msg != "Logs nicht lesbar (journalctl)" {
		t.Fatalf("Logs: %v %q", ok, msg)
	}
}

func TestTestbild(t *testing.T) {
	jetzt := time.Date(2027, 1, 13, 10, 0, 0, 0, time.UTC)
	c := New(Enabled{}, func(string, ...any) {})
	c.Now = func() time.Time { return jetzt }
	if ok, _ := c.Execute("id", "testbild"); !ok || c.Status().TestbildBis == nil {
		t.Fatal("Testbild fehlt")
	}
	jetzt = jetzt.Add(TestbildFor)
	if c.Status().TestbildBis != nil {
		t.Fatal("Testbild endet nicht")
	}
}

func TestPruefseite(t *testing.T) {
	jetzt := time.Date(2027, 1, 13, 1, 30, 0, 0, time.UTC)
	c := New(Enabled{}, func(string, ...any) {})
	c.Now = func() time.Time { return jetzt }
	c.Pruefseite(jetzt.Add(30 * time.Second))
	if c.Status().PruefseiteBis == nil {
		t.Fatal("Prüfseite fehlt")
	}
	c.Pruefseite(time.Time{})
	if c.Status().PruefseiteBis != nil {
		t.Fatal("Prüfseite endet nicht")
	}
	if s := UngesundText("infobildschirme-agent/0.1.0"); s != "ungesund infobildschirme-agent/0.1.0\n" {
		t.Fatalf("%q", s)
	}
}

func TestDisplayVonHand(t *testing.T) {
	c := New(Enabled{}, func(string, ...any) {})
	if ok, msg := c.Execute("id", "display_aus"); ok || !strings.Contains(msg, "HDMI-CEC") {
		t.Fatalf("ohne CEC: %v %q", ok, msg)
	}
	c = New(Enabled{CECDevice: "/dev/cec0"}, func(string, ...any) {})
	var mu sync.Mutex
	var aufrufe []Action
	c.Run = func(_ context.Context, a Action) error {
		mu.Lock()
		defer mu.Unlock()
		aufrufe = append(aufrufe, a)
		return nil
	}
	if ok, _ := c.Execute("id", "display_aus"); !ok {
		t.Fatal("display_aus")
	}
	if steuerbar, aus := c.Display(); !steuerbar || !aus {
		t.Fatalf("Zustand: %v %v", steuerbar, aus)
	}
	// Life signs do not switch it on again.
	c.LifeSign(Lebenszeichen{Wiedergabe: Wiedergabe{Zustand: "playlist"}})
	c.LifeSign(Lebenszeichen{Wiedergabe: Wiedergabe{Zustand: "rueckfall"}})
	time.Sleep(20 * time.Millisecond)
	mu.Lock()
	if len(aufrufe) != 1 || aufrufe[0] != DisplayOff {
		t.Fatalf("Aufrufe: %v", aufrufe)
	}
	mu.Unlock()
	if ok, _ := c.Execute("id", "display_an"); !ok {
		t.Fatal("display_an")
	}
	if _, aus := c.Display(); aus {
		t.Fatal("noch aus")
	}
	c.Run = func(context.Context, Action) error { return errors.New("kein CEC-Partner") }
	if ok, msg := c.Execute("id", "display_aus"); ok || !strings.Contains(msg, "reagiert nicht") {
		t.Fatalf("Fehler: %v %q", ok, msg)
	}
}

func TestNotfallSchaltetDisplayEin(t *testing.T) {
	c := New(Enabled{CECDevice: "/dev/cec0"}, func(string, ...any) {})
	var mu sync.Mutex
	var aufrufe []Action
	c.Run = func(_ context.Context, a Action) error {
		mu.Lock()
		defer mu.Unlock()
		aufrufe = append(aufrufe, a)
		return nil
	}
	if ok, _ := c.Execute("id", "display_aus"); !ok {
		t.Fatal("display_aus")
	}
	c.LifeSign(Lebenszeichen{Wiedergabe: Wiedergabe{Zustand: "notfall"}})
	time.Sleep(20 * time.Millisecond)
	mu.Lock()
	defer mu.Unlock()
	if len(aufrufe) != 2 || aufrufe[1] != DisplayOn {
		t.Fatalf("Aufrufe: %v", aufrufe)
	}
	if _, aus := c.Display(); aus {
		t.Fatal("nach Notfall noch von Hand aus")
	}
}

func TestUpdateJetzt(t *testing.T) {
	c := New(Enabled{}, func(string, ...any) {})
	if ok, msg := c.Execute("id", "update_jetzt"); ok || !strings.Contains(msg, "nicht eingerichtet") {
		t.Fatalf("ohne Updater: %v %q", ok, msg)
	}
	aufrufe := 0
	c.UpdateJetzt = func() (bool, string) { aufrufe++; return true, "Update 1.2.3 wird geladen" }
	if ok, msg := c.Execute("id", "update_jetzt"); !ok || msg != "Update 1.2.3 wird geladen" || aufrufe != 1 {
		t.Fatalf("mit Updater: %v %q %d", ok, msg, aufrufe)
	}
}

func TestSelbsttestUndNeustartMerker(t *testing.T) {
	c, rec := newControl(t)
	if ok, msg := c.Execute("id", "selbsttest"); ok || !strings.Contains(msg, "nicht eingerichtet") {
		t.Fatalf("ohne Selbsttest: ok=%v %q", ok, msg)
	}
	c.Selbsttest = func() (bool, string) { return true, "✓ DNS ok" }
	if ok, msg := c.Execute("id", "selbsttest"); !ok || msg != "✓ DNS ok" {
		t.Fatalf("Selbsttest: ok=%v %q", ok, msg)
	}
	if ok, msg := c.Execute("id", "prozesse"); ok || !strings.Contains(msg, "nicht eingerichtet") {
		t.Fatalf("ohne Prozessliste: ok=%v %q", ok, msg)
	}
	c.Prozesse = func() (bool, string) { return true, "Chromium ×3: 400 MB, 30 %" }
	if ok, msg := c.Execute("id", "prozesse"); !ok || msg != "Chromium ×3: 400 MB, 30 %" {
		t.Fatalf("Prozesse: ok=%v %q", ok, msg)
	}
	gemerkt := false
	c.BeforeReboot = func() { gemerkt = true }
	if ok, _ := c.Execute("id", "neu_starten"); !ok || !gemerkt {
		t.Fatal("Neustart ohne Merker")
	}
	rec.wait(t, 1)
}

func TestFolieSeitUndGesundheit(t *testing.T) {
	jetzt := time.Date(2027, 1, 13, 10, 0, 0, 0, time.UTC)
	c := New(Enabled{}, func(string, ...any) {})
	c.Now = func() time.Time { return jetzt }
	w := Wiedergabe{Zustand: "playlist", PlaylistID: "p", Folie: 1, Folien: 3}
	c.LifeSign(Lebenszeichen{Wiedergabe: w, Fehler: 2})
	jetzt = jetzt.Add(15 * time.Second)
	c.LifeSign(Lebenszeichen{Wiedergabe: w, Verworfen: 7})
	if got := *c.Wiedergabe(time.Minute).FolieSeit; !got.Equal(jetzt.Add(-15 * time.Second)) {
		t.Fatalf("gleiche Folie: %v", got)
	}
	w.Folie = 2
	c.LifeSign(Lebenszeichen{Wiedergabe: w, Fehler: 1})
	if got := *c.Wiedergabe(time.Minute).FolieSeit; !got.Equal(jetzt) {
		t.Fatalf("neue Folie: %v", got)
	}
	if g := c.Gesundheit(); g.UIFehler != 3 || g.BilderVerworfen != 7 {
		t.Fatalf("%+v", g)
	}
	l := c.Bildlage(time.Minute)
	if l == nil || l.Folie != 2 || l.Folien != 3 || !l.FolieSeit.Equal(jetzt) {
		t.Fatal("Bildlage")
	}
	c.LifeSign(Lebenszeichen{Wiedergabe: Wiedergabe{Zustand: "aus"}})
	if c.Bildlage(time.Minute) != nil {
		t.Fatal("in der Abschaltzeit aktiv")
	}
}

func TestWatchdogWartetOhneDisplay(t *testing.T) {
	c, rec := newControl(t)
	var mu sync.Mutex
	da := false
	c.DisplayDa = func() bool { mu.Lock(); defer mu.Unlock(); return da }
	var logs []string
	var logMu sync.Mutex
	c.Log = func(format string, args ...any) {
		logMu.Lock()
		defer logMu.Unlock()
		logs = append(logs, fmt.Sprintf(format, args...))
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	// silent UI, but no screen: no restart
	go c.Watchdog(ctx, 2*time.Millisecond, 10*time.Millisecond, 0)
	time.Sleep(60 * time.Millisecond)
	for _, call := range rec.snapshot() {
		if call == "kiosk restart" {
			t.Fatal("Kiosk ohne Display neu gestartet")
		}
	}
	// screen back: the watchdog judges again
	mu.Lock()
	da = true
	mu.Unlock()
	found := false
	for _, call := range rec.wait(t, 1) {
		found = found || call == "kiosk restart"
	}
	if !found {
		t.Fatal("Kiosk nach Rückkehr des Displays nicht neu gestartet")
	}
	logMu.Lock()
	defer logMu.Unlock()
	text := strings.Join(logs, "\n")
	if !strings.Contains(text, "Kein Display angeschlossen") || !strings.Contains(text, "Display wieder angeschlossen") {
		t.Errorf("Protokoll: %s", text)
	}
}

func TestGesund(t *testing.T) {
	for _, f := range []struct {
		ui, gateway, manifest, display, want bool
	}{
		{true, true, false, true, true},
		{true, false, true, true, true},
		{false, true, true, true, false},  // UI never reported with a screen: not healthy
		{false, true, false, false, true}, // no screen: the gateway is enough
		{false, false, true, false, false},
	} {
		if got := Gesund(f.ui, f.gateway, f.manifest, f.display); got != f.want {
			t.Errorf("%+v: %v", f, got)
		}
	}
}

func TestDisplayPruefenBefehl(t *testing.T) {
	c, _ := newControl(t)
	if ok, m := c.Execute("id", "display_pruefen"); ok || !strings.Contains(m, "nicht eingerichtet") {
		t.Fatalf("ohne Prüfung: %v %q", ok, m)
	}
	c.DisplayPruefen = func() (bool, string) { return true, "✓ Display per RS232 (MDC) an ttyS0" }
	if ok, m := c.Execute("id", "display_pruefen"); !ok || !strings.HasPrefix(m, "✓ Display") {
		t.Fatalf("%v %q", ok, m)
	}
}

// anzeigeFake switches over "RS232" and records the calls.
type anzeigeFake struct {
	mu        sync.Mutex
	steuerbar bool
	fehler    error
	an        []bool
}

func (a *anzeigeFake) Steuerbar() bool { return a.steuerbar }
func (a *anzeigeFake) Schalten(_ context.Context, an bool) (string, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.an = append(a.an, an)
	return "RS232", a.fehler
}
func (a *anzeigeFake) aufrufe() []bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	return append([]bool(nil), a.an...)
}

func TestDisplayUeberAnzeige(t *testing.T) {
	c, rec := newControl(t)
	f := &anzeigeFake{steuerbar: true}
	c.Anzeige = f
	if ok, msg := c.Execute("id", "display_aus"); !ok || !strings.Contains(msg, "per RS232") {
		t.Fatalf("%v %q", ok, msg)
	}
	if s, aus := c.Display(); !s || !aus {
		t.Fatal("Display()")
	}
	if ok, msg := c.Execute("id", "display_an"); !ok || msg != "Display an per RS232" {
		t.Fatalf("%v %q", ok, msg)
	}
	// the shutdown time switches through the same way
	c.LifeSign(Lebenszeichen{Wiedergabe: Wiedergabe{Zustand: "aus"}})
	deadline := time.Now().Add(2 * time.Second)
	for len(f.aufrufe()) < 3 && time.Now().Before(deadline) {
		time.Sleep(time.Millisecond)
	}
	if got := f.aufrufe(); len(got) != 3 || got[0] || !got[1] || got[2] {
		t.Fatalf("Aufrufe: %v", got)
	}
	if len(rec.snapshot()) != 0 {
		t.Fatalf("CEC über Run trotz Anzeige: %v", rec.snapshot())
	}
	// fails: an error message, the state stays
	f.fehler = errors.New("kein Display")
	if ok, msg := c.Execute("id", "display_aus"); ok || !strings.Contains(msg, "reagiert nicht") {
		t.Fatalf("%v %q", ok, msg)
	}
	f.steuerbar = false
	if ok, msg := c.Execute("id", "display_aus"); ok || !strings.Contains(msg, "Display prüfen") {
		t.Fatalf("%v %q", ok, msg)
	}
	if s, _ := c.Display(); s {
		t.Fatal("steuerbar ohne Weg")
	}
}

func TestDisplaySoll(t *testing.T) {
	c, _ := newControl(t)
	now := time.Date(2027, 1, 13, 22, 0, 0, 0, time.UTC)
	c.Now = func() time.Time { return now }
	if !c.DisplaySoll() {
		t.Fatal("ohne Meldung der Oberfläche: an (wecken)")
	}
	c.LifeSign(Lebenszeichen{Wiedergabe: Wiedergabe{Zustand: "aus"}})
	if c.DisplaySoll() {
		t.Fatal("Abschaltzeit: aus")
	}
	now = now.Add(3 * time.Minute)
	if !c.DisplaySoll() {
		t.Fatal("alte Meldung: an")
	}
	c.LifeSign(Lebenszeichen{Wiedergabe: Wiedergabe{Zustand: "playlist"}})
	if ok, _ := c.Execute("id", "display_aus"); !ok || c.DisplaySoll() {
		t.Fatal("von der IT aus: aus")
	}
}

func TestUISeenOnlyOwnVersion(t *testing.T) {
	c := New(Enabled{}, t.Logf)
	c.Version = "infobildschirme-agent/0.2.0"
	w := Wiedergabe{Zustand: "playlist"}
	c.LifeSign(Lebenszeichen{Wiedergabe: w})
	c.LifeSign(Lebenszeichen{Wiedergabe: w, Agent: "infobildschirme-agent/0.1.0"})
	if c.UISeen() {
		t.Fatal("Seite der vorigen Version zählt")
	}
	c.LifeSign(Lebenszeichen{Wiedergabe: w, Agent: c.Version})
	if !c.UISeen() {
		t.Fatal("eigene Seite zählt nicht")
	}
}
