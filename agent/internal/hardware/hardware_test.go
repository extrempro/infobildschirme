package hardware

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func schreiben(t *testing.T, root, pfad, inhalt string) {
	t.Helper()
	p := filepath.Join(root, pfad)
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, []byte(inhalt), 0o644); err != nil {
		t.Fatal(err)
	}
}

func TestRead(t *testing.T) {
	root := t.TempDir()
	sys, proc := filepath.Join(root, "sys"), filepath.Join(root, "proc")
	schreiben(t, sys, "devices/system/cpu/cpu0/thermal_throttle/core_throttle_count", "3\n")
	schreiben(t, sys, "devices/system/cpu/cpu1/thermal_throttle/core_throttle_count", "2\n")
	schreiben(t, sys, "devices/system/cpu/cpu0/cpufreq/scaling_cur_freq", "800000\n")
	schreiben(t, sys, "devices/system/cpu/cpu0/cpufreq/cpuinfo_max_freq", "2000000\n")
	schreiben(t, sys, "fs/ext4/sda3/errors_count", "0\n")
	schreiben(t, sys, "block/sda/device/ioerr_cnt", "0x2\n")
	schreiben(t, proc, "mounts", "/dev/sda2 / ext4 ro,relatime 0 0\n/dev/sda3 /var ext4 rw 0 0\n")
	smart := filepath.Join(root, "smart.json")
	schreiben(t, root, "smart.json", `{"smart_status":{"passed":true},"nvme_smart_health_information_log":{"percentage_used":7,"media_errors":0}}`)
	s := Reader{SysRoot: sys, ProcRoot: proc, SmartPfad: smart}.Read()
	if *s.Drosselungen != 5 || *s.TaktProzent != 40 || *s.DateisystemFehler != 0 || *s.IOFehler != 2 {
		t.Fatalf("%+v", s)
	}
	if !*s.WurzelSchreibgeschuetzt {
		t.Fatal("Wurzel nicht als schreibgeschützt erkannt")
	}
	if s.SSD == nil || !s.SSD.Gesund || *s.SSD.VerschleissProzent != 7 || s.SSD.Geprueft == "" {
		t.Fatalf("SSD: %+v", s.SSD)
	}
	// nothing available: nothing guessed
	leer := Reader{SysRoot: t.TempDir(), ProcRoot: t.TempDir(), SmartPfad: "/nicht/da"}.Read()
	if leer.Drosselungen != nil || leer.SSD != nil || leer.WurzelSchreibgeschuetzt != nil {
		t.Fatalf("%+v", leer)
	}
}

func TestSmartATA(t *testing.T) {
	s := Smart([]byte(`{"smart_status":{"passed":false},"ata_smart_attributes":{"table":[
		{"id":5,"value":100,"raw":{"value":4}},{"id":231,"value":85,"raw":{"value":85}},
		{"id":197,"value":100,"raw":{"value":1}}]}}`))
	if s == nil || s.Gesund || *s.VerschleissProzent != 15 || *s.Medienfehler != 5 {
		t.Fatalf("%+v", s)
	}
	if Smart([]byte(`{"device":{}}`)) != nil {
		t.Fatal("ohne Status kein Ergebnis")
	}
}

func TestSecureBoot(t *testing.T) {
	root := t.TempDir()
	r := Reader{SysRoot: root, ProcRoot: root}
	if r.Read().SecureBoot != "" {
		t.Fatal("ohne UEFI-Variablen: leer")
	}
	dir := filepath.Join(root, "firmware/efi/efivars")
	_ = os.MkdirAll(dir, 0o755)
	// the file names are fixed by the UEFI specification (EFI_GLOBAL_VARIABLE), not by our
	// constant: a wrong GUID made the agent report nothing (fixed in 0.116.1)
	setze := func(name string, wert byte) {
		_ = os.WriteFile(filepath.Join(dir, name+"-8be4df61-93ca-11d2-aa0d-00e098032b8c"),
			[]byte{6, 0, 0, 0, wert}, 0o644)
	}
	setze("SecureBoot", 1)
	setze("SetupMode", 0)
	if got := r.Read().SecureBoot; got != "an" {
		t.Fatalf("an: %q", got)
	}
	setze("SecureBoot", 0)
	if got := r.Read().SecureBoot; got != "aus" {
		t.Fatalf("aus: %q", got)
	}
	setze("SetupMode", 1)
	if got := r.Read().SecureBoot; got != "setup" {
		t.Fatalf("setup: %q", got)
	}
}

func TestDaten(t *testing.T) {
	dir := t.TempDir()
	pfad := filepath.Join(dir, "daten.json")
	r := Reader{SysRoot: dir, ProcRoot: dir, SmartPfad: "/nicht/da", DatenPfad: pfad}
	if r.Read().Daten != nil {
		t.Fatal("ohne Datei: Zustand erfunden")
	}
	if err := os.WriteFile(pfad, []byte(`{"verschluesselt":false,"grund":"secure-boot-aus"}`), 0o644); err != nil {
		t.Fatal(err)
	}
	d := r.Read().Daten
	if d == nil || d.Verschluesselt || d.Grund != "secure-boot-aus" {
		t.Fatalf("Zustand: %+v", d)
	}
	if err := os.WriteFile(pfad, []byte(`kaputt`), 0o644); err != nil {
		t.Fatal(err)
	}
	if r.Read().Daten != nil {
		t.Fatal("kaputte Datei angenommen")
	}
}

func TestDatenText(t *testing.T) {
	var keiner *Daten
	for _, c := range []struct {
		d    *Daten
		want string
	}{
		{keiner, "unbekannt"},
		{&Daten{Verschluesselt: true}, "verschlüsselt (TPM, Secure Boot)"},
		{&Daten{Verschluesselt: true, Grund: "neu-angelegt"}, "neu angelegt"},
		{&Daten{Grund: "vor-0.123"}, "mit dem Stick neu installieren"},
		{&Daten{Grund: "kein-tpm"}, "kein TPM 2.0"},
		{&Daten{Grund: "secure-boot-aus"}, "nicht verschlüsselt (Secure Boot aus)"},
		{&Daten{Grund: "fehler: Dateisystem fehlerhaft (e2fsck)"}, "Fehler: Dateisystem fehlerhaft"},
	} {
		if got := c.d.Text(); !strings.Contains(got, c.want) {
			t.Errorf("%+v: %q", c.d, got)
		}
	}
}
