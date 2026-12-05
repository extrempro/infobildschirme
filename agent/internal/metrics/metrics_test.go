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
