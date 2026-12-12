package start

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestBeginReasons(t *testing.T) {
	m := Markers{Dir: t.TempDir()}
	now := time.Date(2027, 1, 12, 10, 0, 0, 0, time.UTC)
	if g := m.Begin(now, "1.0.0").Grund; g != Erststart {
		t.Fatalf("erster Start = %s", g)
	}
	// running without a clean stop: power cut or crash
	if g := m.Begin(now, "1.0.0").Grund; g != Unerwartet {
		t.Fatalf("ohne Stopp = %s", g)
	}
	m.Stopped()
	if g := m.Begin(now, "1.0.0").Grund; g != Sauber {
		t.Fatalf("sauber = %s", g)
	}
	m.RebootOrdered()
	m.Stopped()
	if g := m.Begin(now, "1.0.0").Grund; g != Befehl {
		t.Fatalf("Befehl = %s", g)
	}
	if g := m.Begin(now, "1.0.0").Grund; g != Unerwartet {
		t.Fatalf("Marker nicht geleert: %s", g)
	}
}

func TestUpdateUndWatchdog(t *testing.T) {
	sys := t.TempDir()
	m := Markers{Dir: t.TempDir(), SysRoot: sys}
	now := time.Now()
	m.Begin(now, "1.0.0")
	m.UpdateStarted("0.9.0")
	m.Stopped()
	if g := m.Begin(now, "1.0.0").Grund; g != Update {
		t.Fatalf("Update = %s", g)
	}
	// failed update: same version starts again, the note does not count
	m.UpdateStarted("1.0.0")
	m.Stopped()
	if g := m.Begin(now, "1.0.0").Grund; g != Sauber {
		t.Fatalf("gescheitertes Update = %s", g)
	}
	// unexpected without watchdog flag
	if g := m.Begin(now, "1.0.0").Grund; g != Unerwartet {
		t.Fatalf("ohne Watchdog = %s", g)
	}
	dir := filepath.Join(sys, "class", "watchdog", "watchdog0")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "bootstatus"), []byte("32\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if g := m.Begin(now, "1.0.0").Grund; g != Watchdog {
		t.Fatalf("Watchdog = %s", g)
	}
}
