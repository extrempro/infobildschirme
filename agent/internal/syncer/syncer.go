// Package syncer keeps the local copy of manifest and media up to date (spec 6.5):
// fetch the signed manifest, verify it, download missing files by SHA-256 (resumable,
// checked), and switch to the new manifest only when everything is complete. Files no
// longer needed are removed after seven days or when space runs short.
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
	"os"
	"path/filepath"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/extrempro/infobildschirme/agent/internal/manifest"
	"github.com/extrempro/infobildschirme/agent/internal/store"
)

// ErrDeferred means large files wait for the night window; the old manifest stays active.
var ErrDeferred = errors.New("große Dateien warten auf das Nacht-Fenster")

const (
	keepUnused   = 7 * 24 * time.Hour
	spaceReserve = 200 << 20
	maxEnvelope  = 8 << 20
)

// Syncer synchronises one player.
type Syncer struct {
	Dir store.Dir
	// HTTP is a client with the device certificate (mTLS) that trusts only the root CA.
	HTTP *http.Client
	// BaseURL of the gateway, e.g. https://gateway.signage.example.com:8443.
	BaseURL string
	Roots   *x509.CertPool
	Now     func() time.Time
	Log     func(format string, args ...any)
	// NightOnly defers videos of at least LargeBytes to the hours [NightFrom, NightTo)
	// local time, unless the player has no manifest yet (spec 6.5). Off until the admin
	// UI offers "sofort".
	NightOnly  bool
	NightFrom  int
	NightTo    int
	LargeBytes int64
	// FreeBytes reports free space of the data directory (replaceable in tests).
	FreeBytes func(dir string) (int64, error)

	run     sync.Mutex
	mu      sync.RWMutex
	active  *manifest.Envelope
	content *manifest.Content
	stand   Stand
}

// Stand of the synchronisation for the diagnosis.
type Stand struct {
	// LetzterAbgleich: last time the gateway answered (new manifest or unchanged).
	LetzterAbgleich *time.Time `json:"letzter_abgleich,omitempty"`
	// OffenDateien/OffenBytes: still to load for the newest manifest (0 when complete).
	OffenDateien int   `json:"offen_dateien"`
	OffenBytes   int64 `json:"offen_bytes"`
	// Pruefsummenfehler since the agent started; LetzterFehler: start of the hash of the
	// last file that failed (12 characters).
	Pruefsummenfehler int    `json:"pruefsummenfehler"`
	LetzterFehler     string `json:"letzter_fehler,omitempty"`
	// Problem: why the newest manifest is not taken over (rejected, file failed, no space);
	// empty when the last sync worked or only waits for the night window (0.119.1).
	Problem string `json:"problem,omitempty"`
}

func (s *Syncer) setProblem(p string) {
	if len(p) > 200 {
		p = p[:200]
	}
	s.mu.Lock()
	s.stand.Problem = p
	s.mu.Unlock()
}

// ErrPruefsumme: a downloaded file had the wrong size or hash and was discarded.
var ErrPruefsumme = errors.New("Prüfsumme oder Größe stimmt nicht, Datei verworfen")

// Stand returns the state of the synchronisation.
func (s *Syncer) Stand() Stand {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.stand
}

func (s *Syncer) setOffen(files []manifest.File) {
	var n int64
	for _, f := range files {
		n += f.Groesse
	}
	s.mu.Lock()
	s.stand.OffenDateien, s.stand.OffenBytes = len(files), n
	s.mu.Unlock()
}

func (s *Syncer) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

func (s *Syncer) logf(format string, args ...any) {
	if s.Log != nil {
		s.Log(format, args...)
	}
}

// Load reads the active manifest from disk at start. It was verified before it was
// stored; it keeps playing even if the signing certificate has expired meanwhile.
func (s *Syncer) Load() error {
	var env manifest.Envelope
	ok, err := store.ReadJSON(s.Dir.ManifestPath(), &env)
	if err != nil || !ok {
		return err
	}
	var c manifest.Content
	if err := json.Unmarshal([]byte(env.Inhalt), &c); err != nil {
		return err
	}
	s.mu.Lock()
	s.active, s.content = &env, &c
	s.mu.Unlock()
	return nil
}

// Active returns the manifest in use, or nil.
func (s *Syncer) Active() (*manifest.Envelope, *manifest.Content) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.active, s.content
}

// ActiveVersion is "" without a manifest.
func (s *Syncer) ActiveVersion() string {
	if env, _ := s.Active(); env != nil {
		return env.Version
	}
	return ""
}

// OpenFile opens a file of the active manifest for reading. The name comes from the
// verified manifest (never from the request), and the file is opened inside the media
// folder only (os.Root), so no path can lead out of it.
func (s *Syncer) OpenFile(sha string) (f *os.File, mime string, ok bool) {
	_, c := s.Active()
	if c == nil {
		return nil, "", false
	}
	for _, d := range c.Dateien {
		if d.SHA256 != sha {
			continue
		}
		root, err := os.OpenRoot(s.Dir.Files())
		if err != nil {
			return nil, "", false
		}
		defer root.Close()
		f, err := root.Open(d.SHA256)
		if err != nil {
			return nil, "", false
		}
		return f, d.MIME, true
	}
	return nil, "", false
}

