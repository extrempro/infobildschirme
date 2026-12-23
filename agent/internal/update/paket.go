// Package update checks image update packages and writes them into the free system
// partition (spec 6.6, A/B). A package is a folder with the system partition (zstd),
// the kernel package (UKI) and update.json: the envelope signed by the server, like the
// manifest, whose content lists both files with SHA-256 and size.
package update

import (
	"crypto/sha256"
	"crypto/x509"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"syscall"
	"time"

	"github.com/extrempro/infobildschirme/agent/internal/manifest"
)

// File names in the package folder; fixed, so the signed content cannot point elsewhere.
const (
	EnvelopeFile = "update.json"
	SystemFile   = "system.raw.zst"
	KernelFile   = "kernel.efi"
)

// Art marks the content as an update package (a manifest has no such field and an
// update no schema, so one cannot pass for the other).
const Art = "infobildschirme-update"

const (
	maxEnvelope = 1 << 20
	// MaxSystem is the largest system partition image (the partitions have 6 GB).
	MaxSystem = 8 << 30
	maxKernel = 512 << 20
)

// Datei is one file of the package.
type Datei struct {
	Datei   string `json:"datei"`
	SHA256  string `json:"sha256"`
	Groesse int64  `json:"groesse"`
}

// System is the compressed system partition and the image it unpacks to.
type System struct {
	Datei
	EntpacktSHA256  string `json:"entpackt_sha256"`
	EntpacktGroesse int64  `json:"entpackt_groesse"`
}

// Inhalt is the signed content of update.json.
type Inhalt struct {
	Art     string `json:"art"`
	Version string `json:"version"`
	System  System `json:"system"`
	Kernel  Datei  `json:"kernel"`
}

var (
	shaRe = regexp.MustCompile(`^[0-9a-f]{64}$`)
	// Same rule as os-image/build.sh: the version is part of the partition name.
	versionRe = regexp.MustCompile(`^[A-Za-z0-9._][A-Za-z0-9._-]{0,12}$`)
)

// ValidVersion says whether v can name a system partition.
func ValidVersion(v string) bool { return versionRe.MatchString(v) }

// Parse checks signature and content of the envelope.
func Parse(env *manifest.Envelope, roots *x509.CertPool, now time.Time) (*Inhalt, error) {
	if err := manifest.VerifySignature(env, roots, now); err != nil {
		return nil, fmt.Errorf("Update: %w", err)
	}
	dec := json.NewDecoder(strings.NewReader(env.Inhalt))
	dec.DisallowUnknownFields()
	var in Inhalt
	if err := dec.Decode(&in); err != nil {
		return nil, fmt.Errorf("Update: Inhalt nicht lesbar: %w", err)
	}
	if in.Art != Art {
		return nil, errors.New("Update: kein Update-Paket")
	}
	if !ValidVersion(in.Version) {
		return nil, errors.New("Update: ungültige Version")
	}
	if in.System.Datei.Datei != SystemFile || in.Kernel.Datei != KernelFile {
		return nil, errors.New("Update: unerwartete Dateinamen")
	}
	if !shaRe.MatchString(in.System.SHA256) || !shaRe.MatchString(in.System.EntpacktSHA256) ||
		!shaRe.MatchString(in.Kernel.SHA256) {
		return nil, errors.New("Update: ungültige Prüfsumme")
	}
	if in.System.Groesse <= 0 || in.System.Groesse > MaxSystem ||
		in.System.EntpacktGroesse <= 0 || in.System.EntpacktGroesse > MaxSystem ||
		in.Kernel.Groesse <= 0 || in.Kernel.Groesse > maxKernel {
		return nil, errors.New("Update: ungültige Größe")
	}
	return &in, nil
}

// OpenFile opens a regular file without following a symlink (the folder belongs to the
// agent; root only reads what is really there).
func OpenFile(path string) (*os.File, error) {
	f, err := os.OpenFile(path, os.O_RDONLY|syscall.O_NOFOLLOW, 0)
	if err != nil {
		return nil, err
	}
	st, err := f.Stat()
	if err != nil {
		f.Close()
		return nil, err
	}
	if !st.Mode().IsRegular() {
		f.Close()
		return nil, fmt.Errorf("%s ist keine Datei", filepath.Base(path))
	}
	return f, nil
}

// hashReader reads exactly size bytes and returns their SHA-256; more or less is an error.
func hashReader(r io.Reader, size int64) (string, error) {
	h := sha256.New()
	n, err := io.Copy(h, io.LimitReader(r, size+1))
	if err != nil {
		return "", err
	}
	if n != size {
		return "", fmt.Errorf("Größe %d statt %d Bytes", n, size)
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

// CheckFile compares size and checksum of a downloaded file.
func CheckFile(dir string, d Datei) error {
	f, err := OpenFile(filepath.Join(dir, d.Datei))
	if err != nil {
		return fmt.Errorf("Update: %s: %w", d.Datei, err)
	}
	defer f.Close()
	sum, err := hashReader(f, d.Groesse)
	if err != nil {
		return fmt.Errorf("Update: %s: %w", d.Datei, err)
	}
	if sum != d.SHA256 {
		return fmt.Errorf("Update: %s: Prüfsumme stimmt nicht", d.Datei)
	}
	return nil
}

// ReadEnvelope reads the signed envelope of a package from dir.
func ReadEnvelope(dir, name string) (*manifest.Envelope, error) {
	f, err := OpenFile(filepath.Join(dir, name))
	if err != nil {
		return nil, fmt.Errorf("Update: %s: %w", name, err)
	}
	data, err := io.ReadAll(io.LimitReader(f, maxEnvelope+1))
	f.Close()
	if err != nil {
		return nil, fmt.Errorf("Update: %s: %w", name, err)
	}
	if len(data) > maxEnvelope {
		return nil, fmt.Errorf("Update: %s ist zu groß", name)
	}
	var env manifest.Envelope
	if err := json.Unmarshal(data, &env); err != nil {
		return nil, fmt.Errorf("Update: %s nicht lesbar: %w", name, err)
	}
	return &env, nil
}

// Load reads update.json from dir, checks it against the root CA and compares both
// files with the signed sizes and checksums.
func Load(dir string, roots *x509.CertPool, now time.Time) (*Inhalt, error) {
	env, err := ReadEnvelope(dir, EnvelopeFile)
	if err != nil {
		return nil, err
	}
	in, err := Parse(env, roots, now)
	if err != nil {
		return nil, err
	}
	if err := CheckFile(dir, in.System.Datei); err != nil {
		return nil, err
	}
	if err := CheckFile(dir, in.Kernel); err != nil {
		return nil, err
	}
	return in, nil
}
