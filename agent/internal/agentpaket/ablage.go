package agentpaket

import (
	"archive/tar"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"crypto/x509"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"github.com/extrempro/infobildschirme/agent/internal/control"
	"github.com/extrempro/infobildschirme/agent/internal/manifest"
	"github.com/extrempro/infobildschirme/agent/internal/store"
	"github.com/extrempro/infobildschirme/agent/internal/update"
)

const (
	// Dir (root only) keeps the accepted packages, Lauf the unpacked version of this start.
	Dir  = "/var/lib/infobildschirme-agentpaket"
	Lauf = "/run/infobildschirme-agentpaket"
	// Programm and Oberflaeche are the two parts of the archive.
	Programm    = "infobildschirme-agent"
	Oberflaeche = "player"

	aktivFile = "aktiv"
	standFile = "stand.json"

	// Versuche is the number of starts a new version has to become healthy.
	Versuche = 3
	// Frist is how long one start may take to become healthy (like infobildschirme-gesund).
	Frist = 10 * time.Minute

	maxEntpackt = 512 << 20
	maxDateien  = 5000
)

// ErrZurueck: the new version did not become healthy, the previous one runs again.
var ErrZurueck = errors.New("neue Version nicht gesund, zurück auf die vorige")

// stand is the state on the data partition; only root writes it.
type stand struct {
	// Version is the package to run; empty = agent of the image.
	Version string `json:"version,omitempty"`
	// Bestaetigt: it was healthy once. Until then every start counts.
	Bestaetigt bool `json:"bestaetigt,omitempty"`
	Starts     int  `json:"starts,omitempty"`
	// Vorige is the last confirmed package before it.
	Vorige string `json:"vorige,omitempty"`
}

// Ablage is the root part.
type Ablage struct {
	Dir, Lauf string
	// Image is the version of the agent in the image, Basis its interface number.
	Image string
	Basis int
	Roots *x509.CertPool
	Log   func(format string, args ...any)
}

func (a *Ablage) logf(format string, args ...any) {
	if a.Log != nil {
		a.Log(format, args...)
	}
}

func (a *Ablage) ordner(version string) string { return filepath.Join(a.Dir, "versionen", version) }

// sperren keeps the service that installs and the start of the agent apart.
func (a *Ablage) sperren() (func(), error) {
	if err := os.MkdirAll(a.Dir, 0o755); err != nil {
		return nil, err
	}
	f, err := os.OpenFile(filepath.Join(a.Dir, "sperre"), os.O_RDWR|os.O_CREATE, 0o600)
	if err != nil {
		return nil, err
	}
	if err := syscall.Flock(int(f.Fd()), syscall.LOCK_EX); err != nil {
		f.Close()
		return nil, err
	}
	return func() { f.Close() }, nil
}

func (a *Ablage) lesen() stand {
	var s stand
	if _, err := store.ReadJSON(filepath.Join(a.Dir, standFile), &s); err != nil {
		a.logf("Agent-Paket: Stand nicht lesbar, es läuft der Agent des Images: %v", err)
		return stand{}
	}
	// The names become paths.
	if s.Version != "" && !gueltig(s.Version) || s.Vorige != "" && !gueltig(s.Vorige) {
		return stand{}
	}
	return s
}

func gueltig(v string) bool { return update.ValidVersion(v) && strings.Trim(v, ".") != "" }

func (a *Ablage) schreiben(s stand) error {
	raw, err := json.Marshal(s)
	if err != nil {
		return err
	}
	return store.WriteAtomic(filepath.Join(a.Dir, standFile), raw)
}

// pruefen checks a stored package; `now` nil: independent of the clock (every start).
func (a *Ablage) pruefen(dir string, now *time.Time) (*manifest.Envelope, *Inhalt, error) {
	if a.Roots == nil {
		return nil, nil, errors.New("Image ohne Wurzel-Zertifikat für Updates")
	}
	env, err := update.ReadEnvelope(dir, EnvelopeFile)
	if err != nil {
		return nil, nil, err
	}
	var t time.Time
	if now != nil {
		t = *now
	} else if t, err = env.Ausgestellt(); err != nil {
		return nil, nil, err
	}
	in, err := Parse(env, a.Roots, t)
	if err != nil {
		return nil, nil, err
	}
	return env, in, basisFehlt(in, a.Basis)
}

