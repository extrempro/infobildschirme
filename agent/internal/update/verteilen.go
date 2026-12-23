package update

import (
	"context"
	"crypto/x509"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/extrempro/infobildschirme/agent/internal/manifest"
	"github.com/extrempro/infobildschirme/agent/internal/store"
	"github.com/extrempro/infobildschirme/agent/internal/syncer"
)

// States reported to the server (gateway message update_stand, spec 6.6).
const (
	Wartet         = "wartet"
	Laedt          = "laedt"
	Bereit         = "bereit"
	Einspielen     = "einspielen"
	Aktuell        = "aktuell"
	Fehler         = "fehler"
	Zurueckgesetzt = "zurueckgesetzt"
)

// PruefzeitText explains the state while the health check of the running version is open.
const PruefzeitText = "läuft, Gesundheitsprüfung noch offen"

// gestartet marks in the state file that the new version has run once.
const gestartet = "gestartet"

// Stand is the state of the update the manifest names.
type Stand struct {
	Version string `json:"version"`
	Zustand string `json:"zustand"`
	Meldung string `json:"meldung,omitempty"`
	// Bytes and Gesamt: progress while loading.
	Bytes  int64 `json:"bytes,omitempty"`
	Gesamt int64 `json:"gesamt,omitempty"`
}

// fortschrittTakt is how often the download progress is measured.
var fortschrittTakt = 2 * time.Second

// state survives the reboot into the new version (data partition).
type state struct {
	Version string `json:"version"`
	Zustand string `json:"zustand"`
	Meldung string `json:"meldung,omitempty"`
}

const spaceReserve = 500 << 20

// startFrist: a service that restarts this agent also ends „systemctl start“ (same control
// group). Wait this long for the own stop signal before calling the installation failed.
var startFrist = 3 * time.Second

// Paket is a checked package as the updater needs it: version and files.
type Paket struct {
	Version string
	Dateien []Datei
}

// Groesse is the size of all files.
func (p *Paket) Groesse() int64 {
	var n int64
	for _, d := range p.Dateien {
		n += d.Groesse
	}
	return n
}

// Paketart says how one kind of package is checked and stored: the image (default) or the agent
// with its UI (package agentpaket).
type Paketart struct {
	// Name for the messages, Envelope the file name of the signed envelope in Dir.
	Name, Envelope string
	// Files are all file names of the package, for cleaning up.
	Files []string
	// Unit is the root service that installs it, named in the error message.
	Unit string
	// Parse checks signature and content of the envelope.
	Parse func(env *manifest.Envelope, roots *x509.CertPool, now time.Time) (*Paket, error)
	// Load checks the downloaded package in dir.
	Load func(dir string, roots *x509.CertPool, now time.Time) error
	// Danach says what happens after installing (answer to „update now“).
	Danach string
}

var imageArt = &Paketart{
	Name: "Update", Envelope: EnvelopeFile, Files: []string{SystemFile, KernelFile},
	Unit: "infobildschirme-update", Danach: "danach startet das Gerät neu",
	Parse: func(env *manifest.Envelope, roots *x509.CertPool, now time.Time) (*Paket, error) {
		in, err := Parse(env, roots, now)
		if err != nil {
			return nil, err
		}
		return &Paket{Version: in.Version, Dateien: []Datei{in.System.Datei, in.Kernel}}, nil
	},
	Load: func(dir string, roots *x509.CertPool, now time.Time) error {
		_, err := Load(dir, roots, now)
		return err
	},
}

func (u *Updater) art() *Paketart {
	if u.Art != nil {
		return u.Art
	}
	return imageArt
}

