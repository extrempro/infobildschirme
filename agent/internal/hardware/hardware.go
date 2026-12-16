// Package hardware reads the health of the player's hardware for the diagnosis (from
// 0.71.0): thermal throttling of the CPU (fanless devices), errors of the file systems and
// the block devices, whether the root stays read-only, and the state of the SSD from the
// report of the SMART service. Missing sources are left out, never guessed.
package hardware

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

// DatenDatei is written by infobildschirme-daten.service (root, 0644) at boot: whether /var is
// encrypted and why not (stage 3b, 0.123.0).
const DatenDatei = "/run/infobildschirme-daten.json"

// Daten is the state of the data partition: encrypted with the TPM or not, and why not
// („vor-0.123“, „kein-tpm“, „secure-boot-aus“, „neu-angelegt“, „fehler: …“).
type Daten struct {
	Verschluesselt bool   `json:"verschluesselt"`
	Grund          string `json:"grund,omitempty"`
}

// SmartDatei is written by infobildschirme-smart.service (root, smartctl -j), read here.
const SmartDatei = "/run/infobildschirme-smart/smart.json"

// Stand is sent with the heartbeat.
type Stand struct {
	// Drosselungen: thermal throttling events of the CPU since boot (Intel); nil = unknown.
	Drosselungen *int64 `json:"drosselungen,omitempty"`
	// TaktProzent: current clock against the maximum, mean over the cores.
	TaktProzent *float64 `json:"takt_prozent,omitempty"`
	// DateisystemFehler: errors the ext4 file systems counted (sum).
	DateisystemFehler *int64 `json:"dateisystem_fehler,omitempty"`
	// IOFehler: I/O errors of the disks (SATA/SCSI counter; NVMe through SSD.Medienfehler).
	IOFehler *int64 `json:"io_fehler,omitempty"`
	// WurzelSchreibgeschuetzt: the root file system is mounted read-only, as it should be.
	WurzelSchreibgeschuetzt *bool `json:"wurzel_schreibgeschuetzt,omitempty"`
	SSD                     *SSD  `json:"ssd,omitempty"`
	// SecureBoot: "an" (with keys), "setup" (keys deleted, not yet enrolled), "aus";
	// empty without UEFI variables (0.106.0).
	SecureBoot string `json:"secure_boot,omitempty"`
	// Daten: state of the data partition (0.123.0); nil on images before.
	Daten *Daten `json:"daten,omitempty"`
}

// SSD is the summary of the SMART report.
type SSD struct {
	Gesund bool `json:"gesund"`
	// VerschleissProzent: share of the rated life used (NVMe percentage used, SATA from
	// the wear attributes); nil if the drive does not report it.
	VerschleissProzent *int64 `json:"verschleiss_prozent,omitempty"`
	Medienfehler       *int64 `json:"medienfehler,omitempty"`
	Geprueft           string `json:"geprueft,omitempty"`
}

// Reader reads below SysRoot ("/sys") and ProcRoot ("/proc").
type Reader struct {
	SysRoot, ProcRoot string
	SmartPfad         string
	DatenPfad         string
}

// Read collects what is available.
func (r Reader) Read() Stand {
	var s Stand
	s.Drosselungen = summe(r.glob("devices/system/cpu/cpu*/thermal_throttle/core_throttle_count"), 10)
	s.TaktProzent = r.takt()
	s.DateisystemFehler = summe(r.glob("fs/ext4/*/errors_count"), 10)
	s.IOFehler = summe(r.glob("block/*/device/ioerr_cnt"), 0)
	s.WurzelSchreibgeschuetzt = r.wurzelRO()
	s.SecureBoot = r.secureBoot()
	s.Daten = r.daten()
	pfad := r.SmartPfad
	if pfad == "" {
		pfad = SmartDatei
	}
	if raw, err := os.ReadFile(pfad); err == nil {
		if info, err := os.Stat(pfad); err == nil {
			s.SSD = Smart(raw)
			if s.SSD != nil {
				s.SSD.Geprueft = info.ModTime().UTC().Format("2006-01-02T15:04:05Z")
			}
		}
	}
	return s
}

func (r Reader) glob(muster string) []string {
	p, _ := filepath.Glob(filepath.Join(r.SysRoot, muster))
	return p
}

// summe adds the numbers in the files (base 0 reads hex like "0x1f"); nil without files.
func summe(pfade []string, basis int) *int64 {
	var n int64
	gefunden := false
	for _, p := range pfade {
		raw, err := os.ReadFile(p)
		if err != nil {
			continue
		}
		v, err := strconv.ParseInt(strings.TrimSpace(string(raw)), basis, 64)
		if err != nil || v < 0 {
			continue
		}
		n += v
		gefunden = true
	}
	if !gefunden {
		return nil
	}
	return &n
}

func (r Reader) takt() *float64 {
	var summe float64
	var anzahl int
	for _, cur := range r.glob("devices/system/cpu/cpu*/cpufreq/scaling_cur_freq") {
		dir := filepath.Dir(cur)
		c, err1 := lesen(cur)
		m, err2 := lesen(filepath.Join(dir, "cpuinfo_max_freq"))
		if err1 != nil || err2 != nil || m <= 0 {
			continue
		}
		summe += c / m * 100
		anzahl++
	}
	if anzahl == 0 {
		return nil
	}
	v := float64(int(summe/float64(anzahl)*10)) / 10
	return &v
}

