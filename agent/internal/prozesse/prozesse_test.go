package prozesse

import (
	"context"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func schreiben(t *testing.T, pfad, inhalt string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(pfad), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(pfad, []byte(inhalt), 0o644); err != nil {
		t.Fatal(err)
	}
}

// prozess writes /proc/<pid>/{stat,statm,comm}; utime is the CPU ticks.
func prozess(t *testing.T, root, pid, comm string, ticks, seiten int) {
	t.Helper()
	d := filepath.Join(root, pid)
	// fields after ")": state ppid ... utime is the 12th, stime the 13th
	f := make([]string, 13)
	for i := range f {
		f[i] = "0"
	}
	f[0] = "S"
	f[11] = itoa(ticks)
	schreiben(t, filepath.Join(d, "stat"), pid+" ("+comm+") "+strings.Join(f, " ")+"\n")
	schreiben(t, filepath.Join(d, "statm"), "100 "+itoa(seiten)+" 0 0 0 0 0\n")
	schreiben(t, filepath.Join(d, "comm"), comm+"\n")
}

func itoa(n int) string { return strconv.Itoa(n) }

func TestMessenFasstChromiumZusammenUndSortiert(t *testing.T) {
	root := t.TempDir()
	l := Leser{ProcRoot: root, SeiteKB: 4}
	schreiben(t, filepath.Join(root, "stat"), "cpu 100 0 0 0 0 0 0 0\n")
	prozess(t, root, "10", "chromium", 0, 51200) // 200 MB
	prozess(t, root, "11", "chrome_crashpad", 0, 25600)
	prozess(t, root, "20", "infobildschirme", 0, 7680) // 30 MB
	prozess(t, root, "30", "kworker/0:1", 0, 0)        // kernel thread
	// The second sample is written while Messen waits; the test waits for it
	// before returning so TempDir cleanup never races with the writes.
	fertig := make(chan struct{})
	go func() {
		defer close(fertig)
		time.Sleep(20 * time.Millisecond)
		schreiben(t, filepath.Join(root, "stat"), "cpu 300 0 0 0 0 0 0 0\n")
		prozess(t, root, "10", "chromium", 90, 51200)
		prozess(t, root, "20", "infobildschirme", 10, 7680)
	}()
	g := l.Messen(context.Background(), 400*time.Millisecond)
	<-fertig
	if len(g) != 2 {
		t.Fatalf("Gruppen: %+v", g)
	}
	if g[0].Name != "Chromium" || g[0].Anzahl != 2 || g[0].RAMMB != 300 || g[0].CPU != 45 {
		t.Errorf("Chromium: %+v", g[0])
	}
	if g[1].Name != "infobildschirme" || g[1].RAMMB != 30 || g[1].CPU != 5 {
		t.Errorf("Agent: %+v", g[1])
	}
	if got := Text(g, 5); got != "Chromium ×2: 300 MB, 45 % · infobildschirme: 30 MB, 5 %" {
		t.Errorf("Text: %q", got)
	}
}

func TestTextHoechstens300Zeichen(t *testing.T) {
	var g []Gruppe
	for i := 0; i < 20; i++ {
		g = append(g, Gruppe{Name: strings.Repeat("x", 60), Anzahl: 1, RAMMB: 1, CPU: 1})
	}
	if s := Text(g, 20); len(s) > 300 || s == "" {
		t.Errorf("Länge %d", len(s))
	}
}

func TestWaechterNurNachDauerUndMitPause(t *testing.T) {
	var aufrufe atomic.Int32
	w := &Waechter{Grenze: 90, Dauer: 5 * time.Minute, Pause: time.Hour,
		Messen: func(context.Context) string { aufrufe.Add(1); return "Chromium: 1 MB, 1 %" }}
	hoch, tief := 95.0, 20.0
	t0 := time.Date(2027, 1, 13, 10, 0, 0, 0, time.UTC)
	if w.Pruefen(t0, &hoch, nil) != "" || w.Pruefen(t0.Add(4*time.Minute), &hoch, nil) != "" {
		t.Fatal("zu früh")
	}
	// back to normal resets the timer
	w.Pruefen(t0.Add(4*time.Minute+30*time.Second), &tief, &tief)
	w.Pruefen(t0.Add(5*time.Minute), &hoch, nil)
	if aufrufe.Load() != 0 {
		t.Fatal("Zeit nach Erholung nicht neu begonnen")
	}
	w.Pruefen(t0.Add(10*time.Minute), nil, &hoch)
	deadline := time.Now().Add(2 * time.Second)
	var text string
	for text == "" && time.Now().Before(deadline) {
		time.Sleep(10 * time.Millisecond)
		text = w.Pruefen(t0.Add(10*time.Minute+30*time.Second), nil, &hoch)
	}
	if text != "Chromium: 1 MB, 1 %" || aufrufe.Load() != 1 {
		t.Fatalf("text %q, aufrufe %d", text, aufrufe.Load())
	}
	// within the pause: no second snapshot
	w.Pruefen(t0.Add(40*time.Minute), nil, &hoch)
	time.Sleep(50 * time.Millisecond)
	if aufrufe.Load() != 1 {
		t.Fatal("zweite Aufnahme in der Pause")
	}
}