// Sync brings the player up to date. It returns true when a new manifest became active.
func (s *Syncer) Sync(ctx context.Context) (bool, error) {
	s.run.Lock()
	defer s.run.Unlock()

	env, err := s.fetchManifest(ctx)
	if err == nil {
		t := s.now().UTC().Truncate(time.Second)
		s.mu.Lock()
		s.stand.LetzterAbgleich = &t
		s.mu.Unlock()
	}
	if err != nil || env == nil {
		return false, err
	}
	content, err := manifest.Verify(env, s.Roots, s.now())
	if err != nil {
		s.setProblem("Neuer Stand abgelehnt: " + err.Error())
		return false, err
	}
	if err := os.MkdirAll(s.Dir.Files(), 0o700); err != nil {
		return false, err
	}
	var missing []manifest.File
	for _, f := range content.Dateien {
		if info, err := os.Stat(filepath.Join(s.Dir.Files(), f.SHA256)); err != nil || info.Size() != f.Groesse {
			missing = append(missing, f)
		}
	}
	s.setOffen(missing)
	if s.deferred(missing) {
		// waiting for the night window is no problem
		s.setProblem("")
		return false, ErrDeferred
	}
	for i, f := range missing {
		if err := s.ensureSpace(f, content); err != nil {
			s.setProblem(err.Error())
			return false, err
		}
		if err := s.download(ctx, f); err != nil {
			if ctx.Err() == nil {
				s.setProblem(fmt.Sprintf("Datei %s… nicht geladen: %v", f.SHA256[:12], err))
			}
			if errors.Is(err, ErrPruefsumme) {
				s.mu.Lock()
				s.stand.Pruefsummenfehler++
				s.stand.LetzterFehler = f.SHA256[:12]
				s.mu.Unlock()
			}
			return false, fmt.Errorf("Datei %s…: %w", f.SHA256[:12], err)
		}
		s.setOffen(missing[i+1:])
	}
	// Everything is complete and checked: switch.
	raw, err := json.Marshal(env)
	if err != nil {
		return false, err
	}
	if err := store.WriteAtomic(s.Dir.ManifestPath(), raw); err != nil {
		return false, err
	}
	s.mu.Lock()
	s.active, s.content = env, content
	s.stand.Problem = ""
	s.mu.Unlock()
	s.logf("Manifest %s aktiv (%d Dateien)", env.Version, len(content.Dateien))
	s.cleanupKeeping(content, false)
	return true, nil
}

func (s *Syncer) deferred(missing []manifest.File) bool {
	if !s.NightOnly || s.ActiveVersion() == "" {
		return false
	}
	hour := s.now().Hour()
	if hour >= s.NightFrom && hour < s.NightTo {
		return false
	}
	for _, f := range missing {
		if strings.HasPrefix(f.MIME, "video/") && f.Groesse >= s.LargeBytes {
			return true
		}
	}
	return false
}

func (s *Syncer) fetchManifest(ctx context.Context) (*manifest.Envelope, error) {
	ctx, cancel := context.WithTimeout(ctx, 60*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, s.BaseURL+"/v1/manifest", nil)
	if err != nil {
		return nil, err
	}
	if v := s.ActiveVersion(); v != "" {
		req.Header.Set("If-None-Match", `"`+v+`"`)
	}
	res, err := s.HTTP.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	switch res.StatusCode {
	case http.StatusNotModified, http.StatusNotFound:
		return nil, nil // unchanged, or no manifest for this screen yet
	case http.StatusOK:
	default:
		return nil, fmt.Errorf("Manifest: Gateway antwortet mit %d", res.StatusCode)
	}
	raw, err := io.ReadAll(io.LimitReader(res.Body, maxEnvelope+1))
	if err != nil {
		return nil, err
	}
	if len(raw) > maxEnvelope {
		return nil, errors.New("Manifest zu groß")
	}
	var env manifest.Envelope
	if err := json.Unmarshal(raw, &env); err != nil {
		return nil, fmt.Errorf("Manifest nicht lesbar: %w", err)
	}
	if env.Version == s.ActiveVersion() {
		return nil, nil
	}
	return &env, nil
}

// download fetches one media file into the media folder.
func (s *Syncer) download(ctx context.Context, f manifest.File) error {
	return Download(ctx, s.HTTP, s.BaseURL, f, filepath.Join(s.Dir.Files(), f.SHA256))
}

