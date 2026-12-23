package bildpruefung

import (
	"context"
	"sync/atomic"
	"time"
)

// Times of the check after an update.
const (
	// FotoFrist: this long the player tries to get a good picture once the UI lives.
	FotoFrist = 2 * time.Minute
	// OhneDisplayFrist: this long a display may take to show up before the update counts
	// without a picture.
	OhneDisplayFrist = 2 * time.Minute
	probeTakt        = 5 * time.Second
	hellDauer        = 30 * time.Second
)

// Ergebnis of the check after an update.
type Ergebnis int

const (
	// Abgebrochen: the agent stops.
	Abgebrochen Ergebnis = iota
	Gut
	// Ungeprueft: no picture possible for a reason that does not speak against the update.
	Ungeprueft
	Schlecht
)

// Startprobe checks after an update that the screen really shows a picture: the UI may live
// while the output stays black (0.135.2). One good picture is enough.
type Startprobe struct {
	// Lebt: the UI sent a life sign and there is something to play or a gateway.
	Lebt func() bool
	// Gateway is reached; enough when there is no display.
	Gateway   func() bool
	DisplayDa func() bool
	// Bild takes a picture of the screen (JPEG).
	Bild func(ctx context.Context) ([]byte, error)
	// Hell shows the bright check page until t: dark content and the shutdown time look like
	// a broken output otherwise. The zero time ends it.
	Hell func(t time.Time)
	// Neustart restarts the UI once before the check fails; nil = no attempt. Only for agent
	// packages: cage is not part of them and may have been stuck before.
	Neustart func(ctx context.Context)
	// FotoBekannt: a picture worked on this device before. Otherwise a failure says nothing.
	FotoBekannt bool
	Log         func(string, ...any)
	Now         func() time.Time
	// Warten waits and returns false when the context ends; nil = real time.
	Warten func(ctx context.Context, d time.Duration) bool

	laeuft atomic.Bool
}

// Laeuft: the check runs; the Waechter must not restart the UI and hide the fault.
func (s *Startprobe) Laeuft() bool { return s != nil && s.laeuft.Load() }

// Run checks until there is a result; the text says why the picture is bad or unchecked.
func (s *Startprobe) Run(ctx context.Context) (Ergebnis, string) {
	s.laeuft.Store(true)
	defer s.laeuft.Store(false)
	defer s.Hell(time.Time{})
	warten := s.Warten
	if warten == nil {
		warten = schlafen
	}
	var ohneDisplay, fotoSeit time.Time
	neuGestartet := s.Neustart == nil
	for {
		switch {
		case !s.DisplayDa():
			fotoSeit = time.Time{}
			if ohneDisplay.IsZero() {
				ohneDisplay = s.Now()
			}
			if s.Now().Sub(ohneDisplay) >= OhneDisplayFrist && s.Gateway() {
				return Ungeprueft, "kein Display erkannt"
			}
		case s.Lebt():
			ohneDisplay = time.Time{}
			if fotoSeit.IsZero() {
				fotoSeit = s.Now()
			}
			grund := s.foto(ctx)
			if ctx.Err() != nil {
				return Abgebrochen, ""
			}
			if grund == "" {
				return Gut, ""
			}
			if s.Now().Sub(fotoSeit) < FotoFrist {
				break
			}
			if !s.FotoBekannt {
				return Ungeprueft, grund + ", auf diesem Gerät gelang aber noch nie eines"
			}
			if neuGestartet {
				return Schlecht, grund
			}
			neuGestartet = true
			fotoSeit = time.Time{}
			s.Log("Prüfung nach dem Update: %s – Anzeige wird einmal neu gestartet", grund)
			s.Neustart(ctx)
		default:
			ohneDisplay = time.Time{}
		}
		if !warten(ctx, probeTakt) {
			return Abgebrochen, ""
		}
	}
}

// foto returns "" for a good picture, else what is wrong.
func (s *Startprobe) foto(ctx context.Context) string {
	raw, err := s.Bild(ctx)
	var schwarz bool
	if err == nil {
		schwarz, err = Analyse(raw, 16)
	}
	switch {
	case err != nil:
		if ctx.Err() == nil {
			s.Log("Prüfung nach dem Update: %v", err)
		}
		return "kein Bildschirmfoto möglich"
	case schwarz:
		s.Hell(s.Now().Add(hellDauer))
		return "kein helles Bildschirmfoto"
	}
	return ""
}

func schlafen(ctx context.Context, d time.Duration) bool {
	select {
	case <-ctx.Done():
		return false
	case <-time.After(d):
		return true
	}
}
