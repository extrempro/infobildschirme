package bildpruefung

import (
	"context"
	"errors"
	"testing"
	"time"
)

type probe struct {
	w         *Waechter
	now       time.Time
	lage      Lage
	bild      []byte
	err       error
	display   bool
	neustarts int
}

func neueProbe(t *testing.T) *probe {
	p := &probe{now: time.Date(2026, 12, 23, 8, 0, 0, 0, time.UTC), display: true,
		lage: Lage{Aktiv: true, Folie: 1, Folien: 7}, bild: bild(t, func(x, _ int) uint8 { return uint8(x / 2) })}
	p.w = &Waechter{
		Lage:      func() Lage { return p.lage },
		Bild:      func(context.Context) ([]byte, error) { return p.bild, p.err },
		DisplayDa: func() bool { return p.display },
		Neustart:  func(context.Context) { p.neustarts++ },
		Log:       func(string, ...any) {}, Now: func() time.Time { return p.now },
	}
	return p
}

func (p *probe) schritt() time.Duration {
	d := p.w.Schritt(context.Background())
	p.now = p.now.Add(d)
	return d
}

func TestWaechterFotoGescheitert(t *testing.T) {
	p := neueProbe(t)
	p.schritt()
	if s := p.w.Stand(); s == nil || s.Zustand != OK {
		t.Fatalf("%+v", s)
	}
	// one failure is asked again soon and changes nothing
	p.err = errors.New("Dienst fehlgeschlagen")
	if d := p.schritt(); d != Nachfrage || p.neustarts != 0 || p.w.Stand().Zustand != OK {
		t.Fatalf("d=%v neustarts=%d", d, p.neustarts)
	}
	p.schritt()
	if p.neustarts != 1 || p.w.Stand().Zustand != KeinFoto {
		t.Fatalf("neustarts=%d stand=%+v", p.neustarts, p.w.Stand())
	}
	// healed
	p.err = nil
	p.schritt()
	if p.w.Stand().Zustand != OK {
		t.Fatal(p.w.Stand())
	}
}

func TestWaechterEingefroren(t *testing.T) {
	p := neueProbe(t)
	p.schritt()
	p.lage.Folie = 2
	p.schritt()
	if p.w.Stand().Zustand != Haengt || p.neustarts != 0 {
		t.Fatalf("zu früh: neustarts=%d", p.neustarts)
	}
	p.lage.Folie = 4
	p.schritt()
	if p.neustarts != 1 {
		t.Fatalf("neustarts=%d", p.neustarts)
	}
	// the first picture after the restart has nothing to compare with
	p.lage.Folie = 5
	p.schritt()
	if p.w.Stand().Zustand != OK {
		t.Fatal(p.w.Stand())
	}
}

func TestWaechterGrenzen(t *testing.T) {
	// restarting never helps: three attempts, then only the report
	p := neueProbe(t)
	p.err = errors.New("Dienst fehlgeschlagen")
	for i := 0; i < 200; i++ {
		p.schritt()
	}
	if p.neustarts != MaxNeustarts || p.w.Stand().Zustand != KeinFoto {
		t.Fatalf("neustarts=%d", p.neustarts)
	}
	// it helps each time, but not for long: at most three in an hour
	p = neueProbe(t)
	start := p.now
	for p.now.Sub(start) < 55*time.Minute {
		p.err = nil
		p.schritt()
		p.err = errors.New("Dienst fehlgeschlagen")
		p.schritt()
		p.schritt()
	}
	if p.neustarts != MaxNeustarts {
		t.Fatalf("neustarts=%d", p.neustarts)
	}
	for p.now.Sub(start) < 90*time.Minute {
		p.schritt()
	}
	if p.neustarts <= MaxNeustarts {
		t.Fatal("nach einer Stunde kein neuer Versuch")
	}
}

func TestWaechterOhneDisplayUndAbschaltzeit(t *testing.T) {
	p := neueProbe(t)
	p.err = errors.New("Dienst fehlgeschlagen")
	p.display = false
	for i := 0; i < 5; i++ {
		p.schritt()
	}
	p.display, p.lage.Aktiv = true, false
	for i := 0; i < 5; i++ {
		p.schritt()
	}
	if p.neustarts != 0 || p.w.Stand() != nil {
		t.Fatalf("neustarts=%d stand=%+v", p.neustarts, p.w.Stand())
	}
}

func TestWaechterPausiertUndMerktFoto(t *testing.T) {
	p := neueProbe(t)
	pause, gemerkt := true, 0
	p.w.Pause = func() bool { return pause }
	p.w.FotoGelungen = func() { gemerkt++ }
	p.err = errors.New("Dienst fehlgeschlagen")
	for range 5 {
		if d := p.schritt(); d != Nachfrage {
			t.Fatalf("d=%v", d)
		}
	}
	if p.neustarts != 0 || p.w.Stand() != nil || gemerkt != 0 {
		t.Fatalf("trotz Pause geprüft: %d %+v", p.neustarts, p.w.Stand())
	}
	pause, p.err = false, nil
	p.schritt()
	if gemerkt != 1 || p.w.Stand() == nil {
		t.Fatalf("gemerkt=%d", gemerkt)
	}
}