func lesen(p string) (float64, error) {
	raw, err := os.ReadFile(p)
	if err != nil {
		return 0, err
	}
	return strconv.ParseFloat(strings.TrimSpace(string(raw)), 64)
}

func (r Reader) wurzelRO() *bool {
	raw, err := os.ReadFile(filepath.Join(r.ProcRoot, "mounts"))
	if err != nil {
		return nil
	}
	for _, zeile := range strings.Split(string(raw), "\n") {
		f := strings.Fields(zeile)
		if len(f) >= 4 && f[1] == "/" {
			ro := false
			for _, o := range strings.Split(f[3], ",") {
				if o == "ro" {
					ro = true
				}
			}
			return &ro
		}
	}
	return nil
}

// smartBericht is the part of `smartctl -j -a` that is read.
type smartBericht struct {
	SmartStatus *struct {
		Passed bool `json:"passed"`
	} `json:"smart_status"`
	NVMe *struct {
		PercentageUsed *int64 `json:"percentage_used"`
		MediaErrors    *int64 `json:"media_errors"`
	} `json:"nvme_smart_health_information_log"`
	ATA *struct {
		Table []struct {
			ID    int `json:"id"`
			Value int `json:"value"`
			Raw   struct {
				Value int64 `json:"value"`
			} `json:"raw"`
		} `json:"table"`
	} `json:"ata_smart_attributes"`
}

// Smart reads the JSON of smartctl; nil if it carries no health status.
func Smart(raw []byte) *SSD {
	var b smartBericht
	if err := json.Unmarshal(raw, &b); err != nil || b.SmartStatus == nil {
		return nil
	}
	s := &SSD{Gesund: b.SmartStatus.Passed}
	if b.NVMe != nil {
		s.VerschleissProzent = b.NVMe.PercentageUsed
		s.Medienfehler = b.NVMe.MediaErrors
	}
	if b.ATA != nil {
		for _, a := range b.ATA.Table {
			switch a.ID {
			case 177, 231, 233:
				// wear levelling / life left: normalised value counts down from 100
				if s.VerschleissProzent == nil && a.Value > 0 && a.Value <= 100 {
					v := int64(100 - a.Value)
					s.VerschleissProzent = &v
				}
			case 5, 187, 197:
				// reallocated, reported uncorrectable, pending sectors
				v := a.Raw.Value
				if s.Medienfehler != nil {
					v += *s.Medienfehler
				}
				s.Medienfehler = &v
			}
		}
	}
	return s
}

// UEFI variables of the global namespace (SecureBoot, SetupMode): 4 bytes attributes, then
// one byte value; readable for everybody.
const efiGlobal = "8be4df61-93ca-11d2-aa0d-00e098032b8c"

func (r Reader) efiByte(name string) (byte, bool) {
	raw, err := os.ReadFile(filepath.Join(r.SysRoot, "firmware/efi/efivars", name+"-"+efiGlobal))
	if err != nil || len(raw) < 5 {
		return 0, false
	}
	return raw[4], true
}

// secureBoot reads whether Secure Boot is on, the firmware waits in setup mode, or it is off.
func (r Reader) secureBoot() string {
	sb, ok := r.efiByte("SecureBoot")
	if !ok {
		return ""
	}
	if setup, ok := r.efiByte("SetupMode"); ok && setup == 1 {
		return "setup"
	}
	if sb == 1 {
		return "an"
	}
	return "aus"
}

// daten reads the state file of the data partition; nil if missing or broken.
func (r Reader) daten() *Daten {
	pfad := r.DatenPfad
	if pfad == "" {
		pfad = DatenDatei
	}
	raw, err := os.ReadFile(pfad)
	if err != nil || len(raw) > 4096 {
		return nil
	}
	var d Daten
	if json.Unmarshal(raw, &d) != nil {
		return nil
	}
	if len(d.Grund) > 160 {
		d.Grund = d.Grund[:160]
	}
	return &d
}

// Text names the state of the data partition in words, plain ASCII punctuation for the text
// console (maintenance menu): „verschlüsselt (TPM, Secure Boot)“ or why not.
func (d *Daten) Text() string {
	if d == nil {
		return "unbekannt (Image vor 0.123.0)"
	}
	fehler, istFehler := strings.CutPrefix(d.Grund, "fehler: ")
	if d.Verschluesselt {
		switch {
		case d.Grund == "":
			return "verschlüsselt (TPM, Secure Boot)"
		case d.Grund == "neu-angelegt":
			return "verschlüsselt, beim Start neu angelegt (Schlüssel passte nicht mehr, neu koppeln)"
		case d.Grund == "secure-boot-aus":
			return "verschlossen: Secure Boot ist aus"
		case istFehler:
			return "verschlüsselt, Fehler: " + fehler
		}
		return "verschlüsselt (" + d.Grund + ")"
	}
	switch {
	case d.Grund == "vor-0.123":
		return "nicht verschlüsselt (vor 0.123.0 eingerichtet, mit dem Stick neu installieren)"
	case d.Grund == "kein-tpm":
		return "nicht verschlüsselt (kein TPM 2.0)"
	case d.Grund == "secure-boot-aus":
		return "nicht verschlüsselt (Secure Boot aus)"
	case istFehler:
		return "nicht verschlüsselt, Fehler: " + fehler
	}
	return "nicht verschlüsselt"
}
