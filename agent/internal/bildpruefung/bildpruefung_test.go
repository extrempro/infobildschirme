package bildpruefung

import (
	"bytes"
	"image"
	"image/color"
	"image/jpeg"
	"testing"
	"time"
)

func bild(t *testing.T, hell func(x, y int) uint8) []byte {
	t.Helper()
	img := image.NewGray(image.Rect(0, 0, 320, 180))
	for y := 0; y < 180; y++ {
		for x := 0; x < 320; x++ {
			img.SetGray(x, y, color.Gray{Y: hell(x, y)})
		}
	}
	var b bytes.Buffer
	if err := jpeg.Encode(&b, img, nil); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

func TestAnalyse(t *testing.T) {
	_, schwarz, err := Analyse(bild(t, func(int, int) uint8 { return 3 }), 16)
	if err != nil || !schwarz {
		t.Fatalf("schwarz=%v err=%v", schwarz, err)
	}
	// a small bright logo in one corner is not black
	_, schwarz, _ = Analyse(bild(t, func(x, y int) uint8 {
		if x < 40 && y < 22 {
			return 250
		}
		return 0
	}), 16)
	if schwarz {
		t.Fatal("Logo als schwarz erkannt")
	}
	if _, _, err := Analyse([]byte("kein jpeg"), 16); err == nil {
		t.Fatal("kein Fehler")
	}
}

func TestPruefen(t *testing.T) {
	t0 := time.Date(2026, 12, 12, 10, 0, 0, 0, time.UTC)
	a, _, _ := Analyse(bild(t, func(x, _ int) uint8 { return uint8(x / 2) }), 16)
	b, _, _ := Analyse(bild(t, func(_, y int) uint8 { return uint8(y) }), 16)
	p := &Pruefer{StillGrenze: 30 * time.Minute}
	if s := p.Pruefen(t0, Lage{Aktiv: false}, a, false); s != nil {
		t.Fatal("inaktiv geprüft")
	}
	if s := p.Pruefen(t0, Lage{Aktiv: true, Folien: 3, FolieSeit: t0}, a, false); s.Zustand != OK {
		t.Fatal(s)
	}
	// new slide reported, different picture: ok
	t1 := t0.Add(10 * time.Minute)
	if s := p.Pruefen(t1, Lage{Aktiv: true, Folien: 3, FolieSeit: t1}, b, false); s.Zustand != OK {
		t.Fatal(s)
	}
	// new slide reported, same picture: frozen output
	t2 := t1.Add(10 * time.Minute)
	if s := p.Pruefen(t2, Lage{Aktiv: true, Folien: 3, FolieSeit: t2}, b, false); s.Zustand != Haengt {
		t.Fatal(s)
	}
	// no slide change for longer than the limit
	t3 := t2.Add(31 * time.Minute)
	if s := p.Pruefen(t3, Lage{Aktiv: true, Folien: 3, FolieSeit: t2}, a, false); s.Zustand != Haengt {
		t.Fatal(s)
	}
	// one slide: a still picture is fine; black is always reported
	if s := p.Pruefen(t3, Lage{Aktiv: true, Folien: 1, FolieSeit: t0}, a, false); s.Zustand != OK {
		t.Fatal(s)
	}
	if s := p.Pruefen(t3, Lage{Aktiv: true, Folien: 1}, a, true); s.Zustand != Schwarz {
		t.Fatal(s)
	}
}