// Uebernehmen copies the package the agent downloaded to `quelle` into the store of root,
// checks the copy and makes it the version of the next start. It returns the version.
func (a *Ablage) Uebernehmen(quelle string, now time.Time) (string, error) {
	env, in, err := a.pruefen(quelle, &now)
	if err != nil {
		return "", err
	}
	v := in.Version
	if update.CompareVersions(v, a.Image) <= 0 {
		return "", fmt.Errorf("Agent-Update %s: das Image bringt schon Version %s mit", v, a.Image)
	}
	frei, err := a.sperren()
	if err != nil {
		return "", err
	}
	defer frei()
	s := a.lesen()
	if s.Version != "" && update.CompareVersions(s.Version, a.Image) > 0 {
		if !s.Bestaetigt {
			return "", fmt.Errorf("Agent-Update %s: Version %s ist noch nicht bestätigt", v, s.Version)
		}
		if update.CompareVersions(v, s.Version) <= 0 {
			return "", fmt.Errorf("Agent-Update %s: Version %s läuft bereits", v, s.Version)
		}
	}
	ziel := a.ordner(v)
	if err := os.RemoveAll(ziel); err != nil {
		return "", err
	}
	if err := os.MkdirAll(ziel, 0o700); err != nil {
		return "", err
	}
	fertig := false
	defer func() {
		if !fertig {
			_ = os.RemoveAll(ziel)
		}
	}()
	// The agent may change its folder at any time: check the bytes that are copied.
	if err := kopieren(filepath.Join(quelle, PaketFile), filepath.Join(ziel, PaketFile), in.Paket); err != nil {
		return "", fmt.Errorf("Agent-Update %s: %w", v, err)
	}
	raw, err := json.Marshal(env)
	if err != nil {
		return "", err
	}
	if err := store.WriteAtomic(filepath.Join(ziel, EnvelopeFile), raw); err != nil {
		return "", err
	}
	// Unpack once now: a broken archive is refused before anything changes.
	probe, err := os.MkdirTemp(a.Dir, "probe-")
	if err != nil {
		return "", err
	}
	defer os.RemoveAll(probe)
	if err := entpacken(filepath.Join(ziel, PaketFile), in.Paket, probe); err != nil {
		return "", fmt.Errorf("Agent-Update %s: %w", v, err)
	}
	neu := stand{Version: v}
	if s.Bestaetigt && s.Version != v {
		neu.Vorige = s.Version
	}
	if err := a.schreiben(neu); err != nil {
		return "", err
	}
	fertig = true
	a.aufraeumen(neu)
	a.logf("Agent-Update %s übernommen, startet mit %d Versuchen", v, Versuche)
	return v, nil
}

// aufraeumen removes all stored versions the state does not name.
func (a *Ablage) aufraeumen(s stand) {
	eintraege, err := os.ReadDir(filepath.Join(a.Dir, "versionen"))
	if err != nil {
		return
	}
	for _, e := range eintraege {
		if e.Name() != s.Version && e.Name() != s.Vorige {
			_ = os.RemoveAll(filepath.Join(a.Dir, "versionen", e.Name()))
		}
	}
}

func kopieren(von, nach string, d update.Datei) error {
	src, err := update.OpenFile(von)
	if err != nil {
		return err
	}
	defer src.Close()
	dst, err := os.OpenFile(nach, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		return err
	}
	h := sha256.New()
	n, err := io.Copy(io.MultiWriter(dst, h), io.LimitReader(src, d.Groesse+1))
	if err == nil {
		err = dst.Sync()
	}
	if cerr := dst.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		return err
	}
	if n != d.Groesse || hex.EncodeToString(h.Sum(nil)) != d.SHA256 {
		return errors.New("Paket passt nicht zur Signatur")
	}
	return nil
}

