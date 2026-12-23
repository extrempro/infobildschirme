package main

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/color"
	"image/jpeg"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/extrempro/infobildschirme/agent/internal/bildpruefung"
	"github.com/extrempro/infobildschirme/agent/internal/config"
	"github.com/extrempro/infobildschirme/agent/internal/control"
	"github.com/extrempro/infobildschirme/agent/internal/version"
)

func TestGesundMelden(t *testing.T) {
	grau := image.NewGray(image.Rect(0, 0, 64, 64))
	for i := range grau.Pix {
		grau.Pix[i] = color.Gray{Y: 200}.Y
	}
	var hell bytes.Buffer
	if err := jpeg.Encode(&hell, grau, nil); err != nil {
		t.Fatal(err)
	}
	cfg := &config.Config{DataDir: t.TempDir(), RunDir: t.TempDir(), ImageVersion: "0.1.0"}
	ctl := control.New(control.Enabled{}, func(string, ...any) {})
	ctl.Version = version.String()
	gibt := func(dir, name string) bool {
		_, err := os.Stat(filepath.Join(dir, name))
		return err == nil
	}
	fotos, neustarts := 0, 0
	var offen *pruefzeit
	var vorher [2]bool // agent, image before the check
	pruefzeitWar := func(agent, image, danach bool) {
		t.Helper()
		if vorher != [2]bool{agent, image} || offen.agent.Load() != (agent && danach) || offen.image.Load() != (image && danach) {
			t.Fatalf("Prüfzeit vorher %v, danach %v %v", vorher, offen.agent.Load(), offen.image.Load())
		}
	}
	starten := func(fotoErr error) {
		t.Helper()
		for _, n := range []string{"gesund", control.UngesundFile} {
			_ = os.Remove(filepath.Join(cfg.RunDir, n))
		}
		fotos, neustarts = 0, 0
		now := time.Now()
		ja := func() bool { return true }
		offen = neuePruefzeit(cfg)
		vorher = [2]bool{offen.agent.Load(), offen.image.Load()}
		gesundMelden(context.Background(), cfg, ctl, &bildpruefung.Startprobe{
			Lebt: ja, Gateway: ja, DisplayDa: ja, FotoBekannt: fotoGemerkt(cfg),
			Bild: func(context.Context) ([]byte, error) { fotos++; return hell.Bytes(), fotoErr },
			Hell: func(time.Time) {}, Neustart: func(context.Context) { neustarts++ },
			Log: func(string, ...any) {}, Now: func() time.Time { return now },
			Warten: func(_ context.Context, d time.Duration) bool { now = now.Add(d); return true },
		}, offen, time.Millisecond, ja)
	}
	kaputt := errors.New("kein Foto")

	// new device, no picture ever: does not count against the update
	starten(kaputt)
	if !gibt(cfg.RunDir, "gesund") || fotoGemerkt(cfg) || fotos == 0 {
		t.Fatal("erstes Gerät ohne Foto nicht gesund")
	}
	pruefzeitWar(true, false, false)

	// the same versions again: no check
	starten(kaputt)
	if !gibt(cfg.RunDir, "gesund") || fotos != 0 {
		t.Fatal("ohne Update geprüft")
	}
	pruefzeitWar(false, false, false)

	// new image, picture good
	cfg.ImageVersion = "0.2.0"
	starten(nil)
	if !gibt(cfg.RunDir, "gesund") || !fotoGemerkt(cfg) {
		t.Fatal("gutes Bild nicht gesund")
	}
	pruefzeitWar(false, true, false)

	// next image without a picture: reason noted, no restart of the UI, not confirmed
	cfg.ImageVersion = "0.3.0"
	starten(kaputt)
	raw, _ := os.ReadFile(filepath.Join(cfg.DataDir, grundFile))
	if gibt(cfg.RunDir, "gesund") || !gibt(cfg.RunDir, control.UngesundFile) || neustarts != 0 ||
		!strings.Contains(string(raw), `"version":"0.3.0"`) || !strings.Contains(string(raw), "Bildschirmfoto") {
		t.Fatalf("schwarzes Image gesund? Neustarts %d, %s", neustarts, raw)
	}
	pruefzeitWar(false, true, true)

	// back on the previous one: healthy without a check
	cfg.ImageVersion = "0.2.0"
	starten(kaputt)
	if !gibt(cfg.RunDir, "gesund") || fotos != 0 {
		t.Fatal("vorige Version geprüft")
	}
	// only the agent is new: one restart of the UI, reason with the version of the agent
	if err := os.WriteFile(filepath.Join(cfg.DataDir, bestaetigtFile), []byte("0.0.1@0.2.0\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	starten(kaputt)
	raw, _ = os.ReadFile(filepath.Join(cfg.DataDir, grundFile))
	if gibt(cfg.RunDir, "gesund") || neustarts != 1 || !strings.Contains(string(raw), `"version":"`+version.Version+`"`) {
		t.Fatalf("Agent-Paket: Neustarts %d, %s", neustarts, raw)
	}
	pruefzeitWar(true, false, true)

}
