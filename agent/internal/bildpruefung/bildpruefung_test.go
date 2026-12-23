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
	schwarz, err := Analyse(bild(t, func(int, int) uint8 { return 3 }), 16)
	if err != nil || !schwarz {
		t.Fatalf("schwarz=%v err=%v", schwarz, err)
	}
	// a small bright logo in one corner is not black
	schwarz, _ = Analyse(bild(t, func(x, y int) uint8 {
		if x < 40 && y < 22 {
			return 250
		}
		return 0
	}), 16)
	if schwarz {
		t.Fatal("Logo als schwarz erkannt")
	}
	if _, err := Analyse([]byte("kein jpeg"), 16); err == nil {
		t.Fatal("kein Fehler")
	}
}

func TestPruefen(t *testing.T) {
	t0 := time.Date(2026, 12, 12, 10, 0, 0, 0, time.UTC)
	a, b := []byte("Bild A"), []byte("Bild B")
	p := &Pruefer{StillGrenze: 30 * time.Minute}
	pruefen := func(now time.Time, l Lage, raw []byte, schwarz bool, zustand string, friert bool) {
		t.Helper()
		s, e := p.Pruefen(now, l, raw, schwarz)
		if s == nil || s.Zustand != zustand || e != friert {
			t.Fatalf("%+v eingefroren=%v, erwartet %s %v", s, e, zustand, friert)
		}
	}
	if s, _ := p.Pruefen(t0, Lage{Aktiv: false}, a, false); s != nil {
		t.Fatal("inaktiv geprüft")
	}
	pruefen(t0, Lage{Aktiv: true, Folie: 1, Folien: 3, FolieSeit: t0}, a, false, OK, false)
	// another slide, another picture
	t1 := t0.Add(2 * time.Minute)
	pruefen(t1, Lage{Aktiv: true, Folie: 2, Folien: 3, FolieSeit: t1}, b, false, OK, false)
	// the same slide again after a full cycle looks the same: fine
	t2 := t1.Add(2 * time.Minute)
	pruefen(t2, Lage{Aktiv: true, Folie: 2, Folien: 3, FolieSeit: t2}, b, false, OK, false)
	// another slide, same picture: frozen output
	t3 := t2.Add(2 * time.Minute)
	pruefen(t3, Lage{Aktiv: true, Folie: 3, Folien: 3, FolieSeit: t3}, b, false, Haengt, true)
	// no slide change for longer than the limit: reported, but no reason to restart
	t4 := t3.Add(31 * time.Minute)
	pruefen(t4, Lage{Aktiv: true, Folie: 3, Folien: 3, FolieSeit: t3}, a, false, Haengt, false)
	// one slide: a still picture is fine; black is always reported
	pruefen(t4, Lage{Aktiv: true, Folie: 1, Folien: 1, FolieSeit: t0}, a, false, OK, false)
	pruefen(t4, Lage{Aktiv: true, Folie: 1, Folien: 1}, a, true, Schwarz, false)
}
