package update

import (
	"bufio"
	"context"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"syscall"
	"unicode/utf16"
)

// Names of the system partitions (os-image/repart): the active one carries its version,
// the free one is "_empty" or the previous version.
const (
	SystemPrefix = "infobildschirme-system-"
	EmptyLabel   = "_empty"
	// KernelPrefix names the kernel packages this updater installs in EFI/Linux.
	KernelPrefix = "infobildschirme-player_"
	// Tries is the number of boot attempts of a new version before systemd-boot goes back.
	Tries = 3
)

const loaderGUID = "4a67b082-0a4c-41cf-b6c7-440b29bb8c4f"

// blkflsbuf is the ioctl BLKFLSBUF: drops the page cache of a block device, so the check
// reads from the disk, not from memory.
const blkflsbuf = 0x1261

// Device is the player as the updater sees it; the defaults (Standard) use the real
// system, tests replace paths and programs.
type Device struct {
	// Sys and Dev are the roots of /sys and /dev; EFIVars is /sys/firmware/efi/efivars.
	Sys, Dev, EFIVars string
	// RootDev is the device number of the file system at /.
	RootDev func() (uint64, error)
	// Run runs a fixed program (sfdisk, mount, umount).
	Run func(ctx context.Context, name string, args ...string) error
	// Unpack decompresses the system image (zstd).
	Unpack func(ctx context.Context, f *os.File) (io.ReadCloser, func() error, error)
	// MountESP mounts the boot partition and returns the mount point and the unmount.
	MountESP func(ctx context.Context, dev string) (string, func() error, error)
	Log      func(format string, args ...any)
}

// Standard returns the real device; runDir is the private runtime directory of the unit.
func Standard(runDir string) *Device {
	d := &Device{
		Sys: "/sys", Dev: "/dev", EFIVars: "/sys/firmware/efi/efivars",
		RootDev: func() (uint64, error) {
			var st syscall.Stat_t
			if err := syscall.Stat("/", &st); err != nil {
				return 0, err
			}
			return st.Dev, nil
		},
		Run: run,
		Unpack: func(ctx context.Context, f *os.File) (io.ReadCloser, func() error, error) {
			cmd := exec.CommandContext(ctx, "zstd", "-dcq")
			cmd.Stdin = f
			out, err := cmd.StdoutPipe()
			if err != nil {
				return nil, nil, err
			}
			if err := cmd.Start(); err != nil {
				return nil, nil, err
			}
			return out, cmd.Wait, nil
		},
		Log: func(string, ...any) {},
	}
	d.MountESP = func(ctx context.Context, dev string) (string, func() error, error) {
		dir := filepath.Join(runDir, "esp")
		if err := os.MkdirAll(dir, 0o700); err != nil {
			return "", nil, err
		}
		if err := d.Run(ctx, "mount", "-t", "vfat", "-o", "rw,nosuid,nodev,noexec,umask=0077", dev, dir); err != nil {
			return "", nil, err
		}
		return dir, func() error { return d.Run(context.Background(), "umount", dir) }, nil
	}
	return d
}

// run starts one of the fixed programs of the updater; anything else is refused.
func run(ctx context.Context, name string, args ...string) error {
	var cmd *exec.Cmd
	switch name {
	case "sfdisk":
		cmd = exec.CommandContext(ctx, "sfdisk", args...)
	case "mount":
		cmd = exec.CommandContext(ctx, "mount", args...)
	case "umount":
		cmd = exec.CommandContext(ctx, "umount", args...)
	default:
		return fmt.Errorf("Programm %s ist nicht vorgesehen", name)
	}
	out, err := cmd.CombinedOutput()
	if err != nil {
		return fmt.Errorf("%s: %w: %s", name, err, strings.TrimSpace(string(out)))
	}
	return nil
}

type partition struct {
	name, disk, label string
	num               int
	major, minor      uint64
	bytes             int64
}

func devMajor(dev uint64) uint64 { return (dev>>8)&0xfff | (dev>>32)&^0xfff }
func devMinor(dev uint64) uint64 { return dev&0xff | (dev>>12)&^0xff }

func readUevent(path string) (map[string]string, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	m := map[string]string{}
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		if k, v, ok := strings.Cut(sc.Text(), "="); ok {
			m[k] = v
		}
	}
	return m, sc.Err()
}

// partitions lists all partitions from /sys/class/block.
func (d *Device) partitions() ([]partition, error) {
	class := filepath.Join(d.Sys, "class", "block")
	entries, err := os.ReadDir(class)
	if err != nil {
		return nil, err
	}
	var parts []partition
	for _, e := range entries {
		u, err := readUevent(filepath.Join(class, e.Name(), "uevent"))
		if err != nil || u["DEVTYPE"] != "partition" {
			continue
		}
		real, err := filepath.EvalSymlinks(filepath.Join(class, e.Name()))
		if err != nil {
			return nil, err
		}
		num, _ := strconv.Atoi(u["PARTN"])
		major, _ := strconv.ParseUint(u["MAJOR"], 10, 32)
		minor, _ := strconv.ParseUint(u["MINOR"], 10, 32)
		size, err := os.ReadFile(filepath.Join(class, e.Name(), "size"))
		if err != nil {
			return nil, err
		}
		sectors, err := strconv.ParseInt(strings.TrimSpace(string(size)), 10, 64)
		if err != nil {
			return nil, err
		}
		parts = append(parts, partition{
			name: e.Name(), disk: filepath.Base(filepath.Dir(real)), label: u["PARTNAME"],
			num: num, major: major, minor: minor, bytes: sectors * 512,
		})
	}
	return parts, nil
}

