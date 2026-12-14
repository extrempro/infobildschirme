package update

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestSecureBootMenu(t *testing.T) {
	f := newFake(t, "infobildschirme-system-0.9.0", "infobildschirme-player_0.10.1.efi")
	ziel := filepath.Join(f.esp, "loader", "loader.conf")

	// Missing (devices installed before 0.100.0): written.
	changed, err := f.SecureBootMenu(context.Background())
	must(t, err)
	if !changed {
		t.Fatal("loader.conf nicht geschrieben")
	}
	got, err := os.ReadFile(ziel)
	must(t, err)
	if string(got) != LoaderConf || !strings.Contains(string(got), "\neditor no\n") {
		t.Fatalf("loader.conf: %q", got)
	}
	if f.calls[0] != "mount /dev/disk/by-partuuid/0a1b2c3d-0000-0000-0000-000000000001" || f.calls[len(f.calls)-1] != "umount" {
		t.Fatalf("Aufrufe: %v", f.calls)
	}

	// Unchanged: nothing written.
	changed, err = f.SecureBootMenu(context.Background())
	must(t, err)
	if changed {
		t.Fatal("unveränderte loader.conf neu geschrieben")
	}

	// Changed by someone (editor on again): restored.
	must(t, os.WriteFile(ziel, []byte("timeout 5\neditor yes\n"), 0o600))
	changed, err = f.SecureBootMenu(context.Background())
	must(t, err)
	got, _ = os.ReadFile(ziel)
	if !changed || string(got) != LoaderConf {
		t.Fatalf("nicht wiederhergestellt: %q", got)
	}
	if _, err := os.Stat(filepath.Join(f.esp, "loader", ".loader.conf.tmp")); !os.IsNotExist(err) {
		t.Fatal("Zwischendatei liegt noch da")
	}
}

func TestSecureBootMenuWithoutSystemdBoot(t *testing.T) {
	f := newFake(t, "infobildschirme-system-0.9.0", "infobildschirme-player_0.10.1.efi")
	must(t, os.Remove(filepath.Join(f.EFIVars, "LoaderDevicePartUUID-"+loaderGUID)))
	if _, err := f.SecureBootMenu(context.Background()); err == nil {
		t.Fatal("ohne Startpartition kein Fehler")
	}
}

// The image brings the same file for new devices.
func TestLoaderConfLikeImage(t *testing.T) {
	b, err := os.ReadFile("../../../os-image/dateien/efi/loader/loader.conf")
	must(t, err)
	if string(b) != LoaderConf {
		t.Fatalf("os-image/dateien/efi/loader/loader.conf weicht von LoaderConf ab:\n%s", b)
	}
}
