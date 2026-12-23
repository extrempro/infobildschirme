// Package local is the HTTP server on localhost for the Chromium kiosk (spec 3.3): it
// serves the player UI, the active manifest and the media files, tells the UI the
// pairing code and requests from the server, and receives the UI's life sign.
package local

import (
	"bytes"
	"context"
	"encoding/json"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/extrempro/infobildschirme/agent/internal/control"
	"github.com/extrempro/infobildschirme/agent/internal/syncer"
)

// Server builds the handler.
type Server struct {
	Control *control.Control
	Sync    *syncer.Syncer
	// WebDir contains the built player UI (index.html, assets/).
	WebDir string
	// LogoPath is an optional logo (SVG) for the fallback screen.
	LogoPath string
	// Version of the agent, shown in the status.
	Version string
	// Diagnose returns the content of the info panel (package diagnose); nil = none.
	Diagnose func() any
	// Probe runs the active tests of the info panel before Diagnose answers; optional.
	Probe func(ctx context.Context)
	// Live returns the last live figures (package live); nil or empty = none.
	Live func() []byte
}

var mediaRe = regexp.MustCompile(`^/medien/([0-9a-f]{64})$`)

// The UI loads everything from the agent itself; nothing else is allowed.
const csp = "default-src 'self'; img-src 'self' data:; media-src 'self'; style-src 'self'; script-src 'self'; " +
	"connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'"

// Handler returns the HTTP handler. Bind it to a loopback address only.
func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/status", s.status)
	mux.HandleFunc("GET /api/manifest", s.manifest)
	mux.HandleFunc("GET /api/diagnose", s.diagnose)
	mux.HandleFunc("GET /api/live", s.live)
	mux.HandleFunc("POST /api/diagnose/pruefen", s.probe)
	mux.HandleFunc("POST /api/lebenszeichen", s.lifeSign)
	mux.HandleFunc("GET /logo", s.logo)
	mux.HandleFunc("GET /medien/", s.media)
	mux.Handle("GET /", s.static())
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Only the kiosk on this machine: loopback peer and a local Host header (the
		// latter keeps other websites from reaching the agent through DNS tricks).
		if !loopback(r.RemoteAddr) || !localHost(r.Host) {
			http.Error(w, "Nur lokal", http.StatusForbidden)
			return
		}
		h := w.Header()
		h.Set("Content-Security-Policy", csp)
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Cross-Origin-Resource-Policy", "same-origin")
		mux.ServeHTTP(w, r)
	})
}

func loopback(remote string) bool {
	host, _, err := net.SplitHostPort(remote)
	if err != nil {
		return false
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}

func localHost(hostport string) bool {
	host := hostport
	if h, _, err := net.SplitHostPort(hostport); err == nil {
		host = h
	}
	return host == "localhost" || host == "127.0.0.1" || host == "::1" || host == "[::1]"
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_ = json.NewEncoder(w).Encode(v)
}

func (s *Server) status(w http.ResponseWriter, _ *http.Request) {
	st := s.Control.Status()
	writeJSON(w, struct {
		control.Status
		ManifestVersion string `json:"manifest_version,omitempty"`
		Logo            bool   `json:"logo"`
		Agent           string `json:"agent"`
	}{st, s.Sync.ActiveVersion(), s.hasLogo(), s.Version})
}

// diagnose answers the info panel (Strg+Alt+I). Like everything here only for the
// kiosk on this machine; the content holds no secrets.
func (s *Server) diagnose(w http.ResponseWriter, r *http.Request) {
	if s.Diagnose == nil {
		http.NotFound(w, r)
		return
	}
	writeJSON(w, s.Diagnose())
}

// probe runs the active tests (DNS, VPN server, admin server) and answers like diagnose.
// It reaches out only to the addresses from the configuration.
func (s *Server) probe(w http.ResponseWriter, r *http.Request) {
	if s.Diagnose == nil || s.Probe == nil {
		http.NotFound(w, r)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	s.Probe(ctx)
	writeJSON(w, s.Diagnose())
}

// live returns the last live figures of the data sources (spec 8.3); 404 when there are none.
func (s *Server) live(w http.ResponseWriter, r *http.Request) {
	var raw []byte
	if s.Live != nil {
		raw = s.Live()
	}
	if len(raw) == 0 {
		http.Error(w, "Keine Live-Daten", http.StatusNotFound)
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	// ServeContent like the manifest: the type is fixed above, nothing is sniffed
	http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(raw))
}

// manifest returns the content of the active manifest (already verified by the agent).
func (s *Server) manifest(w http.ResponseWriter, r *http.Request) {
	env, _ := s.Sync.Active()
	if env == nil {
		http.Error(w, "Kein Manifest", http.StatusNotFound)
		return
	}
	w.Header().Set("ETag", `"`+env.Version+`"`)
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	// ServeContent answers If-None-Match with 304.
	http.ServeContent(w, r, "", time.Time{}, strings.NewReader(env.Inhalt))
}

func (s *Server) media(w http.ResponseWriter, r *http.Request) {
	m := mediaRe.FindStringSubmatch(r.URL.Path)
	if m == nil {
		http.NotFound(w, r)
		return
	}
	f, mime, ok := s.Sync.OpenFile(m[1])
	if !ok {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		http.NotFound(w, r)
		return
	}
	// Content never changes for a checksum: cache for good.
	w.Header().Set("Content-Type", mime)
	w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	w.Header().Set("ETag", `"`+m[1]+`"`)
	http.ServeContent(w, r, "", info.ModTime(), f) // handles Range for videos
}

func (s *Server) lifeSign(w http.ResponseWriter, r *http.Request) {
	// Only the UI itself (same origin) may report; other pages in the browser cannot
	// send JSON across origins without a preflight, which is never answered.
	if !strings.HasPrefix(r.Header.Get("Content-Type"), "application/json") {
		http.Error(w, "JSON erwartet", http.StatusUnsupportedMediaType)
		return
	}
	if site := r.Header.Get("Sec-Fetch-Site"); site != "" && site != "same-origin" {
		http.Error(w, "Nur von der Oberfläche", http.StatusForbidden)
		return
	}
	var body control.Lebenszeichen
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2048)).Decode(&body); err != nil {
		http.Error(w, "Ungültig", http.StatusBadRequest)
		return
	}
	// new problems since the last life sign (every 15 s): small, never negative
	if !validWiedergabe(body.Wiedergabe) || body.Fehler < 0 || body.Fehler > 1000 ||
		body.Verworfen < 0 || body.Verworfen > 100000 {
		http.Error(w, "Unbekannter Zustand", http.StatusBadRequest)
		return
	}
	s.Control.LifeSign(body)
	w.WriteHeader(http.StatusNoContent)
}