// slots finds the partition the system runs from and the free one on the same disk.
func (d *Device) slots() (active, free partition, err error) {
	dev, err := d.RootDev()
	if err != nil {
		return active, free, err
	}
	parts, err := d.partitions()
	if err != nil {
		return active, free, fmt.Errorf("Partitionen nicht lesbar: %w", err)
	}
	found := false
	for _, p := range parts {
		if p.major == devMajor(dev) && p.minor == devMinor(dev) {
			active, found = p, true
		}
	}
	if !found || !strings.HasPrefix(active.label, SystemPrefix) {
		return active, free, errors.New("Das laufende System liegt nicht auf einer A/B-Systempartition (Gerät erst mit dem Installations-Stick umstellen)")
	}
	var candidates []partition
	for _, p := range parts {
		if p.disk != active.disk || p.name == active.name {
			continue
		}
		if p.label == EmptyLabel || strings.HasPrefix(p.label, SystemPrefix) {
			candidates = append(candidates, p)
		}
	}
	if len(candidates) != 1 {
		return active, free, fmt.Errorf("Freie Systempartition nicht eindeutig (%d gefunden)", len(candidates))
	}
	return active, candidates[0], nil
}

// efiVar reads a variable of systemd-boot (UTF-16 text after four bytes of attributes).
func (d *Device) efiVar(name string) (string, error) {
	b, err := os.ReadFile(filepath.Join(d.EFIVars, name+"-"+loaderGUID))
	if err != nil {
		return "", err
	}
	if len(b) < 4 || len(b)%2 != 0 {
		return "", fmt.Errorf("EFI-Variable %s nicht lesbar", name)
	}
	u := make([]uint16, 0, (len(b)-4)/2)
	for i := 4; i+1 < len(b); i += 2 {
		c := binary.LittleEndian.Uint16(b[i:])
		if c == 0 {
			break
		}
		u = append(u, c)
	}
	return string(utf16.Decode(u)), nil
}

// countRe splits the boot counter off a kernel package name: "name+2-1.efi" → "name".
var countRe = regexp.MustCompile(`^(.+?)(\+[0-9]+(-[0-9]+)?)?\.(?i:efi)$`)

// EntryID is the name systemd-boot uses for a kernel package file (without counter).
func EntryID(file string) (id string, counting bool) {
	m := countRe.FindStringSubmatch(file)
	if m == nil {
		return "", false
	}
	return m[1] + ".efi", m[2] != ""
}

// KernelName is the file name of a new version's kernel package with its boot attempts.
func KernelName(version string) string {
	return fmt.Sprintf("%s%s+%d.efi", KernelPrefix, version, Tries)
}

func (d *Device) setLabel(ctx context.Context, p partition, label string) error {
	return d.Run(ctx, "sfdisk", "--no-reread", "--no-tell-kernel", "--part-label",
		filepath.Join(d.Dev, p.disk), strconv.Itoa(p.num), label)
}

func flush(f *os.File) {
	// Not a block device in tests: ENOTTY, nothing to flush.
	_, _, _ = syscall.Syscall(syscall.SYS_IOCTL, f.Fd(), blkflsbuf, 0)
}

// writeSystem unpacks the image into the partition and reads it back from the disk.
func (d *Device) writeSystem(ctx context.Context, dir string, p partition, s System) error {
	src, err := openFile(filepath.Join(dir, s.Datei.Datei))
	if err != nil {
		return err
	}
	defer src.Close()
	path := filepath.Join(d.Dev, p.name)
	// O_EXCL: a block device that is mounted cannot be opened (EBUSY).
	dst, err := os.OpenFile(path, os.O_WRONLY|os.O_EXCL, 0)
	if err != nil {
		return fmt.Errorf("Partition %s nicht beschreibbar: %w", p.name, err)
	}
	r, wait, err := d.Unpack(ctx, src)
	if err != nil {
		dst.Close()
		return fmt.Errorf("Entpacken: %w", err)
	}
	h := sha256.New()
	n, err := io.Copy(io.MultiWriter(dst, h), io.LimitReader(r, s.EntpacktGroesse+1))
	r.Close()
	werr := wait()
	if err == nil {
		err = dst.Sync()
	}
	flush(dst)
	if cerr := dst.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		return fmt.Errorf("Schreiben: %w", err)
	}
	if werr != nil {
		return fmt.Errorf("Entpacken: %w", werr)
	}
	if n != s.EntpacktGroesse || hex.EncodeToString(h.Sum(nil)) != s.EntpacktSHA256 {
		return errors.New("Entpacktes Image passt nicht zur Signatur")
	}
	check, err := os.Open(path)
	if err != nil {
		return err
	}
	defer check.Close()
	flush(check)
	sum, err := hashReader(io.LimitReader(check, s.EntpacktGroesse), s.EntpacktGroesse)
	if err != nil {
		return fmt.Errorf("Prüfen: %w", err)
	}
	if sum != s.EntpacktSHA256 {
		return errors.New("Prüfsumme der geschriebenen Partition stimmt nicht")
	}
	return nil
}

