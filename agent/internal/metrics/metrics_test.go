package metrics

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

func write(t *testing.T, path, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
}

func TestRead(t *testing.T) {
	root := t.TempDir()
	write(t, filepath.Join(root, "sys/class/thermal/thermal_zone0/temp"), "41000\n")
	write(t, filepath.Join(root, "sys/class/thermal/thermal_zone1/temp"), "48500\n")
	write(t, filepath.Join(root, "sys/class/thermal/thermal_zone2/temp"), "kaputt\n")
	write(t, filepath.Join(root, "proc/uptime"), "3600.42 7000.00\n")
	write(t, filepath.Join(root, "proc/net/wireless"),
		"Inter-| sta-|   Quality        |   Discarded packets\n face | tus | link level noise |  nwid  crypt\n wlan0: 0000   55.  -55.  -256        0      0\n")
	v := Reader{SysRoot: filepath.Join(root, "sys"), ProcRoot: filepath.Join(root, "proc"), DataDir: root}.Read()
	if v.TemperaturC == nil || *v.TemperaturC != 48.5 {
		t.Errorf("Temperatur = %v", v.TemperaturC)
	}
	if v.LaufzeitS == nil || *v.LaufzeitS != 3600 {
		t.Errorf("Laufzeit = %v", v.LaufzeitS)
	}
	if v.SignalDBm == nil || *v.SignalDBm != -55 {
		t.Errorf("Signal = %v", v.SignalDBm)
	}
	if v.SpeicherBelegtProzent == nil || *v.SpeicherBelegtProzent < 0 || *v.SpeicherBelegtProzent > 100 {
		t.Errorf("Speicher = %v", v.SpeicherBelegtProzent)
	}
}

func TestReadWithoutSourcesOmitsFields(t *testing.T) {
	root := t.TempDir()
	v := Reader{SysRoot: filepath.Join(root, "sys"), ProcRoot: filepath.Join(root, "proc"), DataDir: filepath.Join(root, "fehlt")}.Read()
	raw, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	// The gateway accepts only known fields; nothing is sent as null.
	if string(raw) != "{}" {
		t.Fatalf("JSON = %s", raw)
	}
}

func TestReadMemoryCPUAndFreeStorage(t *testing.T) {
	root := t.TempDir()
	write(t, filepath.Join(root, "proc/meminfo"), "MemTotal:        4000000 kB\nMemFree:  100 kB\nMemAvailable:    1000000 kB\n")
	write(t, filepath.Join(root, "proc/loadavg"), "1.50 1.00 0.50 1/100 1234\n")
	write(t, filepath.Join(root, "proc/cpuinfo"), "processor\t: 0\nmodel name\t: x\n\nprocessor\t: 1\n\nprocessor\t: 2\n\nprocessor\t: 3\n")
	v := Reader{SysRoot: filepath.Join(root, "sys"), ProcRoot: filepath.Join(root, "proc"), DataDir: root}.Read()
	if v.RAMBelegtProzent == nil || *v.RAMBelegtProzent != 75 {
		t.Errorf("RAM = %v", v.RAMBelegtProzent)
	}
	if v.CPULastProzent == nil || *v.CPULastProzent != 38 {
		t.Errorf("CPU = %v", v.CPULastProzent)
	}
	// 4.000.000 kB = 3.906 MB; four CPUs
	if v.RAMGesamtMB == nil || *v.RAMGesamtMB != 3906 {
		t.Errorf("RAM gesamt = %v", v.RAMGesamtMB)
	}
	if v.CPUKerne == nil || *v.CPUKerne != 4 {
		t.Errorf("Kerne = %v", v.CPUKerne)
	}
	if v.SpeicherFreiGB == nil || *v.SpeicherFreiGB < 0 {
		t.Errorf("frei = %v", v.SpeicherFreiGB)
	}
	// overload is capped at 100 %
	write(t, filepath.Join(root, "proc/loadavg"), "9.00 1.00 0.50 1/100 1234\n")
	v = Reader{SysRoot: filepath.Join(root, "sys"), ProcRoot: filepath.Join(root, "proc"), DataDir: root}.Read()
	if *v.CPULastProzent != 100 {
		t.Errorf("CPU gekappt = %v", *v.CPULastProzent)
	}
}
