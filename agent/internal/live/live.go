// Package live fetches the live figures of the data sources the manifest names (spec 8.3,
// 0.113.0) from the gateway every minute and keeps the last good answer, also on disk: after
// a restart without network the screen still shows the last figures and their time.
package live

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"sync"
	"time"

	"github.com/extrempro/infobildschirme/agent/internal/store"
)

// MaxBytes limits the answer. 256 KiB up to 0.133.4 were too little once the site slides carried
// seven days per tunnel and interface (0.133.0): bigger answers were dropped and the slides kept
// old figures. The gateway warns in its log well before (lib/server/gateway/live-groesse.ts).
const MaxBytes = 2 << 20

// Holer fetches and keeps the live figures. HTTP and BaseURL are set once the device is paired.
type Holer struct {
	HTTP    *http.Client
	BaseURL string
	// Pfad keeps the last answer (live.json in the data directory).
	Pfad string
	Log  func(format string, args ...any)

	mu    sync.Mutex
	daten []byte
}

// form is what an answer must have; the player UI checks the rest against the schema.
type form struct {
	AbgerufenAm string                     `json:"abgerufen_am"`
	Quellen     map[string]json.RawMessage `json:"quellen"`
}

func pruefen(raw []byte) error {
	var f form
	if err := json.Unmarshal(raw, &f); err != nil {
		return fmt.Errorf("Live-Daten nicht lesbar: %w", err)
	}
	if _, err := time.Parse(time.RFC3339Nano, f.AbgerufenAm); err != nil || f.Quellen == nil {
		return errors.New("Live-Daten unvollständig")
	}
	return nil
}

// Load reads the last answer from disk; a missing or broken file counts as none.
func (h *Holer) Load() {
	raw, err := os.ReadFile(h.Pfad)
	if err != nil || len(raw) > MaxBytes || pruefen(raw) != nil {
		return
	}
	h.mu.Lock()
	h.daten = raw
	h.mu.Unlock()
}

// Daten returns the last good answer; nil = none yet.
func (h *Holer) Daten() []byte {
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.daten
}

// Holen asks the gateway once and keeps a good answer.
func (h *Holer) Holen(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, h.BaseURL+"/v1/live", nil)
	if err != nil {
		return err
	}
	res, err := h.HTTP.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("Live-Daten: Gateway antwortet mit %d", res.StatusCode)
	}
	raw, err := io.ReadAll(io.LimitReader(res.Body, MaxBytes+1))
	if err != nil {
		return err
	}
	if len(raw) > MaxBytes {
		return errors.New("Live-Daten zu groß")
	}
	if err := pruefen(raw); err != nil {
		return err
	}
	h.mu.Lock()
	h.daten = raw
	h.mu.Unlock()
	if h.Pfad != "" {
		if err := store.WriteAtomic(h.Pfad, raw); err != nil {
			return fmt.Errorf("Live-Daten nicht gespeichert: %w", err)
		}
	}
	return nil
}

// Run fetches every `takt` while `noetig` says the manifest has a slide with live figures.
// Errors are logged once until the next success, so a long outage does not fill the journal.
func (h *Holer) Run(ctx context.Context, takt time.Duration, noetig func() bool) {
	gemeldet := false
	runde := func() {
		if !noetig() {
			return
		}
		if err := h.Holen(ctx); err != nil {
			if !gemeldet && ctx.Err() == nil && h.Log != nil {
				h.Log("Live-Daten: %v", err)
			}
			gemeldet = true
			return
		}
		gemeldet = false
	}
	runde()
	t := time.NewTicker(takt)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			runde()
		}
	}
}
