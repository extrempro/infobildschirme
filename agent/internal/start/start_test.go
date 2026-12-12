package start

import (
	"testing"
	"time"
)

func TestBeginReasons(t *testing.T) {
	m := Markers{Dir: t.TempDir()}
	now := time.Date(2027, 1, 12, 10, 0, 0, 0, time.UTC)
	if g := m.Begin(now).Grund; g != Erststart {
		t.Fatalf("erster Start = %s", g)
	}
	// running without a clean stop: power cut or crash
	if g := m.Begin(now).Grund; g != Unerwartet {
		t.Fatalf("ohne Stopp = %s", g)
	}
	m.Stopped()
	if g := m.Begin(now).Grund; g != Sauber {
		t.Fatalf("sauber = %s", g)
	}
	m.RebootOrdered()
	m.Stopped()
	if g := m.Begin(now).Grund; g != Befehl {
		t.Fatalf("Befehl = %s", g)
	}
	if g := m.Begin(now).Grund; g != Unerwartet {
		t.Fatalf("Marker nicht geleert: %s", g)
	}
}