// installKernel copies the kernel package into EFI/Linux, checks the copy and only then
// gives it its name.
func installKernel(dir, linux string, k Datei, name string) error {
	src, err := openFile(filepath.Join(dir, k.Datei))
	if err != nil {
		return err
	}
	defer src.Close()
	tmp := filepath.Join(linux, ".infobildschirme-update.tmp")
	dst, err := os.OpenFile(tmp, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0o600)
	if err != nil {
		return err
	}
	h := sha256.New()
	n, err := io.Copy(io.MultiWriter(dst, h), io.LimitReader(src, k.Groesse+1))
	if err == nil {
		err = dst.Sync()
	}
	if cerr := dst.Close(); err == nil {
		err = cerr
	}
	if err == nil && (n != k.Groesse || hex.EncodeToString(h.Sum(nil)) != k.SHA256) {
		err = errors.New("Kernel-Paket passt nicht zur Signatur")
	}
	if err != nil {
		os.Remove(tmp)
		return err
	}
	if err := os.Rename(tmp, filepath.Join(linux, name)); err != nil {
		os.Remove(tmp)
		return err
	}
	if df, err := os.Open(linux); err == nil {
		_ = df.Sync()
		df.Close()
	}
	return nil
}

// Install writes a checked package (Load) into the free system partition and puts its
// kernel package with three boot attempts into the boot menu. The running system is
// never touched; the caller reboots afterwards.
func (d *Device) Install(ctx context.Context, dir string, in *Inhalt) (err error) {
	active, free, err := d.slots()
	if err != nil {
		return err
	}
	if active.label == SystemPrefix+in.Version {
		return fmt.Errorf("Version %s läuft bereits", in.Version)
	}
	if in.System.EntpacktGroesse > free.bytes {
		return fmt.Errorf("Image (%d Bytes) ist größer als die freie Partition (%d Bytes)", in.System.EntpacktGroesse, free.bytes)
	}

	uuid, err := d.efiVar("LoaderDevicePartUUID")
	if err != nil || uuid == "" {
		return errors.New("Startpartition unbekannt (kein systemd-boot?)")
	}
	selected, err := d.efiVar("LoaderEntrySelected")
	if err != nil || selected == "" {
		return errors.New("Laufendes Kernel-Paket unbekannt (kein systemd-boot?)")
	}
	esp, unmount, err := d.MountESP(ctx, filepath.Join(d.Dev, "disk", "by-partuuid", strings.ToLower(uuid)))
	if err != nil {
		return fmt.Errorf("Startpartition nicht eingehängt: %w", err)
	}
	defer func() {
		if uerr := unmount(); uerr != nil && err == nil {
			err = fmt.Errorf("Startpartition nicht ausgehängt: %w", uerr)
		}
	}()
	linux := filepath.Join(esp, "EFI", "Linux")
	entries, err := os.ReadDir(linux)
	if err != nil {
		return err
	}
	current := ""
	for _, e := range entries {
		if id, counting := EntryID(e.Name()); id != "" && strings.EqualFold(id, selected) {
			if counting {
				return errors.New("Die laufende Version ist noch nicht bestätigt (Gesundheitsprüfung nach dem letzten Update läuft)")
			}
			current = e.Name()
		}
	}
	if current == "" {
		return fmt.Errorf("Laufendes Kernel-Paket %s nicht gefunden", selected)
	}

	// From here on the free slot is rebuilt: first everything that could start it goes.
	d.Log("Update %s: schreibe in %s (bisher %s)", in.Version, free.name, free.label)
	for _, e := range entries {
		if e.Name() != current && !e.IsDir() {
			if err := os.Remove(filepath.Join(linux, e.Name())); err != nil {
				return err
			}
		}
	}
	if err := d.setLabel(ctx, free, EmptyLabel); err != nil {
		return err
	}
	if err := d.writeSystem(ctx, dir, free, in.System); err != nil {
		return err
	}
	if err := d.setLabel(ctx, free, SystemPrefix+in.Version); err != nil {
		return err
	}
	if err := installKernel(dir, linux, in.Kernel, KernelName(in.Version)); err != nil {
		return fmt.Errorf("Kernel-Paket: %w", err)
	}
	d.Log("Update %s eingespielt; startet nach dem Neustart mit %d Versuchen", in.Version, Tries)
	return nil
}
