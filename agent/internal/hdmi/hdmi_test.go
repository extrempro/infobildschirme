package hdmi

import (
	"os"
	"path/filepath"
	"testing"
)

func edidMit(name string) []byte {
	e := make([]byte, 128)
	d := e[72:90]
	d[3] = 0xFC
	copy(d[5:], []byte(name+"\n     "))
	return e
}

func TestRead(t *testing.T) {
	root := t.TempDir()
	if Read(root) != nil {
		t.Fatal("ohne DRM kein Stand")
	}
	a := filepath.Join(root, "class/drm/card0-HDMI-A-1")
	b := filepath.Join(root, "class/drm/card0-HDMI-A-2")
	for _, d := range []string{a, b} {
		if err := os.MkdirAll(d, 0o755); err != nil {
			t.Fatal(err)
		}
	}
	_ = os.WriteFile(filepath.Join(a, "status"), []byte("disconnected\n"), 0o644)
	_ = os.WriteFile(filepath.Join(b, "status"), []byte("disconnected\n"), 0o644)
	if s := Read(root); s == nil || s.Verbunden {
		t.Fatalf("getrennt = %+v", s)
	}
	_ = os.WriteFile(filepath.Join(b, "status"), []byte("connected\n"), 0o644)
	_ = os.WriteFile(filepath.Join(b, "edid"), edidMit("Display X"), 0o644)
	_ = os.WriteFile(filepath.Join(b, "modes"), []byte("1920x1080\n1280x720\n"), 0o644)
	s := Read(root)
	if s == nil || !s.Verbunden || s.Modell != "Display X" || s.Modus != "1920x1080" {
		t.Fatalf("verbunden = %+v", s)
	}
}

func TestModellOhneName(t *testing.T) {
	if Modell(make([]byte, 128)) != "" || Modell([]byte{1, 2}) != "" {
		t.Fatal("ohne Name leer")
	}
}

func TestAngeschlossen(t *testing.T) {
	root := t.TempDir()
	if !Angeschlossen(root) {
		t.Fatal("ohne DRM: nichts zurückhalten")
	}
	status := func(name, s string) {
		d := filepath.Join(root, "class/drm", name)
		if err := os.MkdirAll(d, 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(d, "status"), []byte(s+"\n"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	status("card0-HDMI-A-1", "disconnected")
	status("card0-DP-1", "disconnected")
	status("card0-Writeback-1", "connected")
	if Angeschlossen(root) {
		t.Error("nur Writeback verbunden: kein Display")
	}
	status("card0-DP-1", "connected")
	if !Angeschlossen(root) {
		t.Error("DisplayPort verbunden: Display da")
	}
}