// Updater fetches the image update the manifest names, checks it and lets the root service
// (infobildschirme-update.service) write it, inside the maintenance window. It never
// retries a version that failed or was rolled back: that needs a new version.
type Updater struct {
	// Art is the kind of package; nil = image.
	Art *Paketart
	// Dir is the package folder, StatePath the state file on the data partition.
	Dir, StatePath string
	// GrundPath holds the reason (Grund) an unhealthy version left behind; empty = none.
	GrundPath string
	// Running is the own version (internal/version), e.g. "0.12.0".
	Running string
	// Roots is the root CA from the image; nil when the image has none (RootErr says why).
	Roots   *x509.CertPool
	RootErr error
	HTTP    *http.Client
	BaseURL string
	Now     func() time.Time
	// Window says whether downloading and installing may happen at t (night window).
	Window func(t time.Time) bool
	// Pruefzeit says whether the running version still has to prove itself (health check); until
	// then Stand does not call it „aktuell“ (0.140.0). nil = never.
	Pruefzeit func() bool
	// Start runs the root service and returns when it failed (on success the player reboots).
	Start func(ctx context.Context) error
	// FreeBytes reports free space of Dir (replaceable in tests).
	FreeBytes func(dir string) (int64, error)
	Log       func(format string, args ...any)

	run   sync.Mutex
	mu    sync.Mutex
	stand *Stand
	// jetzt: the IT asked to install this version at once (command „update_jetzt“) until
	// jetztBis; afterwards the night window applies again.
	jetzt    string
	jetztBis time.Time
	// laedt: version whose download runs now; stopLaden cancels it (withdrawn release, 0.122.0).
	laedt     string
	stopLaden context.CancelFunc
}

// Ziel tells the updater which update the newest manifest names (nil: none released). A
// download of another version stops at once and its files go: a withdrawn release is not
// installed (0.122.0). An install that already runs is never interrupted. Does not block.
func (u *Updater) Ziel(env *manifest.Envelope) {
	ziel := ""
	if env != nil {
		ziel = reportedVersion(env)
	}
	u.mu.Lock()
	defer u.mu.Unlock()
	if u.laedt != "" && u.laedt != ziel && u.stopLaden != nil {
		u.logf(u.art().Name+" %s: Freigabe zurückgezogen, Download abgebrochen", u.laedt)
		u.stopLaden()
		u.stopLaden = nil
	}
}

// Erneut forgets that version v failed or was rolled back on this device, so it is tried
// again in the next window or with „update now“ (command „update_erneut“, 0.122.0).
func (u *Updater) Erneut(env *manifest.Envelope) (bool, string) {
	if env == nil {
		return false, "Für dieses Gerät ist kein Update freigegeben"
	}
	v := reportedVersion(env)
	st := u.readState()
	if st.Version != v || (st.Zustand != Fehler && st.Zustand != Zurueckgesetzt) {
		return false, "Für Version " + v + " ist hier kein Fehler vermerkt"
	}
	if err := os.Remove(u.StatePath); err != nil && !errors.Is(err, os.ErrNotExist) {
		return false, "Vermerk ließ sich nicht löschen"
	}
	u.cleanup()
	u.set(nil)
	u.logf(u.art().Name+" %s: Fehler-Vermerk gelöscht, wird erneut versucht", v)
	return true, "Version " + v + " wird erneut versucht – im Nacht-Fenster oder mit „Update jetzt einspielen“"
}

// JetztFrist is how long a request „update now“ opens the window.
const JetztFrist = 2 * time.Hour

// Jetzt lets the released update env install at once instead of in the night window
// (command „update_jetzt“, decision 12/2026). It refuses what Check would not install
// anyway, so the IT gets the reason right away.
func (u *Updater) Jetzt(env *manifest.Envelope) (bool, string) {
	if env == nil {
		return false, "Für dieses Gerät ist kein Update freigegeben"
	}
	if u.Roots == nil {
		return false, "Image ohne Wurzel-Zertifikat für Updates"
	}
	in, err := u.art().Parse(env, u.Roots, u.now())
	if err != nil {
		return false, err.Error()
	}
	v := in.Version
	if v == u.Running || CompareVersions(v, u.Running) < 0 {
		return false, "Version " + u.Running + " läuft bereits"
	}
	if st := u.readState(); st.Version == v && (st.Zustand == Fehler || st.Zustand == Zurueckgesetzt) {
		return false, "Version " + v + " ist schon gescheitert; dafür braucht es eine neue Version"
	}
	u.mu.Lock()
	u.jetzt, u.jetztBis = v, u.now().Add(JetztFrist)
	u.mu.Unlock()
	u.logf(u.art().Name+" %s: soll sofort eingespielt werden", v)
	return true, "Update " + v + " wird geladen und eingespielt; " + u.art().Danach
}

func (u *Updater) jetztFuer(v string, t time.Time) bool {
	u.mu.Lock()
	defer u.mu.Unlock()
	return u.jetzt == v && t.Before(u.jetztBis)
}