// entpacken checks the archive and unpacks it into the empty folder `ziel`: the program and
// the files of the UI, nothing else.
func entpacken(archiv string, d update.Datei, ziel string) error {
	if err := update.CheckFile(filepath.Dir(archiv), d); err != nil {
		return err
	}
	f, err := os.Open(archiv)
	if err != nil {
		return err
	}
	defer f.Close()
	gz, err := gzip.NewReader(f)
	if err != nil {
		return fmt.Errorf("Archiv nicht lesbar: %w", err)
	}
	tr := tar.NewReader(gz)
	rest := int64(maxEntpackt)
	for n := 0; ; n++ {
		h, err := tr.Next()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return fmt.Errorf("Archiv nicht lesbar: %w", err)
		}
		if h.Typeflag == tar.TypeDir {
			continue // folders come with their files
		}
		name := filepath.Clean(h.Name)
		if h.Typeflag != tar.TypeReg || !filepath.IsLocal(name) || n >= maxDateien ||
			name != Programm && !strings.HasPrefix(name, Oberflaeche+"/") {
			return fmt.Errorf("Archiv: unerwarteter Eintrag %q", h.Name)
		}
		if h.Size > rest {
			return errors.New("Archiv ist entpackt zu groß")
		}
		rest -= h.Size
		pfad := filepath.Join(ziel, name)
		if err := os.MkdirAll(filepath.Dir(pfad), 0o755); err != nil {
			return err
		}
		mode := os.FileMode(0o644)
		if name == Programm {
			mode = 0o755
		}
		out, err := os.OpenFile(pfad, os.O_WRONLY|os.O_CREATE|os.O_EXCL, mode)
		if err != nil {
			return err
		}
		_, err = io.CopyN(out, tr, h.Size)
		if cerr := out.Close(); err == nil {
			err = cerr
		}
		if err != nil {
			return err
		}
	}
	for _, name := range []string{Programm, filepath.Join(Oberflaeche, "index.html")} {
		if info, err := os.Stat(filepath.Join(ziel, name)); err != nil || !info.Mode().IsRegular() {
			return fmt.Errorf("Archiv: %s fehlt", name)
		}
	}
	return nil
}

// Waehlen decides before every start of the agent which version runs, unpacks it to Lauf and
// returns it; empty = agent of the image. Every problem ends there, never without an agent.
func (a *Ablage) Waehlen() (string, error) {
	// First of all: if anything below fails, the image runs.
	if err := os.Remove(filepath.Join(a.Lauf, aktivFile)); err != nil && !errors.Is(err, os.ErrNotExist) {
		return "", err
	}
	if _, err := os.Stat(filepath.Join(a.Dir, standFile)); errors.Is(err, os.ErrNotExist) {
		return "", nil
	}
	frei, err := a.sperren()
	if err != nil {
		return "", err
	}
	defer frei()
	s := a.lesen()
	if s.Version != "" && !s.Bestaetigt && update.CompareVersions(s.Version, a.Image) > 0 {
		if s.Starts >= Versuche {
			a.logf("Agent-Update %s: nach %d Starts nicht gesund, zurück auf die vorige Version", s.Version, s.Starts)
			s = zurueck(s)
		} else {
			s.Starts++
		}
		// Without a saved counter an unhealthy version could start for ever.
		if err := a.schreiben(s); err != nil {
			return "", fmt.Errorf("Startversuch nicht gespeichert: %w", err)
		}
	}
	for _, v := range []string{s.Version, s.Vorige} {
		// An image with the same or a newer agent wins.
		if v == "" || update.CompareVersions(v, a.Image) <= 0 {
			continue
		}
		if err := a.bereitstellen(v); err != nil {
			a.logf("Agent-Paket %s nicht verwendbar: %v", v, err)
			continue
		}
		return v, nil
	}
	return "", nil
}

func zurueck(s stand) stand {
	return stand{Version: s.Vorige, Bestaetigt: s.Vorige != ""}
}

