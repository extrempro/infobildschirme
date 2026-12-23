package bildpruefung

import (
	"context"
	"errors"
	"testing"
	"time"
)

type startFall struct {
	s         *Startprobe
	now       time.Time
	ab        time.Time
	lebt      bool
	gateway   bool
	display   bool
	hell      time.Time
	neustarts int
	foto      func() ([]byte, error)
}

func neuerStart(t *testing.T) *startFall {
	f := &startFall{now: time.Date(2026, 12, 23, 1, 30, 0, 0, time.UTC), lebt: true, gateway: true, display: true}
	f.ab = f.now
	gut := bild(t, func(x, _ int) uint8 { return uint8(x / 2) })
	f.foto = func() ([]byte, error) { return gut, nil }
	f.s = &Startprobe{
		Lebt: func() bool { return f.lebt }, Gateway: func() bool { return f.gateway },
		DisplayDa: func() bool { return f.display },
		Bild:      func(context.Context) ([]byte, error) { return f.foto() },
		Hell:      func(t time.Time) { f.hell = t }, FotoBekannt: true,
		Log: func(string, ...any) {}, Now: func() time.Time { return f.now },
		Warten: func(_ context.Context, d time.Duration) bool {
			f.now = f.now.Add(d)
			return f.now.Sub(f.ab) < 20*time.Minute
		},
	}
	return f
}

func (f *startFall) erwarten(t *testing.T, e Ergebnis, grund string) {
	t.Helper()
	if ge, gg := f.s.Run(context.Background()); ge != e || gg != grund {
		t.Fatalf("Ergebnis %v %q, erwartet %v %q", ge, gg, e, grund)
	}
	if !f.hell.IsZero() || f.s.Laeuft() {
		t.Fatal("Prüfseite oder Prüfung läuft weiter")
	}
}

var errFoto = errors.New("Dienst fehlgeschlagen")

func TestStartprobeGut(t *testing.T) {
	f := neuerStart(t)
	gut := f.foto
	f.foto = func() ([]byte, error) {
		if !f.s.Laeuft() {
			t.Error("Prüfung meldet sich nicht")
		}
		if f.now.Sub(f.ab) < time.Minute {
			return nil, errFoto
		}
		return gut()
	}
	f.erwarten(t, Gut, "")
}

func TestStartprobeKeinFoto(t *testing.T) {
	f := neuerStart(t)
	f.foto = func() ([]byte, error) { return nil, errFoto }
	f.erwarten(t, Schlecht, "kein Bildschirmfoto möglich")
	if d := f.now.Sub(f.ab); d != FotoFrist {
		t.Fatalf("Dauer %v", d)
	}
	// never worked here: says nothing about the update
	f = neuerStart(t)
	f.s.FotoBekannt = false
	f.foto = func() ([]byte, error) { return nil, errFoto }
	f.erwarten(t, Ungeprueft, "kein Bildschirmfoto möglich, auf diesem Gerät gelang aber noch nie eines")
}

func TestStartprobeAgentPaketStartetAnzeigeEinmalNeu(t *testing.T) {
	f := neuerStart(t)
	gut := f.foto
	f.s.Neustart = func(context.Context) { f.neustarts++ }
	f.foto = func() ([]byte, error) { return nil, errFoto }
	f.erwarten(t, Schlecht, "kein Bildschirmfoto möglich")
	if f.neustarts != 1 {
		t.Fatalf("Neustarts %d", f.neustarts)
	}
	f = neuerStart(t)
	f.s.Neustart = func(context.Context) { f.neustarts++ }
	f.foto = func() ([]byte, error) {
		if f.neustarts == 0 {
			return nil, errFoto
		}
		return gut()
	}
	f.erwarten(t, Gut, "")
}

func TestStartprobeDunklerInhaltZeigtHellePruefseite(t *testing.T) {
	f := neuerStart(t)
	gut, schwarz := f.foto, bild(t, func(int, int) uint8 { return 0 })
	f.foto = func() ([]byte, error) {
		if f.hell.After(f.now) {
			return gut()
		}
		return schwarz, nil
	}
	f.erwarten(t, Gut, "")

	f = neuerStart(t)
	f.foto = func() ([]byte, error) { return schwarz, nil }
	f.erwarten(t, Schlecht, "kein helles Bildschirmfoto")
}

func TestStartprobeOhneDisplay(t *testing.T) {
	f := neuerStart(t)
	f.display, f.lebt = false, false
	f.erwarten(t, Ungeprueft, "kein Display erkannt")
	if d := f.now.Sub(f.ab); d != OhneDisplayFrist {
		t.Fatalf("Dauer %v", d)
	}
	// without a gateway there is no answer at all
	f = neuerStart(t)
	f.display, f.gateway = false, false
	f.erwarten(t, Abgebrochen, "")
}

func TestStartprobeLangsamerStartZaehltNicht(t *testing.T) {
	f := neuerStart(t)
	f.s.Lebt = func() bool { return f.now.Sub(f.ab) >= 5*time.Minute }
	f.erwarten(t, Gut, "")
}

func TestStartprobeEndetMitDemAgent(t *testing.T) {
	f := neuerStart(t)
	ctx, cancel := context.WithCancel(context.Background())
	f.s.Warten = nil
	f.foto = func() ([]byte, error) { cancel(); return nil, errFoto }
	if e, _ := f.s.Run(ctx); e != Abgebrochen {
		t.Fatal(e)
	}
	if schlafen(ctx, time.Hour) || !schlafen(context.Background(), 0) {
		t.Fatal("schlafen")
	}
}