func (u *Updater) now() time.Time {
	if u.Now != nil {
		return u.Now()
	}
	return time.Now()
}

func (u *Updater) logf(format string, args ...any) {
	if u.Log != nil {
		u.Log(format, args...)
	}
}

// Stand returns the state to report, or nil without an update.
func (u *Updater) Stand() *Stand {
	u.mu.Lock()
	defer u.mu.Unlock()
	if u.stand == nil {
		return nil
	}
	s := *u.stand
	if s.Zustand == Aktuell && u.Pruefzeit != nil && u.Pruefzeit() {
		// No state of its own: with the version that runs the server reads it as „wird geprüft“,
		// and an older server still understands it.
		s.Zustand, s.Meldung = Einspielen, PruefzeitText
	}
	return &s
}

func (u *Updater) set(s *Stand) {
	u.mu.Lock()
	changed := (u.stand == nil) != (s == nil) || (s != nil && *u.stand != *s)
	u.stand = s
	u.mu.Unlock()
	if changed && s != nil {
		msg := ""
		if s.Meldung != "" {
			msg = ": " + s.Meldung
		}
		u.logf(u.art().Name+" %s: %s%s", s.Version, s.Zustand, msg)
	}
}

func (u *Updater) readState() state {
	var st state
	_, _ = store.ReadJSON(u.StatePath, &st)
	return st
}

func (u *Updater) writeState(st state) {
	raw, _ := json.Marshal(st)
	if err := store.WriteAtomic(u.StatePath, raw); err != nil {
		u.logf("Update-Stand nicht gespeichert: %v", err)
	}
}

// Grund is what a new version notes before it goes back because it is not healthy.
type Grund struct {
	Version string `json:"version"`
	Grund   string `json:"grund"`
}

// ruecksetzText says why version v does not run; the reason helps only if it is about v.
func (u *Updater) ruecksetzText(v string) string {
	var g Grund
	if u.GrundPath != "" {
		_, _ = store.ReadJSON(u.GrundPath, &g)
	}
	if g.Version == v && g.Grund != "" && len(g.Grund) <= 150 {
		return fmt.Sprintf("Version %s ist nicht gesund (%s), zurück auf %s", v, g.Grund, u.Running)
	}
	return fmt.Sprintf("Version %s ist nicht gestartet oder nicht gesund, zurück auf %s", v, u.Running)
}

// Init runs once at start: after an update it tells whether the new version runs or the boot
// menu went back to the previous one (health check failed three times).
func (u *Updater) Init() {
	st := u.readState()
	if st.Zustand != Einspielen && st.Zustand != gestartet {
		return
	}
	u.cleanup()
	switch {
	case st.Version == u.Running:
		u.writeState(state{Version: st.Version, Zustand: gestartet})
		u.set(&Stand{Version: st.Version, Zustand: Aktuell})
	case CompareVersions(u.Running, st.Version) < 0:
		meldung := u.ruecksetzText(st.Version)
		u.writeState(state{Version: st.Version, Zustand: Zurueckgesetzt, Meldung: meldung})
		u.set(&Stand{Version: st.Version, Zustand: Zurueckgesetzt, Meldung: meldung})
	default:
		// Newer system from somewhere else (installation stick): nothing to report.
		u.writeState(state{})
	}
}

// cleanup removes the package from Dir (also files the root service left, see README).
func (u *Updater) cleanup() {
	_ = os.Remove(filepath.Join(u.Dir, u.art().Envelope))
	for _, name := range u.art().Files {
		_ = os.Remove(filepath.Join(u.Dir, name))
		_ = os.Remove(filepath.Join(u.Dir, name+".part"))
	}
}

var reportVersionRe = regexp.MustCompile(`"version"\s*:\s*"([A-Za-z0-9._][A-Za-z0-9._-]{0,12})"`)

// reportedVersion reads the version from an unchecked envelope, only to name it in a report.
func reportedVersion(env *manifest.Envelope) string {
	var in struct {
		Version string `json:"version"`
	}
	if json.Unmarshal([]byte(env.Inhalt), &in) == nil && ValidVersion(in.Version) {
		return in.Version
	}
	if m := reportVersionRe.FindStringSubmatch(env.Inhalt); m != nil {
		return m[1]
	}
	return "unbekannt"
}