func (a *Ablage) bereitstellen(v string) error {
	dir := a.ordner(v)
	_, in, err := a.pruefen(dir, nil)
	if err != nil {
		return err
	}
	if in.Version != v {
		return errors.New("Version passt nicht zum Ordner")
	}
	if err := os.MkdirAll(a.Lauf, 0o755); err != nil {
		return err
	}
	// Only one version at a time in memory.
	alt, err := os.ReadDir(a.Lauf)
	if err != nil {
		return err
	}
	for _, e := range alt {
		if err := os.RemoveAll(filepath.Join(a.Lauf, e.Name())); err != nil {
			return err
		}
	}
	ziel := filepath.Join(a.Lauf, v)
	if err := os.Mkdir(ziel, 0o755); err != nil {
		return err
	}
	if err := entpacken(filepath.Join(dir, PaketFile), in.Paket, ziel); err != nil {
		_ = os.RemoveAll(ziel)
		return err
	}
	return os.WriteFile(filepath.Join(a.Lauf, aktivFile), []byte(v+"\n"), 0o644)
}

// Offen returns the version that still has to prove itself; empty = none.
func (a *Ablage) Offen() string {
	s := a.lesen()
	if s.Version == "" || s.Bestaetigt || update.CompareVersions(s.Version, a.Image) <= 0 {
		return ""
	}
	return s.Version
}

// Beaufsichtigen waits until version v reports healthy in the file `gesund` and confirms it.
// When v reports unhealthy (file next to it) or after `frist` it goes back; ErrZurueck asks the caller to restart the agent.
func (a *Ablage) Beaufsichtigen(ctx context.Context, v, gesund string, frist, takt time.Duration) error {
	ende := time.NewTimer(frist)
	defer ende.Stop()
	t := time.NewTicker(takt)
	defer t.Stop()
	for {
		if a.Offen() != v {
			return fmt.Errorf("Agent-Update %s: %w", v, ErrZurueck)
		}
		if meldet(filepath.Join(filepath.Dir(gesund), control.UngesundFile), control.UngesundText("infobildschirme-agent/"+v)) {
			if err := a.abschliessen(v, zurueck); err != nil {
				return err
			}
			return fmt.Errorf("Agent-Update %s meldet sich nicht gesund: %w", v, ErrZurueck)
		}
		if meldet(gesund, control.GesundText("infobildschirme-agent/"+v)) {
			return a.abschliessen(v, func(s stand) stand {
				s.Bestaetigt, s.Starts = true, 0
				return s
			})
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-ende.C:
			if err := a.abschliessen(v, zurueck); err != nil {
				return err
			}
			return fmt.Errorf("Agent-Update %s nach %s: %w", v, frist, ErrZurueck)
		case <-t.C:
		}
	}
}

func (a *Ablage) abschliessen(v string, aendern func(stand) stand) error {
	frei, err := a.sperren()
	if err != nil {
		return err
	}
	defer frei()
	s := a.lesen()
	if s.Version != v || s.Bestaetigt {
		return fmt.Errorf("Agent-Update %s: %w", v, ErrZurueck)
	}
	return a.schreiben(aendern(s))
}

// meldet compares a health file of the agent (control.MarkHealthy); it belongs to the agent, so
// no symlinks and only a few bytes.
func meldet(pfad, text string) bool {
	f, err := update.OpenFile(pfad)
	if err != nil {
		return false
	}
	defer f.Close()
	raw, err := io.ReadAll(io.LimitReader(f, 100))
	return err == nil && string(raw) == text
}

// Aktiv returns version, program and UI folder that Waehlen prepared for this start.
func Aktiv(lauf string) (version, programm, web string, ok bool) {
	raw, err := os.ReadFile(filepath.Join(lauf, aktivFile))
	if err != nil {
		return "", "", "", false
	}
	v := strings.TrimSpace(string(raw))
	if !gueltig(v) {
		return "", "", "", false
	}
	dir := filepath.Join(lauf, v)
	return v, filepath.Join(dir, Programm), filepath.Join(dir, Oberflaeche), true
}
