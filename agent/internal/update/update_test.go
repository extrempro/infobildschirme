package update

import (
	"bytes"
	"context"
	"crypto/sha256"
	"crypto/x509"
	"encoding/hex"
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
	"unicode/utf16"

	"github.com/extrempro/infobildschirme/agent/internal/manifest"
	"github.com/extrempro/infobildschirme/agent/internal/testca"
)

func sum(b []byte) string {
	s := sha256.Sum256(b)
	return hex.EncodeToString(s[:])
}

var (
	systemData = bytes.Repeat([]byte("system-"), 1000)
	kernelData = []byte("neuer-kernel")
)

// writePackage builds a package folder; system.raw.zst holds the image uncompressed
// (the tests unpack with a copy).
func writePackage(t *testing.T, signer *testca.Signer, change func(*Inhalt)) string {
	t.Helper()
	dir := t.TempDir()
	in := Inhalt{
		Art: Art, Version: "0.11.0",
		System: System{
			Datei:          Datei{Datei: SystemFile, SHA256: sum(systemData), Groesse: int64(len(systemData))},
			EntpacktSHA256: sum(systemData), EntpacktGroesse: int64(len(systemData)),
		},
		Kernel: Datei{Datei: KernelFile, SHA256: sum(kernelData), Groesse: int64(len(kernelData))},
	}
	if change != nil {
		change(&in)
	}
	text, _ := json.Marshal(in)
	writeEnvelope(t, dir, signer, string(text))
	must(t, os.WriteFile(filepath.Join(dir, SystemFile), systemData, 0o644))
	must(t, os.WriteFile(filepath.Join(dir, KernelFile), kernelData, 0o644))
	return dir
}

func writeEnvelope(t *testing.T, dir string, signer *testca.Signer, inhalt string) {
	t.Helper()
	version, sig := signer.Sign(inhalt)
	env, _ := json.Marshal(manifest.Envelope{
		Version: version, ErstelltAm: "2026-12-09T00:00:00Z", Inhalt: inhalt, Signatur: sig, Zertifikat: signer.Chain,
	})
	must(t, os.WriteFile(filepath.Join(dir, EnvelopeFile), env, 0o644))
}

func must(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}

func TestLoad(t *testing.T) {
	ca := testca.New("Test")
	signer := ca.ManifestSigner(x509.ExtKeyUsageCodeSigning)
	now := time.Now()

	in, err := Load(writePackage(t, signer, nil), ca.RootPool(), now)
	if err != nil {
		t.Fatal(err)
	}
	if in.Version != "0.11.0" || in.System.EntpacktGroesse != int64(len(systemData)) {
		t.Fatalf("Inhalt: %+v", in)
	}

	cases := map[string]func(t *testing.T) (string, *x509.CertPool){
		"andere Wurzel": func(t *testing.T) (string, *x509.CertPool) {
			return writePackage(t, signer, nil), testca.New("Fremd").RootPool()
		},
		"ohne codeSigning": func(t *testing.T) (string, *x509.CertPool) {
			return writePackage(t, ca.ManifestSigner(x509.ExtKeyUsageServerAuth), nil), ca.RootPool()
		},
		"Manifest statt Update": func(t *testing.T) (string, *x509.CertPool) {
			dir := writePackage(t, signer, nil)
			writeEnvelope(t, dir, signer, `{"schema":1,"bildschirm":{},"playlists":[],"dateien":[]}`)
			return dir, ca.RootPool()
		},
		"unbekanntes Feld": func(t *testing.T) (string, *x509.CertPool) {
			dir := writePackage(t, signer, nil)
			writeEnvelope(t, dir, signer, `{"art":"infobildschirme-update","version":"1","befehl":"x"}`)
			return dir, ca.RootPool()
		},
		"Version mit Schrägstrich": func(t *testing.T) (string, *x509.CertPool) {
			return writePackage(t, signer, func(in *Inhalt) { in.Version = "../1" }), ca.RootPool()
		},
		"Version zu lang": func(t *testing.T) (string, *x509.CertPool) {
			return writePackage(t, signer, func(in *Inhalt) { in.Version = "1.2.3-sehr-lang" }), ca.RootPool()
		},
		"anderer Dateiname": func(t *testing.T) (string, *x509.CertPool) {
			return writePackage(t, signer, func(in *Inhalt) { in.Kernel.Datei = "../../etc/shadow" }), ca.RootPool()
		},
		"Kernel verändert": func(t *testing.T) (string, *x509.CertPool) {
			dir := writePackage(t, signer, nil)
			must(t, os.WriteFile(filepath.Join(dir, KernelFile), []byte("boese-kernel!"), 0o644))
			return dir, ca.RootPool()
		},
		"System zu kurz": func(t *testing.T) (string, *x509.CertPool) {
			dir := writePackage(t, signer, nil)
			must(t, os.WriteFile(filepath.Join(dir, SystemFile), systemData[:10], 0o644))
			return dir, ca.RootPool()
		},
		"Verweis statt Datei": func(t *testing.T) (string, *x509.CertPool) {
			dir := writePackage(t, signer, nil)
			other := filepath.Join(t.TempDir(), "kernel")
			must(t, os.WriteFile(other, kernelData, 0o644))
			must(t, os.Remove(filepath.Join(dir, KernelFile)))
			must(t, os.Symlink(other, filepath.Join(dir, KernelFile)))
			return dir, ca.RootPool()
		},
		"Signatur fremd": func(t *testing.T) (string, *x509.CertPool) {
			dir := writePackage(t, signer, nil)
			data, _ := os.ReadFile(filepath.Join(dir, EnvelopeFile))
			data = bytes.Replace(data, []byte(`0.11.0`), []byte(`0.12.0`), 1)
			must(t, os.WriteFile(filepath.Join(dir, EnvelopeFile), data, 0o644))
			return dir, ca.RootPool()
		},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			dir, roots := c(t)
			if _, err := Load(dir, roots, now); err == nil {
				t.Fatal("Paket angenommen")
			}
		})
	}
}