func diskFree(dir string) (int64, error) {
	var st syscall.Statfs_t
	if err := syscall.Statfs(dir, &st); err != nil {
		return 0, err
	}
	return int64(st.Bavail) * st.Bsize, nil //nolint:gosec // sizes fit
}

// present says whether the checked package for this envelope is already in Dir.
func (u *Updater) present(env *manifest.Envelope, in *Paket) bool {
	var stored manifest.Envelope
	if ok, err := store.ReadJSON(filepath.Join(u.Dir, u.art().Envelope), &stored); err != nil || !ok || stored.Inhalt != env.Inhalt {
		return false
	}
	for _, d := range in.Dateien {
		if info, err := os.Stat(filepath.Join(u.Dir, d.Datei)); err != nil || info.Size() != d.Groesse {
			return false
		}
	}
	return true
}

// Check brings the update the manifest names one step further; called after every sync
// and periodically. env is nil when no update is released for this screen.
func (u *Updater) Check(ctx context.Context, env *manifest.Envelope) {
	u.run.Lock()
	defer u.run.Unlock()
	if env == nil {
		// nothing released (any more): a package of a withdrawn release goes (0.122.0)
		if st := u.readState(); st.Zustand != Einspielen {
			u.cleanup()
		}
		if s := u.Stand(); s != nil && s.Version == u.Running && (s.Zustand == Aktuell || s.Zustand == Einspielen) {
			// withdrawn during the health check: the end of the check still has to be reported
			return
		}
		u.set(nil)
		return
	}
	if u.Roots == nil {
		u.set(&Stand{Version: reportedVersion(env), Zustand: Fehler, Meldung: "Image ohne Wurzel-Zertifikat für Updates (update-wurzel.pem)"})
		return
	}
	in, err := u.art().Parse(env, u.Roots, u.now())
	if err != nil {
		u.set(&Stand{Version: reportedVersion(env), Zustand: Fehler, Meldung: err.Error()})
		return
	}
	v := in.Version
	switch c := CompareVersions(v, u.Running); {
	case v == u.Running:
		u.set(&Stand{Version: v, Zustand: Aktuell})
		u.cleanup()
		return
	case !ValidVersion(u.Running) || !strings.ContainsAny(u.Running, "0123456789"):
		u.set(&Stand{Version: v, Zustand: Fehler, Meldung: "Entwicklungsstand " + u.Running + " wird nicht aktualisiert"})
		return
	case c < 0:
		u.set(&Stand{Version: v, Zustand: Wartet, Meldung: "läuft bereits die neuere Version " + u.Running})
		return
	}
	if st := u.readState(); st.Version == v && (st.Zustand == Fehler || st.Zustand == Zurueckgesetzt) {
		u.set(&Stand{Version: v, Zustand: st.Zustand, Meldung: st.Meldung})
		return
	}
	now := u.now()
	open := u.Window == nil || u.Window(now) || u.jetztFuer(v, now)

	if !u.present(env, in) {
		if !open {
			u.set(&Stand{Version: v, Zustand: Wartet, Meldung: "lädt im Nacht-Fenster"})
			return
		}
		u.set(&Stand{Version: v, Zustand: Laedt, Gesamt: in.Groesse()})
		stop := u.fortschritt(v, in)
		lctx, abbrechen := context.WithCancel(ctx)
		u.mu.Lock()
		u.laedt, u.stopLaden = v, abbrechen
		u.mu.Unlock()
		err := u.fetch(lctx, env, in)
		zurueckgezogen := ctx.Err() == nil && lctx.Err() != nil
		u.mu.Lock()
		u.laedt, u.stopLaden = "", nil
		u.mu.Unlock()
		abbrechen()
		stop()
		if err != nil {
			if zurueckgezogen {
				// withdrawn while loading: nothing of it stays
				u.cleanup()
				u.set(nil)
				return
			}
			if ctx.Err() == nil {
				u.set(&Stand{Version: v, Zustand: Fehler, Meldung: err.Error()})
			}
			return
		}
	}
	if err := u.art().Load(u.Dir, u.Roots, now); err != nil {
		u.cleanup()
		u.set(&Stand{Version: v, Zustand: Fehler, Meldung: err.Error()})
		return
	}
	if !open {
		u.set(&Stand{Version: v, Zustand: Bereit, Meldung: "spielt im Wartungsfenster ein"})
		return
	}
	u.writeState(state{Version: v, Zustand: Einspielen})
	u.set(&Stand{Version: v, Zustand: Einspielen})
	if err := u.Start(ctx); err != nil {
		select {
		case <-ctx.Done():
			return
		case <-time.After(startFrist):
		}
		meldung := "Einspielen fehlgeschlagen (journalctl -u " + u.art().Unit + ")"
		u.writeState(state{Version: v, Zustand: Fehler, Meldung: meldung})
		u.set(&Stand{Version: v, Zustand: Fehler, Meldung: meldung})
		u.cleanup()
	}
}

