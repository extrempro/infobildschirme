// Package prozesse finds the processes that use the most memory and CPU on the player
// (diagnosis, from 0.81.0): on demand as the command „prozesse“ and once on its own when the
// load stays high. Processes of the same program are added up (Chromium runs many).
package prozesse

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Gruppe is one program with all its processes.
type Gruppe struct {
	Name   string
	Anzahl int
	RAMMB  float64
	CPU    float64 // share of all cores in percent
}

type probe struct {
	name  string
	ticks uint64
	rssKB uint64
}

// Leser reads /proc below ProcRoot.
type Leser struct {
	ProcRoot string
	// Seite is the page size in KB (statm counts pages).
	SeiteKB uint64
}

// Neu returns a reader of the real /proc.
func Neu() Leser { return Leser{ProcRoot: "/proc", SeiteKB: uint64(os.Getpagesize() / 1024)} }

// name groups the programs: all Chromium processes are one entry.
func name(comm string) string {
	c := strings.TrimSpace(comm)
	if strings.HasPrefix(strings.ToLower(c), "chrom") {
		return "Chromium"
	}
	return c
}

func (l Leser) gesamtTicks() (uint64, bool) {
	raw, err := os.ReadFile(filepath.Join(l.ProcRoot, "stat"))
	if err != nil {
		return 0, false
	}
	zeile, _, _ := strings.Cut(string(raw), "\n")
	f := strings.Fields(zeile)
	if len(f) < 5 || f[0] != "cpu" {
		return 0, false
	}
	var sum uint64
	for _, x := range f[1:] {
		n, err := strconv.ParseUint(x, 10, 64)
		if err != nil {
			return 0, false
		}
		sum += n
	}
	return sum, true
}

func (l Leser) proben() map[int]probe {
	eintraege, err := os.ReadDir(l.ProcRoot)
	if err != nil {
		return nil
	}
	out := map[int]probe{}
	for _, e := range eintraege {
		pid, err := strconv.Atoi(e.Name())
		if err != nil {
			continue
		}
		dir := filepath.Join(l.ProcRoot, e.Name())
		stat, err := os.ReadFile(filepath.Join(dir, "stat"))
		if err != nil {
			continue
		}
		// comm may contain spaces and brackets: the fields start after the last ")"
		s := string(stat)
		i := strings.LastIndexByte(s, ')')
		if i < 0 {
			continue
		}
		f := strings.Fields(s[i+1:])
		if len(f) < 13 {
			continue
		}
		ut, _ := strconv.ParseUint(f[11], 10, 64)
		st, _ := strconv.ParseUint(f[12], 10, 64)
		var rss uint64
		if statm, err := os.ReadFile(filepath.Join(dir, "statm")); err == nil {
			if g := strings.Fields(string(statm)); len(g) > 1 {
				pages, _ := strconv.ParseUint(g[1], 10, 64)
				rss = pages * l.SeiteKB
			}
		}
		comm, err := os.ReadFile(filepath.Join(dir, "comm"))
		if err != nil {
			continue
		}
		out[pid] = probe{name: name(string(comm)), ticks: ut + st, rssKB: rss}
	}
	return out
}

// Messen samples twice, `dauer` apart, and returns the programs, largest first (memory
// and CPU together: the larger share of either decides).
func (l Leser) Messen(ctx context.Context, dauer time.Duration) []Gruppe {
	t0, ok0 := l.gesamtTicks()
	vorher := l.proben()
	select {
	case <-ctx.Done():
		return nil
	case <-time.After(dauer):
	}
	t1, ok1 := l.gesamtTicks()
	nachher := l.proben()
	gesamt := float64(0)
	if ok0 && ok1 && t1 > t0 {
		gesamt = float64(t1 - t0)
	}
	gruppen := map[string]*Gruppe{}
	for pid, p := range nachher {
		if p.rssKB == 0 {
			continue // kernel threads
		}
		g := gruppen[p.name]
		if g == nil {
			g = &Gruppe{Name: p.name}
			gruppen[p.name] = g
		}
		g.Anzahl++
		g.RAMMB += float64(p.rssKB) / 1024
		if v, ok := vorher[pid]; ok && gesamt > 0 && p.ticks >= v.ticks {
			g.CPU += float64(p.ticks-v.ticks) / gesamt * 100
		}
	}
	liste := make([]Gruppe, 0, len(gruppen))
	gesamtRAM := 0.0
	for _, g := range gruppen {
		gesamtRAM += g.RAMMB
	}
	for _, g := range gruppen {
		liste = append(liste, *g)
	}
	gewicht := func(g Gruppe) float64 {
		r := 0.0
		if gesamtRAM > 0 {
			r = g.RAMMB / gesamtRAM * 100
		}
		if g.CPU > r {
			return g.CPU
		}
		return r
	}
	sort.Slice(liste, func(i, j int) bool {
		if gewicht(liste[i]) != gewicht(liste[j]) {
			return gewicht(liste[i]) > gewicht(liste[j])
		}
		return liste[i].Name < liste[j].Name
	})
	return liste
}

// Text formats the largest programs for the command result (at most 300 characters):
// „Chromium ×12: 1234 MB, 45 % · infobildschirme-agent: 30 MB, 1 %“.
func Text(liste []Gruppe, anzahl int) string {
	teile := make([]string, 0, anzahl)
	laenge := 0
	for _, g := range liste {
		if len(teile) == anzahl {
			break
		}
		n := strings.NewReplacer("·", "", ":", "").Replace(g.Name)
		if len(n) > 40 {
			n = n[:40]
		}
		if g.Anzahl > 1 {
			n = fmt.Sprintf("%s ×%d", n, g.Anzahl)
		}
		t := fmt.Sprintf("%s: %.0f MB, %.0f %%", n, g.RAMMB, g.CPU)
		if laenge+len(t)+3 > 300 {
			break
		}
		laenge += len(t) + 3
		teile = append(teile, t)
	}
	return strings.Join(teile, " · ")
}

// Waechter takes one snapshot on its own when memory or CPU stays above Grenze for Dauer
// (then at most once per Pause), so short peaks the IT did not see are kept as an event.
type Waechter struct {
	Grenze float64
	Dauer  time.Duration
	Pause  time.Duration
	Messen func(context.Context) string

	mu       sync.Mutex
	hochSeit time.Time
	zuletzt  time.Time
	laeuft   bool
	fertig   string
}

// Pruefen is called with every heartbeat. It returns a finished snapshot once (else "").
func (w *Waechter) Pruefen(jetzt time.Time, ram, cpu *float64) string {
	w.mu.Lock()
	defer w.mu.Unlock()
	if f := w.fertig; f != "" {
		w.fertig = ""
		return f
	}
	hoch := (ram != nil && *ram > w.Grenze) || (cpu != nil && *cpu > w.Grenze)
	if !hoch {
		w.hochSeit = time.Time{}
		return ""
	}
	if w.hochSeit.IsZero() {
		w.hochSeit = jetzt
	}
	if w.laeuft || jetzt.Sub(w.hochSeit) < w.Dauer || (!w.zuletzt.IsZero() && jetzt.Sub(w.zuletzt) < w.Pause) {
		return ""
	}
	w.laeuft = true
	w.zuletzt = jetzt
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		t := w.Messen(ctx)
		w.mu.Lock()
		w.fertig, w.laeuft = t, false
		w.mu.Unlock()
	}()
	return ""
}