func TestEntryID(t *testing.T) {
	for file, want := range map[string]struct {
		id       string
		counting bool
	}{
		"infobildschirme-player_0.10.1.efi":     {"infobildschirme-player_0.10.1.efi", false},
		"infobildschirme-player_0.11.0+3.efi":   {"infobildschirme-player_0.11.0.efi", true},
		"infobildschirme-player_0.11.0+2-1.EFI": {"infobildschirme-player_0.11.0.efi", true},
		"readme.txt":                            {"", false},
	} {
		id, counting := EntryID(file)
		if id != want.id || counting != want.counting {
			t.Errorf("%s: %q %v", file, id, counting)
		}
	}
	if KernelName("0.11.0") != "infobildschirme-player_0.11.0+3.efi" {
		t.Error(KernelName("0.11.0"))
	}
}

// fakeDevice is a disk with ESP, system A (active), system B and /var in temp folders.
type fakeDevice struct {
	*Device
	root, esp string
	labels    map[string]string
	calls     []string
}

func makedev(major, minor uint64) uint64 {
	return minor&0xff | (major&0xfff)<<8 | (minor&^0xff)<<12 | (major&^0xfff)<<32
}

func efiValue(s string) []byte {
	b := []byte{7, 0, 0, 0}
	for _, c := range utf16.Encode([]rune(s)) {
		b = append(b, byte(c), byte(c>>8))
	}
	return append(b, 0, 0)
}

