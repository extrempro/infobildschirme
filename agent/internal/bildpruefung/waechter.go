package bildpruefung

import (
	"context"
	"sync"
	"time"
)

// Times of the check (0.134.2). The two intervals alternate, so a playlist whose cycle takes
// exactly two minutes does not show the same slide at every check.
const (
	Takt        = 2 * time.Minute
	TaktVersatz = 17 * time.Second
	// Nachfrage: a failed picture is asked again soon before it counts.
	Nachfrage = 30 * time.Second
	// MaxNeustarts within an hour; the same number without a good picture in between ends
	// the attempts until a picture is good again (restarting does not help then).
	MaxNeustarts = 3
)

// Waechter checks the picture regularly and restarts the UI when the output is frozen: cage does
// not notice when the graphics driver refused a picture and can stay on the old one for good.
type Waechter struct {
	// Lage reports what the UI shows.
	Lage func() Lage
	// Bild takes a picture of the screen (JPEG).
	Bild func(ctx context.Context) ([]byte, error)
	// DisplayDa: without a display there is no picture to take. nil = always there.
	DisplayDa func() bool
	// Neustart restarts the UI.
	Neustart func(ctx context.Context)
	// Pause: the check after an update runs (Startprobe); no picture and no restart meanwhile.
	// FotoGelungen is called after every picture that worked. Both may be nil.
	Pause        func() bool
	FotoGelungen func()
	Log          func(string, ...any)
	Now          func() time.Time

	pruefer    Pruefer
	fehlFotos  int
	gleiche    int
	neustarts  []time.Time
	vergeblich int
	gerade     bool

	mu    sync.Mutex
	stand *Stand
}

// Stand returns the last result (nil = none yet or nothing to check).
func (w *Waechter) Stand() *Stand {
	w.mu.Lock()
	defer w.mu.Unlock()
	return w.stand
}

func (w *Waechter) setzen(s *Stand) {
	w.mu.Lock()
	w.stand = s
	w.mu.Unlock()
}

// Run checks until the context ends.
func (w *Waechter) Run(ctx context.Context) {
	w.pruefer.StillGrenze = 30 * time.Minute
	wait := Takt
	for {
		select {
		case <-ctx.Done():
			return
		case <-time.After(wait):
		}
		wait = w.Schritt(ctx)
	}
}

// Schritt does one check and returns when to do the next one.
func (w *Waechter) Schritt(ctx context.Context) time.Duration {
	if w.Pause != nil && w.Pause() {
		return Nachfrage
	}
	w.gerade = !w.gerade
	naechster := Takt
	if w.gerade {
		naechster += TaktVersatz
	}
	l := w.Lage()
	if !l.Aktiv || (w.DisplayDa != nil && !w.DisplayDa()) {
		w.pruefer.Pruefen(w.Now(), Lage{}, nil, false)
		w.fehlFotos, w.gleiche = 0, 0
		w.setzen(nil)
		return naechster
	}
	raw, err := w.Bild(ctx)
	if ctx.Err() != nil {
		return naechster
	}
	var schwarz bool
	if err == nil {
		schwarz, err = Analyse(raw, 16)
	}
	if err != nil {
		w.gleiche = 0
		w.fehlFotos++
		w.Log("Bildprüfung: %v", err)
		if w.fehlFotos < 2 {
			return Nachfrage
		}
		w.setzen(&Stand{Zustand: KeinFoto, Geprueft: w.Now().UTC().Truncate(time.Second)})
		w.neuStarten(ctx, "kein Bildschirmfoto möglich")
		return naechster
	}
	w.fehlFotos = 0
	if w.FotoGelungen != nil {
		w.FotoGelungen()
	}
	st, eingefroren := w.pruefer.Pruefen(w.Now(), l, raw, schwarz)
	w.setzen(st)
	if !eingefroren {
		w.gleiche = 0
		if st.Zustand == OK {
			w.vergeblich = 0
		}
		return naechster
	}
	w.gleiche++
	// two slides may look alike; the same picture for a third one is no coincidence
	if w.gleiche >= 2 {
		w.neuStarten(ctx, "Bild steht, obwohl die Folie wechselt")
	}
	return naechster
}

func (w *Waechter) neuStarten(ctx context.Context, grund string) {
	now := w.Now()
	var letzte []time.Time
	for _, t := range w.neustarts {
		if now.Sub(t) < time.Hour {
			letzte = append(letzte, t)
		}
	}
	w.neustarts = letzte
	w.fehlFotos, w.gleiche = 0, 0
	if len(w.neustarts) >= MaxNeustarts || w.vergeblich >= MaxNeustarts {
		w.Log("Bildprüfung: %s – kein weiterer Neustart der Anzeige (Grenze erreicht)", grund)
		return
	}
	w.neustarts = append(w.neustarts, now)
	w.vergeblich++
	w.Log("Bildprüfung: %s – Anzeige wird neu gestartet", grund)
	w.pruefer.Pruefen(now, Lage{}, nil, false) // the picture before the restart says nothing
	w.Neustart(ctx)
}