// fortschritt measures the bytes on disk (finished files and the .part files) while the
// download runs and puts them into the state; the returned function stops it.
func (u *Updater) fortschritt(v string, in *Paket) func() {
	gesamt := in.Groesse()
	messen := func() int64 {
		var n int64
		for _, d := range in.Dateien {
			pfad := filepath.Join(u.Dir, d.Datei)
			if info, err := os.Stat(pfad); err == nil {
				n += info.Size()
			} else if info, err := os.Stat(pfad + ".part"); err == nil {
				n += info.Size()
			}
		}
		return min(n, gesamt)
	}
	fertig := make(chan struct{})
	done := make(chan struct{})
	go func() {
		defer close(done)
		t := time.NewTicker(fortschrittTakt)
		defer t.Stop()
		for {
			select {
			case <-fertig:
				return
			case <-t.C:
				u.setQuiet(&Stand{Version: v, Zustand: Laedt, Bytes: messen(), Gesamt: gesamt})
			}
		}
	}()
	return func() {
		close(fertig)
		<-done
	}
}

// setQuiet changes the state without a log line (progress).
func (u *Updater) setQuiet(s *Stand) {
	u.mu.Lock()
	u.stand = s
	u.mu.Unlock()
}

func (u *Updater) fetch(ctx context.Context, env *manifest.Envelope, in *Paket) error {
	if err := os.MkdirAll(u.Dir, 0o700); err != nil {
		return err
	}
	// The previous package (other version) goes first.
	_ = os.Remove(filepath.Join(u.Dir, u.art().Envelope))
	free := u.FreeBytes
	if free == nil {
		free = diskFree
	}
	need := in.Groesse() + spaceReserve
	if avail, err := free(u.Dir); err == nil && avail < need {
		return errors.New("zu wenig Speicherplatz für das Update")
	}
	for _, d := range in.Dateien {
		f := manifest.File{SHA256: d.SHA256, Groesse: d.Groesse}
		if err := syncer.Download(ctx, u.HTTP, u.BaseURL, f, filepath.Join(u.Dir, d.Datei)); err != nil {
			return fmt.Errorf("%s: %w", d.Datei, err)
		}
	}
	raw, err := json.Marshal(env)
	if err != nil {
		return err
	}
	return store.WriteAtomic(filepath.Join(u.Dir, u.art().Envelope), raw)
}

// CompareVersions orders versions like 0.9.0 < 0.10.0 < 0.10.1; a suffix (0.11.0-rc1)
// sorts before the version without it. Same rule as the server (update/verteilen.ts).
func CompareVersions(a, b string) int {
	split := func(v string) ([]string, string, bool) {
		core, suffix, has := strings.Cut(v, "-")
		return strings.Split(core, "."), suffix, has
	}
	pa, sa, ha := split(a)
	pb, sb, hb := split(b)
	for i := 0; i < max(len(pa), len(pb)); i++ {
		x, y := "0", "0"
		if i < len(pa) {
			x = pa[i]
		}
		if i < len(pb) {
			y = pb[i]
		}
		nx, ex := strconv.Atoi(x)
		ny, ey := strconv.Atoi(y)
		var d int
		if ex == nil && ey == nil {
			d = nx - ny
		} else {
			d = strings.Compare(x, y)
		}
		if d != 0 {
			if d < 0 {
				return -1
			}
			return 1
		}
	}
	switch {
	case ha == hb && sa == sb:
		return 0
	case !ha:
		return 1
	case !hb:
		return -1
	}
	return strings.Compare(sa, sb)
}