func newFake(t *testing.T, labelB string, kernels ...string) *fakeDevice {
	t.Helper()
	root := t.TempDir()
	f := &fakeDevice{root: root, esp: filepath.Join(root, "esp"), labels: map[string]string{}}
	parts := []struct {
		name, label string
		sectors     int
	}{
		{"mmcblk0p1", "esp", 100},
		{"mmcblk0p2", "infobildschirme-system-0.10.1", 100},
		{"mmcblk0p3", labelB, 100},
		{"mmcblk0p4", "infobildschirme-var", 100},
	}
	must(t, os.MkdirAll(filepath.Join(root, "sys/class/block"), 0o755))
	must(t, os.MkdirAll(filepath.Join(root, "dev"), 0o755))
	for i, p := range parts {
		dir := filepath.Join(root, "sys/block/mmcblk0", p.name)
		must(t, os.MkdirAll(dir, 0o755))
		uevent := "MAJOR=179\nMINOR=" + string(rune('0'+i+1)) + "\nDEVNAME=" + p.name +
			"\nDEVTYPE=partition\nPARTN=" + string(rune('0'+i+1)) + "\nPARTNAME=" + p.label + "\n"
		must(t, os.WriteFile(filepath.Join(dir, "uevent"), []byte(uevent), 0o644))
		must(t, os.WriteFile(filepath.Join(dir, "size"), []byte("100\n"), 0o644))
		must(t, os.Symlink("../../block/mmcblk0/"+p.name, filepath.Join(root, "sys/class/block", p.name)))
		must(t, os.WriteFile(filepath.Join(root, "dev", p.name), bytes.Repeat([]byte{0xee}, p.sectors*512), 0o644))
		f.labels[p.name] = p.label
	}
	// The whole disk is listed too, but is no partition.
	must(t, os.WriteFile(filepath.Join(root, "sys/block/mmcblk0/uevent"), []byte("DEVTYPE=disk\n"), 0o644))
	must(t, os.Symlink("../../block/mmcblk0", filepath.Join(root, "sys/class/block/mmcblk0")))

	efivars := filepath.Join(root, "efivars")
	must(t, os.MkdirAll(efivars, 0o755))
	must(t, os.WriteFile(filepath.Join(efivars, "LoaderDevicePartUUID-"+loaderGUID), efiValue("0A1B2C3D-0000-0000-0000-000000000001"), 0o644))
	must(t, os.WriteFile(filepath.Join(efivars, "LoaderEntrySelected-"+loaderGUID), efiValue("infobildschirme-player_0.10.1.efi"), 0o644))
	must(t, os.MkdirAll(filepath.Join(f.esp, "EFI/Linux"), 0o755))
	for _, k := range kernels {
		must(t, os.WriteFile(filepath.Join(f.esp, "EFI/Linux", k), []byte(k), 0o644))
	}

	f.Device = &Device{
		Sys: filepath.Join(root, "sys"), Dev: filepath.Join(root, "dev"), EFIVars: efivars,
		RootDev: func() (uint64, error) { return makedev(179, 2), nil },
		Run: func(_ context.Context, name string, args ...string) error {
			f.calls = append(f.calls, name+" "+strings.Join(args, " "))
			if name == "sfdisk" {
				f.labels["mmcblk0p"+args[len(args)-2]] = args[len(args)-1]
			}
			return nil
		},
		Unpack: func(_ context.Context, src *os.File) (io.ReadCloser, func() error, error) {
			return io.NopCloser(src), func() error { return nil }, nil
		},
		MountESP: func(_ context.Context, dev string) (string, func() error, error) {
			f.calls = append(f.calls, "mount "+strings.TrimPrefix(dev, root))
			return f.esp, func() error { f.calls = append(f.calls, "umount"); return nil }, nil
		},
		Log: t.Logf,
	}
	return f
}

func (f *fakeDevice) kernels(t *testing.T) []string {
	t.Helper()
	entries, err := os.ReadDir(filepath.Join(f.esp, "EFI/Linux"))
	must(t, err)
	var names []string
	for _, e := range entries {
		names = append(names, e.Name())
	}
	return names
}

func checked(t *testing.T) (string, *Inhalt) {
	t.Helper()
	ca := testca.New("Test")
	dir := writePackage(t, ca.ManifestSigner(x509.ExtKeyUsageCodeSigning), nil)
	in, err := Load(dir, ca.RootPool(), time.Now())
	must(t, err)
	return dir, in
}

func TestInstall(t *testing.T) {
	dir, in := checked(t)
	f := newFake(t, "infobildschirme-system-0.9.0",
		"infobildschirme-player_0.10.1.efi", "infobildschirme-player_0.9.0.efi")
	must(t, f.Install(context.Background(), dir, in))

	want := []string{
		"mount /dev/disk/by-partuuid/0a1b2c3d-0000-0000-0000-000000000001",
		"sfdisk --no-reread --no-tell-kernel --part-label " + f.Dev + "/mmcblk0 3 _empty",
		"sfdisk --no-reread --no-tell-kernel --part-label " + f.Dev + "/mmcblk0 3 infobildschirme-system-0.11.0",
		"umount",
	}
	if !reflect.DeepEqual(f.calls, want) {
		t.Fatalf("Aufrufe:\n%s", strings.Join(f.calls, "\n"))
	}
	if got := f.kernels(t); !reflect.DeepEqual(got, []string{"infobildschirme-player_0.10.1.efi", "infobildschirme-player_0.11.0+3.efi"}) {
		t.Fatalf("Kernel-Pakete: %v", got)
	}
	k, _ := os.ReadFile(filepath.Join(f.esp, "EFI/Linux/infobildschirme-player_0.11.0+3.efi"))
	if !bytes.Equal(k, kernelData) {
		t.Fatal("Kernel-Paket falsch kopiert")
	}
	b, _ := os.ReadFile(filepath.Join(f.Dev, "mmcblk0p3"))
	if !bytes.Equal(b[:len(systemData)], systemData) || len(b) != 100*512 {
		t.Fatal("System nicht in Partition B geschrieben")
	}
	a, _ := os.ReadFile(filepath.Join(f.Dev, "mmcblk0p2"))
	if a[0] != 0xee {
		t.Fatal("laufende Partition verändert")
	}
}

