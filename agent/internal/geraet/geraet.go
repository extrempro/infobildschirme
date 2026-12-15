// Package geraet reads what kind of device the player is: manufacturer and model from the
// firmware (DMI), CPU, memory and disk size. Sent once per connection in the hello message.
package geraet

import (
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
)

// Angaben describes the device; empty fields are unknown.
type Angaben struct {
	Hersteller string `json:"hersteller,omitempty"`
	Modell     string `json:"modell,omitempty"`
	Version    string `json:"version,omitempty"`
	Board      string `json:"board,omitempty"`
	BIOS       string `json:"bios,omitempty"`
	BIOSDatum  string `json:"bios_datum,omitempty"`
	CPU        string `json:"cpu,omitempty"`
	RAMMB      int64  `json:"ram_mb,omitempty"`
	SSDGB      int64  `json:"ssd_gb,omitempty"`
}

// Allowed characters, as the server schema expects; anything else is dropped.
var erlaubt = regexp.MustCompile(`[^A-Za-z0-9 ._+()/,:@-]`)

// Values cheap mini PCs leave in the firmware instead of real data.
var platzhalter = []string{
	"to be filled", "default string", "system product name", "system manufacturer",
	"not applicable", "not specified", "none", "o.e.m.", "oem", "x.x", "123456789",
	"type1productconfigid", "system version", "base board",
}

// sauber trims, removes disallowed characters and placeholder values, caps the length.
func sauber(s string, max int) string {
	s = strings.Join(strings.Fields(erlaubt.ReplaceAllString(s, "")), " ")
	l := strings.ToLower(s)
	for _, p := range platzhalter {
		if l == p || strings.HasPrefix(l, p) {
			return ""
		}
	}
	if len(s) > max {
		s = strings.TrimSpace(s[:max])
	}
	return s
}

// Lesen reads below sysRoot ("/sys") and procRoot ("/proc").
func Lesen(sysRoot, procRoot string) Angaben {
	dmi := func(name string) string {
		raw, _ := os.ReadFile(filepath.Join(sysRoot, "class/dmi/id", name))
		return string(raw)
	}
	a := Angaben{
		Hersteller: sauber(dmi("sys_vendor"), 60),
		Modell:     sauber(dmi("product_name"), 60),
		Version:    sauber(dmi("product_version"), 40),
		BIOS:       sauber(dmi("bios_version"), 40),
		BIOSDatum:  biosDatum(dmi("bios_date")),
		CPU:        cpu(procRoot),
		RAMMB:      ram(procRoot),
		SSDGB:      ssd(sysRoot),
	}
	if b := sauber(strings.TrimSpace(sauber(dmi("board_vendor"), 60)+" "+sauber(dmi("board_name"), 60)), 80); b != "" {
		a.Board = b
	}
	if a.Hersteller == "" && a.Modell == "" {
		// Some boards only fill the board fields.
		a.Hersteller = sauber(dmi("board_vendor"), 60)
		a.Modell = sauber(dmi("board_name"), 60)
	}
	return a
}

// biosDatum turns the DMI date MM/DD/YYYY into YYYY-MM-DD.
func biosDatum(s string) string {
	t := strings.Split(strings.TrimSpace(s), "/")
	if len(t) != 3 || len(t[0]) != 2 || len(t[1]) != 2 || len(t[2]) != 4 {
		return ""
	}
	for _, x := range t {
		if _, err := strconv.Atoi(x); err != nil {
			return ""
		}
	}
	return t[2] + "-" + t[0] + "-" + t[1]
}

// cpu is the model name of the first processor.
func cpu(procRoot string) string {
	raw, err := os.ReadFile(filepath.Join(procRoot, "cpuinfo"))
	if err != nil {
		return ""
	}
	for _, line := range strings.Split(string(raw), "\n") {
		if k, v, ok := strings.Cut(line, ":"); ok && strings.TrimSpace(k) == "model name" {
			v = strings.NewReplacer("(R)", "", "(TM)", "", "(tm)", "", " CPU", "").Replace(v)
			return sauber(v, 80)
		}
	}
	return ""
}

// ram is MemTotal in MB.
func ram(procRoot string) int64 {
	raw, err := os.ReadFile(filepath.Join(procRoot, "meminfo"))
	if err != nil {
		return 0
	}
	for _, line := range strings.Split(string(raw), "\n") {
		f := strings.Fields(line)
		if len(f) >= 2 && f[0] == "MemTotal:" {
			kb, _ := strconv.ParseInt(f[1], 10, 64)
			return kb / 1024
		}
	}
	return 0
}

// ssd is the size of the largest non-removable disk (sda, nvme0n1, mmcblk0) in GB.
func ssd(sysRoot string) int64 {
	dirs, _ := filepath.Glob(filepath.Join(sysRoot, "block/*"))
	var best int64
	for _, d := range dirs {
		n := filepath.Base(d)
		if strings.HasPrefix(n, "loop") || strings.HasPrefix(n, "ram") || strings.HasPrefix(n, "zram") ||
			strings.HasPrefix(n, "dm-") || strings.HasPrefix(n, "sr") {
			continue
		}
		if rm, _ := os.ReadFile(filepath.Join(d, "removable")); strings.TrimSpace(string(rm)) == "1" {
			continue
		}
		raw, err := os.ReadFile(filepath.Join(d, "size"))
		if err != nil {
			continue
		}
		sektoren, _ := strconv.ParseInt(strings.TrimSpace(string(raw)), 10, 64)
		if gb := sektoren * 512 / 1_000_000_000; gb > best {
			best = gb
		}
	}
	return best
}

// Name is „Hersteller Modell“ (the manufacturer once if the model repeats it); empty if unknown.
func (a Angaben) Name() string {
	switch {
	case a.Hersteller == "":
		return a.Modell
	case a.Modell == "":
		return a.Hersteller
	case strings.HasPrefix(strings.ToLower(a.Modell), strings.ToLower(a.Hersteller)):
		return a.Modell
	}
	return a.Hersteller + " " + a.Modell
}
