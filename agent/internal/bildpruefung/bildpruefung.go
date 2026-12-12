// Package bildpruefung checks the picture on the screen (diagnosis, from 0.70.0): a black
// picture while content should run, or a frozen one – the picture stays the same although
// the UI reports new slides, or the UI reports no new slide for a long time. The pictures
// stay on the player; only the result goes to the server.
package bildpruefung

import (
	"bytes"
	"image"
	"image/jpeg"
	"time"
)

// Results sent with the heartbeat.
const (
	OK      = "ok"
	Schwarz = "schwarz"
	Haengt  = "haengt"
)

// Raster is the side of the grey thumbnail compared between two checks.
const Raster = 8

// Signatur is the picture reduced to Raster×Raster mean grey values.
type Signatur [Raster * Raster]uint8

// Analyse reads a JPEG and returns its thumbnail and whether it is (nearly) black: no area
// of the grid brighter than `schwarzBis` (0…255).
func Analyse(raw []byte, schwarzBis uint8) (Signatur, bool, error) {
	var s Signatur
	img, err := jpeg.Decode(bytes.NewReader(raw))
	if err != nil {
		return s, false, err
	}
	b := img.Bounds()
	if b.Dx() < Raster || b.Dy() < Raster {
		return s, false, image.ErrFormat
	}
	var summe [Raster * Raster]uint64
	var anzahl [Raster * Raster]uint64
	// every 4th pixel is enough for means over large areas and keeps a full-HD check cheap
	for y := b.Min.Y; y < b.Max.Y; y += 4 {
		gy := (y - b.Min.Y) * Raster / b.Dy()
		for x := b.Min.X; x < b.Max.X; x += 4 {
			gx := (x - b.Min.X) * Raster / b.Dx()
			r, g, bl, _ := img.At(x, y).RGBA()
			// luma (BT.601) in 0…255
			l := (299*uint64(r) + 587*uint64(g) + 114*uint64(bl)) / 1000 >> 8
			summe[gy*Raster+gx] += l
			anzahl[gy*Raster+gx]++
		}
	}
	schwarz := true
	for i := range s {
		if anzahl[i] > 0 {
			s[i] = uint8(summe[i] / anzahl[i])
		}
		if s[i] > schwarzBis {
			schwarz = false
		}
	}
	return s, schwarz, nil
}

// Abstand is the mean absolute difference of two thumbnails (0 = same picture).
func Abstand(a, b Signatur) float64 {
	var d int
	for i := range a {
		x := int(a[i]) - int(b[i])
		if x < 0 {
			x = -x
		}
		d += x
	}
	return float64(d) / float64(len(a))
}

// Lage is what the UI reported at the time of a check.
type Lage struct {
	// Aktiv: content should be visible (not in the shutdown time, display not switched off).
	Aktiv bool
	// Folien of the running playlist and when the shown slide last changed.
	Folien    int
	FolieSeit time.Time
}

// Pruefer keeps the last picture to compare.
type Pruefer struct {
	// StillGrenze: no slide change for this long with several slides counts as frozen.
	StillGrenze time.Duration
	vorher      *Signatur
	vorherSeit  time.Time
}

// Stand is the result of the last check.
type Stand struct {
	Zustand  string    `json:"zustand"`
	Geprueft time.Time `json:"geprueft"`
}

// Pruefen judges one picture. Returns nil when there is nothing to judge (not active).
func (p *Pruefer) Pruefen(now time.Time, l Lage, sig Signatur, schwarz bool) *Stand {
	if !l.Aktiv {
		p.vorher = nil
		return nil
	}
	zustand := OK
	switch {
	case schwarz:
		zustand = Schwarz
	case l.Folien > 1 && !l.FolieSeit.IsZero() && p.StillGrenze > 0 &&
		now.Sub(l.FolieSeit) > p.StillGrenze:
		// the UI itself does not move on
		zustand = Haengt
	case l.Folien > 1 && p.vorher != nil && l.FolieSeit.After(p.vorherSeit) &&
		Abstand(*p.vorher, sig) < 1:
		// the UI reports a new slide, but the picture is the same: the output hangs
		zustand = Haengt
	}
	p.vorher, p.vorherSeit = &sig, l.FolieSeit
	return &Stand{Zustand: zustand, Geprueft: now.UTC().Truncate(time.Second)}
}
