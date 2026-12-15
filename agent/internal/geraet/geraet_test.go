package geraet

import (
	"os"
	"path/filepath"
	"testing"
)

func schreibe(t *testing.T, pfad, inhalt string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(pfad), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(pfad, []byte(inhalt), 0o644); err != nil {
		t.Fatal(err)
	}
}

func TestLesen(t *testing.T) {
	root := t.TempDir()
	sys, proc := filepath.Join(root, "sys"), filepath.Join(root, "proc")
	dmi := filepath.Join(sys, "class/dmi/id")
	schreibe(t, filepath.Join(dmi, "sys_vendor"), "Hersteller A\n")
	schreibe(t, filepath.Join(dmi, "product_name"), "Mini-PC X\n")
	schreibe(t, filepath.Join(dmi, "product_version"), "To be filled by O.E.M.\n")
	schreibe(t, filepath.Join(dmi, "board_vendor"), "Hersteller A\n")
	schreibe(t, filepath.Join(dmi, "board_name"), "Board 1\n")
	schreibe(t, filepath.Join(dmi, "bios_version"), "1.07\n")
	schreibe(t, filepath.Join(dmi, "bios_date"), "03/14/2025\n")
	schreibe(t, filepath.Join(proc, "cpuinfo"), "processor\t: 0\nmodel name\t: Intel(R) Celeron(R) N5105 @ 2.00GHz\n")
	schreibe(t, filepath.Join(proc, "meminfo"), "MemTotal:        8000000 kB\n")
	schreibe(t, filepath.Join(sys, "block/sda/size"), "250069680\n")
	schreibe(t, filepath.Join(sys, "block/sda/removable"), "0\n")
	schreibe(t, filepath.Join(sys, "block/sdb/size"), "999999999999\n")
	schreibe(t, filepath.Join(sys, "block/sdb/removable"), "1\n")
	schreibe(t, filepath.Join(sys, "block/loop0/size"), "999999999999\n")

	a := Lesen(sys, proc)
	want := Angaben{Hersteller: "Hersteller A", Modell: "Mini-PC X", Board: "Hersteller A Board 1",
		BIOS: "1.07", BIOSDatum: "2025-03-14", CPU: "Intel Celeron N5105 @ 2.00GHz", RAMMB: 7812, SSDGB: 128}
	if a != want {
		t.Fatalf("\n got %+v\nwant %+v", a, want)
	}
}

func TestNurBoard(t *testing.T) {
	root := t.TempDir()
	dmi := filepath.Join(root, "class/dmi/id")
	schreibe(t, filepath.Join(dmi, "sys_vendor"), "System manufacturer\n")
	schreibe(t, filepath.Join(dmi, "product_name"), "Default string\n")
	schreibe(t, filepath.Join(dmi, "board_vendor"), "Hersteller B\n")
	schreibe(t, filepath.Join(dmi, "board_name"), "Board <2>\n")
	a := Lesen(root, root)
	if a.Hersteller != "Hersteller B" || a.Modell != "Board 2" {
		t.Fatalf("%+v", a)
	}
}

func TestSauber(t *testing.T) {
	for in, want := range map[string]string{
		"  A  B ": "A B", "none": "", "OEM": "", "x;y'z": "xyz", "123456789": "",
	} {
		if got := sauber(in, 10); got != want {
			t.Errorf("sauber(%q) = %q, want %q", in, got, want)
		}
	}
	if got := sauber("abcdefghijklmnop", 5); got != "abcde" {
		t.Errorf("Länge: %q", got)
	}
	if biosDatum("2025-01-01") != "" || biosDatum("1/2/2025") != "" {
		t.Error("ungültiges Datum durchgelassen")
	}
}

func TestName(t *testing.T) {
	for a, want := range map[Angaben]string{
		{Hersteller: "A", Modell: "X"}:   "A X",
		{Hersteller: "A", Modell: "A X"}: "A X",
		{Modell: "X"}:                    "X",
		{Hersteller: "A"}:                "A",
		{}:                               "",
	} {
		if got := a.Name(); got != want {
			t.Errorf("%+v: %q", a, got)
		}
	}
}
