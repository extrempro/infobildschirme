package update

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// LoaderConf is the setting of the boot menu (systemd-boot, spec 3.3): the menu stays hidden,
// and nobody at the keyboard may edit the kernel command line there – otherwise
// „systemd.debug-shell=1“ would give a root shell without a password. The same file comes
// with the image (os-image/dateien/efi/loader/loader.conf); SecureBootMenu brings it onto
// devices installed before.
const LoaderConf = `# Infobildschirme: Bootmenü verborgen, Kernel-Kommandozeile nicht änderbar (Spec 3.3).
# Wird beim Start von infobildschirme-bootmenue.service geprüft und wiederhergestellt.
timeout 0
editor no
auto-firmware no
# Secure Boot (Stufe 3a): Steht die Firmware im Setup-Modus, trägt systemd-boot die eigenen
# Schlüssel aus loader/keys/auto ein (nur bei signierten Images vorhanden).
secure-boot-enroll force
`

// SecureBootMenu writes LoaderConf into the boot partition if it is missing or differs.
// Reports whether it changed anything. Written to a temporary file first, so a power cut
// never leaves half a file.
func (d *Device) SecureBootMenu(ctx context.Context) (changed bool, err error) {
	uuid, err := d.efiVar("LoaderDevicePartUUID")
	if err != nil || uuid == "" {
		return false, errors.New("Startpartition unbekannt (kein systemd-boot?)")
	}
	esp, unmount, err := d.MountESP(ctx, filepath.Join(d.Dev, "disk", "by-partuuid", strings.ToLower(uuid)))
	if err != nil {
		return false, fmt.Errorf("Startpartition nicht eingehängt: %w", err)
	}
	defer func() {
		if uerr := unmount(); uerr != nil && err == nil {
			err = fmt.Errorf("Startpartition nicht ausgehängt: %w", uerr)
		}
	}()
	dir := filepath.Join(esp, "loader")
	ziel := filepath.Join(dir, "loader.conf")
	if alt, rerr := os.ReadFile(ziel); rerr == nil && bytes.Equal(alt, []byte(LoaderConf)) {
		return false, nil
	}
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return false, err
	}
	tmp := filepath.Join(dir, ".loader.conf.tmp")
	f, err := os.OpenFile(tmp, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0o600)
	if err != nil {
		return false, err
	}
	_, err = f.WriteString(LoaderConf)
	if err == nil {
		err = f.Sync()
	}
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err == nil {
		err = os.Rename(tmp, ziel)
	}
	if err != nil {
		os.Remove(tmp)
		return false, err
	}
	if df, derr := os.Open(dir); derr == nil {
		_ = df.Sync()
		df.Close()
	}
	return true, nil
}
