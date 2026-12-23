package main

import (
	"context"
	"encoding/json"
	"log"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"time"

	"github.com/extrempro/infobildschirme/agent/internal/bildpruefung"
	"github.com/extrempro/infobildschirme/agent/internal/config"
	"github.com/extrempro/infobildschirme/agent/internal/control"
	"github.com/extrempro/infobildschirme/agent/internal/store"
	"github.com/extrempro/infobildschirme/agent/internal/update"
	"github.com/extrempro/infobildschirme/agent/internal/version"
)

// Files of the health check in the data directory; they survive the way back to the previous
// version.
const (
	// bestaetigtFile names agent and image (laufend) that were healthy last.
	bestaetigtFile = "gesund-bestaetigt"
	// fotoFile exists once a picture of the screen worked on this device.
	fotoFile = "bildschirmfoto-gelungen"
	// grundFile says why a version was not healthy (update.Grund).
	grundFile = "update-grund.json"
)

// bewaehrung says whether agent or image are new since the last healthy start, and whether
// only the agent is (package).
func bewaehrung(cfg *config.Config) (neu, nurAgent bool) {
	raw, _ := os.ReadFile(filepath.Join(cfg.DataDir, bestaetigtFile))
	zuletzt := strings.TrimSpace(string(raw))
	if zuletzt == laufend(cfg) {
		return false, false
	}
	_, image, ok := strings.Cut(zuletzt, "@")
	return true, ok && image == imageVersion(cfg)
}

// pruefzeit tells the updaters whether agent and image still have to prove themselves: until the
// health check is done the server must not show them as current (0.140.0).
type pruefzeit struct{ agent, image atomic.Bool }

func neuePruefzeit(cfg *config.Config) *pruefzeit {
	p := &pruefzeit{}
	raw, _ := os.ReadFile(filepath.Join(cfg.DataDir, bestaetigtFile))
	agent, image, ok := strings.Cut(strings.TrimSpace(string(raw)), "@")
	if !ok {
		// Nothing noted yet (before 0.138.0): with an agent package only that one is new.
		p.agent.Store(true)
		p.image.Store(imageVersion(cfg) == version.Version)
		return p
	}
	p.agent.Store(agent != version.Version)
	p.image.Store(image != imageVersion(cfg))
	return p
}

func (p *pruefzeit) ende() {
	p.agent.Store(false)
	p.image.Store(false)
}

// fotoGemerkt says whether a picture worked before; fotoMerken notes it (once).
func fotoGemerkt(cfg *config.Config) bool {
	_, err := os.Stat(filepath.Join(cfg.DataDir, fotoFile))
	return err == nil
}

func fotoMerken(cfg *config.Config) {
	if fotoGemerkt(cfg) {
		return
	}
	if err := store.WriteAtomic(filepath.Join(cfg.DataDir, fotoFile), []byte("ja\n")); err != nil {
		log.Printf("Bildschirmfoto nicht vermerkt: %v", err)
	}
}

// gesundMelden writes the answer for the health check after an update (spec 6.6): after a new
// image or agent only when the screen shows a picture, otherwise as soon as `gesund` holds.
func gesundMelden(ctx context.Context, cfg *config.Config, ctl *control.Control, probe *bildpruefung.Startprobe,
	offen *pruefzeit, takt time.Duration, gesund func() bool) {
	neu, nurAgent := bewaehrung(cfg)
	if neu {
		if !nurAgent {
			// The boot starts everything anew; a restart would only hide a fault of the image.
			probe.Neustart = nil
		}
		e, grund := probe.Run(ctx)
		switch e {
		case bildpruefung.Abgebrochen:
			return
		case bildpruefung.Gut:
			log.Printf("Prüfung nach dem Update: Bild in Ordnung")
			fotoMerken(cfg)
		case bildpruefung.Ungeprueft:
			log.Printf("Prüfung nach dem Update: Bild noch nicht geprüft (%s)", grund)
		case bildpruefung.Schlecht:
			log.Printf("Prüfung nach dem Update: nicht gesund, %s", grund)
			v := imageVersion(cfg)
			if nurAgent {
				v = version.Version
			}
			raw, _ := json.Marshal(update.Grund{Version: v, Grund: grund})
			if err := store.WriteAtomic(filepath.Join(cfg.DataDir, grundFile), raw); err != nil {
				log.Printf("Grund nicht gespeichert: %v", err)
			}
			// Goes back at once instead of after ten minutes.
			if err := os.WriteFile(filepath.Join(cfg.RunDir, control.UngesundFile),
				[]byte(control.UngesundText(ctl.Version)), 0o644); err != nil {
				log.Printf("Ungesund-Meldung nicht geschrieben: %v", err)
			}
			return
		}
	}
	ctl.MarkHealthy(ctx, takt, gesund, filepath.Join(cfg.RunDir, "gesund"))
	if ctx.Err() != nil {
		return
	}
	offen.ende()
	if !neu {
		return
	}
	if err := store.WriteAtomic(filepath.Join(cfg.DataDir, bestaetigtFile), []byte(laufend(cfg)+"\n")); err != nil {
		log.Printf("Gesunde Version nicht vermerkt: %v", err)
	}
}
