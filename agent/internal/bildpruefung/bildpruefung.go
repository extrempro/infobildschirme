// Package bildpruefung checks the picture on the screen (diagnosis): a black
// picture while content should run, or a frozen one – the picture stays the same although
// the UI reports new slides, or the UI reports no new slide for a long time. The pictures
// stay on the player; only the result goes to the server.
package bildpruefung

import (
	"bytes"
	"crypto/sha256"
	"image"
	"image/jpeg"
	"time"
)

// Results sent with the heartbeat.
const (
	OK      = "ok"
	Schwarz = "schwarz"
	Haengt  = "haengt"
	// KeinFoto: the screen gives no picture although the UI runs (output frozen, 0.134.2).
	KeinFoto = "kein_foto"
)

// Raster is the side of the grid whose mean grey values decide whether a picture is black.
const Raster = 8

// Analyse reads a JPEG and returns whether it is (nearly) black: no area of the grid
// brighter than `schwarzBis` (0…255).
func Analyse(raw []byte, schwarzBis uint8) (bool, error) {
	img, err := jpeg.Decode(bytes.NewReader(raw))
	if err != nil {
		return false, err
	}
	b := img.Bounds()
	if b.Dx() < Raster || b.Dy() < Raster {
		return false, image.ErrFormat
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
	for i := range summe {
		if anzahl[i] > 0 && summe[i]/anzahl[i] > uint64(schwarzBis) {
			return false, nil
		}
	}
	return true, nil
}

// Lage is what the UI reported at the time of a check.
type Lage struct {
	// Aktiv: content should be visible (not in the shutdown time, display not switched off).
	Aktiv bool
	// Folien of the running playlist, the shown slide (from 1) and when it last changed.
	PlaylistID string
	Folie      int
	Folien     int
	FolieSeit  time.Time
}

// Pruefer keeps the last picture to compare.
type Pruefer struct {
	// StillGrenze: no slide change for this long with several slides counts as frozen.
	StillGrenze time.Duration
	vorher      *[sha256.Size]byte
	vorherLage  Lage
}

// Stand is the result of the last check.
type Stand struct {
	Zustand  string    `json:"zustand"`
	Geprueft time.Time `json:"geprueft"`
}

// Pruefen judges one picture (JPEG as taken). Returns nil when there is nothing to judge (not
// active). `eingefroren` is true only when the output itself shows the same picture for two
// different slides – a restart of the UI can help then. A UI that shows one slide for long
// can be right (nothing else may be shown now), so that is only reported.
func (p *Pruefer) Pruefen(now time.Time, l Lage, raw []byte, schwarz bool) (st *Stand, eingefroren bool) {
	if !l.Aktiv {
		p.vorher = nil
		return nil, false
	}
	bild := sha256.Sum256(raw)
	zustand := OK
	switch {
	case schwarz:
		zustand = Schwarz
	case p.vorher != nil && *p.vorher == bild && l.Folien > 1 &&
		(l.Folie != p.vorherLage.Folie || l.PlaylistID != p.vorherLage.PlaylistID):
		// the UI reports another slide, but the picture is the same to the pixel. The same
		// slide again (cycle of the playlist) looks the same rightly and says nothing.
		zustand, eingefroren = Haengt, true
	case l.Folien > 1 && !l.FolieSeit.IsZero() && p.StillGrenze > 0 &&
		now.Sub(l.FolieSeit) > p.StillGrenze:
		// the UI itself does not move on
		zustand = Haengt
	}
	p.vorher, p.vorherLage = &bild, l
	return &Stand{Zustand: zustand, Geprueft: now.UTC().Truncate(time.Second)}, eingefroren
}