var playlistIDRe = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

// validWiedergabe checks the report of the UI: known state, playlist as UUID and name
// (from the signed manifest, at most 80 characters, no control characters), slide numbers
// in range. It goes to the server with the heartbeat.
func validWiedergabe(w control.Wiedergabe) bool {
	switch w.Zustand {
	case "playlist", "wegweiser", "rueckfall", "aus", "koppeln", "notfall":
	default:
		return false
	}
	if w.PlaylistID != "" && !playlistIDRe.MatchString(w.PlaylistID) {
		return false
	}
	if utf8.RuneCountInString(w.Playlist) > 80 || !utf8.ValidString(w.Playlist) ||
		strings.IndexFunc(w.Playlist, unicode.IsControl) >= 0 {
		return false
	}
	if w.Folien < 0 || w.Folien > 500 || w.Folie < 0 || w.Folie > w.Folien {
		return false
	}
	return true
}

func (s *Server) hasLogo() bool {
	if s.LogoPath == "" {
		return false
	}
	info, err := os.Stat(s.LogoPath)
	return err == nil && info.Mode().IsRegular() && info.Size() > 0 && info.Size() <= 1<<20
}

func (s *Server) logo(w http.ResponseWriter, r *http.Request) {
	if !s.hasLogo() {
		http.NotFound(w, r)
		return
	}
	// Shown as an image only; scripts inside an SVG do not run there, and the policy
	// below forbids them even when the file is opened directly.
	w.Header().Set("Content-Type", "image/svg+xml")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox")
	w.Header().Set("Cache-Control", "no-cache")
	http.ServeFile(w, r, s.LogoPath)
}

// static serves the built UI; unknown paths get index.html (there is one page only).
func (s *Server) static() http.Handler {
	files := http.FileServer(http.Dir(s.WebDir))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		clean := filepath.Clean("/" + r.URL.Path)
		if strings.HasPrefix(clean, "/assets/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			// Never from the cache: after an agent update (or going back to the image) the
			// files may be older than the cached ones, and „not modified“ would keep the page
			// of the other version.
			w.Header().Set("Cache-Control", "no-store")
		}
		if info, err := os.Stat(filepath.Join(s.WebDir, clean)); err != nil || info.IsDir() && clean != "/" {
			if strings.HasPrefix(clean, "/api/") || strings.HasPrefix(clean, "/assets/") {
				http.NotFound(w, r)
				return
			}
			r.URL.Path = "/"
		}
		files.ServeHTTP(w, r)
	})
}
