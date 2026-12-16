package konsole

import (
	"context"
	"errors"
	"io"
	"net"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestBedienenUndFragen(t *testing.T) {
	pfad := filepath.Join(t.TempDir(), "k.sock")
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	var gerufen []string
	go func() {
		_ = Bedienen(ctx, pfad, func(_ context.Context, b string) (bool, string) {
			gerufen = append(gerufen, b)
			return b != "display-an", "Antwort auf " + b
		}, nil)
	}()
	deadline := time.Now().Add(2 * time.Second)
	for {
		if _, err := os.Stat(pfad); err == nil || time.Now().After(deadline) {
			break
		}
		time.Sleep(5 * time.Millisecond)
	}
	if info, err := os.Stat(pfad); err != nil || info.Mode().Perm() != 0o600 {
		t.Fatalf("Rechte: %v %v", info, err)
	}
	c, done := context.WithTimeout(ctx, 2*time.Second)
	defer done()
	ok, text, err := Fragen(c, pfad, "stand")
	if err != nil || !ok || text != "Antwort auf stand" {
		t.Fatalf("%v %q %v", ok, text, err)
	}
	if ok, _, _ := Fragen(c, pfad, "display-an"); ok {
		t.Fatal("Fehler nicht weitergegeben")
	}
	if _, _, err := Fragen(c, pfad, "rm -rf"); err == nil {
		t.Fatal("unbekannter Befehl gesendet")
	}
	if strings.Join(gerufen, ",") != "stand,display-an" {
		t.Fatalf("%v", gerufen)
	}
}

func TestUnbekannterBefehlAmSocket(t *testing.T) {
	pfad := filepath.Join(t.TempDir(), "k.sock")
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go func() {
		_ = Bedienen(ctx, pfad, func(context.Context, string) (bool, string) {
			t.Error("Handler für unbekannten Befehl gerufen")
			return true, ""
		}, nil)
	}()
	var c net.Conn
	var err error
	for range 100 {
		if c, err = net.Dial("unix", pfad); err == nil {
			break
		}
		time.Sleep(5 * time.Millisecond)
	}
	if err != nil {
		t.Fatal(err)
	}
	defer c.Close()
	_, _ = c.Write([]byte("rm -rf /\n"))
	raw, _ := io.ReadAll(c)
	if !strings.HasPrefix(string(raw), "FEHLER\nUnbekannter Befehl") {
		t.Fatalf("%q", raw)
	}
	if _, _, err := Fragen(ctx, filepath.Join(t.TempDir(), "fehlt.sock"), "stand"); !errors.Is(err, ErrAgent) {
		t.Fatalf("%v", err)
	}
}

func TestStandText(t *testing.T) {
	zone, _ := time.LoadLocation("Europe/Berlin")
	s := Stand{Hersteller: "Hersteller A", Modell: "Mini-PC X", BIOS: "1.07", SecureBoot: "setup",
		Daten:     "nicht verschlüsselt (Secure Boot aus)",
		Steuerbar: true, AusVonHand: true, Pruefung: "✓ Display per RS232 (MDC) an ttyS0",
		GeprueftUm: time.Date(2026, 12, 15, 8, 5, 0, 0, time.UTC), Abbrueche2h: 1, Abbrueche24h: 3}
	text := s.Text(zone)
	for _, w := range []string{
		"Gerät:        Hersteller A Mini-PC X (BIOS 1.07)",
		"Secure Boot:  Setup-Modus",
		"Daten:        nicht verschlüsselt (Secure Boot aus)",
		"Display:      steuerbar, von der IT ausgeschaltet",
		"Geprüft 15.12. 09:05:\n    ✓ Display per RS232",
		"1 in 2 Std., 3 in 24 Std.",
	} {
		if !strings.Contains(text, w) {
			t.Errorf("fehlt %q in\n%s", w, text)
		}
	}
	if !strings.Contains(Stand{}.Text(zone), "Gerät:        unbekannt") {
		t.Error("leer")
	}
}

func TestTextkonsole(t *testing.T) {
	got := Textkonsole("✓ Display per CEC: A, an · ✗ Kein Display per RS232 – „RS232C IN“ prüfen")
	want := "OK      Display per CEC: A, an\nFEHLER  Kein Display per RS232 - \"RS232C IN\" prüfen"
	if got != want {
		t.Fatalf("%q", got)
	}
}