// Download fetches a file of the current manifest from the gateway into final+".part",
// continuing a partial download, checks size and SHA-256 and only then moves it to final.
// Media files and the files of an image update use it.
func Download(ctx context.Context, client *http.Client, baseURL string, f manifest.File, final string) error {
	part := final + ".part"
	for attempt := 0; ; attempt++ {
		var offset int64
		if info, err := os.Stat(part); err == nil {
			offset = info.Size()
		}
		if offset > f.Groesse {
			_ = os.Remove(part)
			offset = 0
		}
		if offset < f.Groesse {
			restart, err := fetchInto(ctx, client, baseURL, f, part, offset)
			if err != nil {
				return err
			}
			if restart && attempt == 0 {
				_ = os.Remove(part)
				continue
			}
		}
		break
	}
	sum, size, err := hashFile(part)
	if err != nil {
		return err
	}
	if size != f.Groesse || sum != f.SHA256 {
		_ = os.Remove(part)
		return ErrPruefsumme
	}
	return os.Rename(part, final)
}

func fetchInto(ctx context.Context, client *http.Client, baseURL string, f manifest.File, part string, offset int64) (restart bool, err error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, baseURL+"/v1/dateien/"+f.SHA256, nil)
	if err != nil {
		return false, err
	}
	if offset > 0 {
		req.Header.Set("Range", fmt.Sprintf("bytes=%d-", offset))
	}
	res, err := client.Do(req)
	if err != nil {
		return false, err
	}
	defer res.Body.Close()
	flags := os.O_WRONLY | os.O_CREATE
	switch {
	case res.StatusCode == http.StatusPartialContent && offset > 0:
		flags |= os.O_APPEND
	case res.StatusCode == http.StatusOK:
		flags |= os.O_TRUNC
		offset = 0
	case res.StatusCode == http.StatusRequestedRangeNotSatisfiable:
		return true, nil
	default:
		return false, fmt.Errorf("Gateway antwortet mit %d", res.StatusCode)
	}
	out, err := os.OpenFile(part, flags, 0o600)
	if err != nil {
		return false, err
	}
	// One byte more than expected reveals a file that is too long.
	n, copyErr := io.Copy(out, io.LimitReader(res.Body, f.Groesse-offset+1))
	syncErr := out.Sync()
	closeErr := out.Close()
	if copyErr != nil {
		return false, copyErr // the part stays and is continued next time
	}
	if n > f.Groesse-offset {
		_ = os.Remove(part)
		return false, errors.New("Datei länger als im Manifest")
	}
	return false, errors.Join(syncErr, closeErr)
}

func hashFile(path string) (sum string, size int64, err error) {
	f, err := os.Open(path)
	if err != nil {
		return "", 0, err
	}
	defer f.Close()
	h := sha256.New()
	size, err = io.Copy(h, f)
	return hex.EncodeToString(h.Sum(nil)), size, err
}

func diskFree(dir string) (int64, error) {
	var st syscall.Statfs_t
	if err := syscall.Statfs(dir, &st); err != nil {
		return 0, err
	}
	return int64(st.Bavail) * st.Bsize, nil //nolint:gosec // sizes fit
}

// ensureSpace frees unused files early when the next download would not fit.
func (s *Syncer) ensureSpace(f manifest.File, next *manifest.Content) error {
	free := s.FreeBytes
	if free == nil {
		free = diskFree
	}
	avail, err := free(s.Dir.Files())
	if err != nil {
		return nil // unknown: try the download
	}
	if avail >= f.Groesse+spaceReserve {
		return nil
	}
	s.cleanupKeeping(next, true)
	if avail, err = free(s.Dir.Files()); err == nil && avail < f.Groesse+spaceReserve {
		return errors.New("zu wenig Speicherplatz für neue Dateien")
	}
	return nil
}

// cleanupKeeping removes files that neither the active manifest nor `keep` needs:
// after seven days, or at once when space is short.
func (s *Syncer) cleanupKeeping(keep *manifest.Content, atOnce bool) {
	needed := map[string]bool{}
	_, active := s.Active()
	for _, c := range []*manifest.Content{keep, active} {
		if c == nil {
			continue
		}
		for _, f := range c.Dateien {
			needed[f.SHA256] = true
		}
	}
	unused := map[string]time.Time{}
	_, _ = store.ReadJSON(s.Dir.UnusedPath(), &unused)
	entries, err := os.ReadDir(s.Dir.Files())
	if err != nil {
		return
	}
	now := s.now()
	seen := map[string]bool{}
	for _, e := range entries {
		name := e.Name()
		sha := strings.TrimSuffix(name, ".part")
		seen[name] = true
		if needed[sha] {
			delete(unused, name)
			continue
		}
		since, known := unused[name]
		if !known {
			unused[name] = now
			since = now
		}
		if atOnce || now.Sub(since) >= keepUnused {
			if err := os.Remove(filepath.Join(s.Dir.Files(), name)); err == nil {
				delete(unused, name)
				s.logf("Datei %s… entfernt (nicht mehr benötigt)", sha[:min(12, len(sha))])
			}
		}
	}
	for name := range unused {
		if !seen[name] {
			delete(unused, name)
		}
	}
	_ = store.WriteJSON(s.Dir.UnusedPath(), unused)
}

// Cleanup removes files unused for seven days (called once a day).
func (s *Syncer) Cleanup() {
	s.run.Lock()
	defer s.run.Unlock()
	_, c := s.Active()
	s.cleanupKeeping(c, false)
}
