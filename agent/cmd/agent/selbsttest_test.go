package main

import (
	"context"
	"path/filepath"
	"strings"
	"testing"

	"github.com/extrempro/infobildschirme/agent/internal/config"
	"github.com/extrempro/infobildschirme/agent/internal/metrics"
)

func TestSelbsttestZeigtJedePruefung(t *testing.T) {
	root := t.TempDir()
	r := metrics.Reader{SysRoot: filepath.Join(root, "sys"), ProcRoot: filepath.Join(root, "proc"), DataDir: root}
	ok, text := selbsttest(context.Background(), &config.Config{ServerURL: "https://localhost"}, r, "", false, nil)
	if ok {
		t.Fatal("ohne Inhalte nicht ok")
	}
	for _, teil := range []string{"DNS ok", "GB frei", "✗ Keine Inhalte"} {
		if !strings.Contains(text, teil) {
			t.Errorf("%q fehlt in %q", teil, text)
		}
	}
	if len(text) > 300 {
		t.Errorf("zu lang: %d", len(text))
	}
}