func TestInstallFromEmpty(t *testing.T) {
	dir, in := checked(t)
	f := newFake(t, EmptyLabel, "infobildschirme-player_0.10.1.efi")
	must(t, f.Install(context.Background(), dir, in))
	if f.labels["mmcblk0p3"] != "infobildschirme-system-0.11.0" || f.labels["mmcblk0p2"] != "infobildschirme-system-0.10.1" {
		t.Fatalf("Namen: %v", f.labels)
	}
}

func TestInstallRefuses(t *testing.T) {
	cases := map[string]struct {
		labelB  string
		kernels []string
		change  func(f *fakeDevice, in *Inhalt)
		msg     string
	}{
		"laufende Version unbestätigt": {
			labelB: EmptyLabel, kernels: []string{"infobildschirme-player_0.10.1+2-1.efi"},
			msg: "noch nicht bestätigt",
		},
		"gleiche Version": {
			labelB: EmptyLabel, kernels: []string{"infobildschirme-player_0.10.1.efi"},
			change: func(_ *fakeDevice, in *Inhalt) { in.Version = "0.10.1" },
			msg:    "läuft bereits",
		},
		"keine freie Partition": {
			labelB: "andere-partition", kernels: []string{"infobildschirme-player_0.10.1.efi"},
			msg: "nicht eindeutig",
		},
		"Image zu groß": {
			labelB: EmptyLabel, kernels: []string{"infobildschirme-player_0.10.1.efi"},
			change: func(_ *fakeDevice, in *Inhalt) { in.System.EntpacktGroesse = 100*512 + 1 },
			msg:    "größer als",
		},
		"nicht von A/B gestartet": {
			labelB: EmptyLabel, kernels: []string{"infobildschirme-player_0.10.1.efi"},
			change: func(f *fakeDevice, _ *Inhalt) {
				f.RootDev = func() (uint64, error) { return makedev(179, 4), nil }
			},
			msg: "Installations-Stick",
		},
		"laufendes Kernel-Paket fehlt": {
			labelB: EmptyLabel, kernels: []string{"anderes.efi"},
			msg: "nicht gefunden",
		},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			dir, in := checked(t)
			f := newFake(t, c.labelB, c.kernels...)
			if c.change != nil {
				c.change(f, in)
			}
			before := f.kernels(t)
			err := f.Install(context.Background(), dir, in)
			if err == nil || !strings.Contains(err.Error(), c.msg) {
				t.Fatalf("Fehler: %v", err)
			}
			for _, call := range f.calls {
				if strings.HasPrefix(call, "sfdisk") {
					t.Fatal("Partition umbenannt")
				}
			}
			if !reflect.DeepEqual(f.kernels(t), before) {
				t.Fatal("Bootmenü verändert")
			}
		})
	}
}

func TestInstallBadImageLeavesSlotEmpty(t *testing.T) {
	dir, in := checked(t)
	f := newFake(t, "infobildschirme-system-0.9.0",
		"infobildschirme-player_0.10.1.efi", "infobildschirme-player_0.9.0.efi")
	// The unpacked image differs from the signed checksum.
	f.Unpack = func(_ context.Context, _ *os.File) (io.ReadCloser, func() error, error) {
		return io.NopCloser(bytes.NewReader(bytes.Repeat([]byte("x"), len(systemData)))), func() error { return nil }, nil
	}
	if err := f.Install(context.Background(), dir, in); err == nil {
		t.Fatal("falsches Image angenommen")
	}
	if f.labels["mmcblk0p3"] != EmptyLabel {
		t.Fatalf("Partition B heißt %q", f.labels["mmcblk0p3"])
	}
	if got := f.kernels(t); !reflect.DeepEqual(got, []string{"infobildschirme-player_0.10.1.efi"}) {
		t.Fatalf("Kernel-Pakete: %v", got)
	}
	if f.calls[len(f.calls)-1] != "umount" {
		t.Fatal("Startpartition nicht ausgehängt")
	}
}

func TestRunOnlyFixedPrograms(t *testing.T) {
	err := run(context.Background(), "sh", "-c", "true")
	if err == nil || !strings.Contains(err.Error(), "nicht vorgesehen") {
		t.Fatalf("Fehler: %v", err)
	}
}
