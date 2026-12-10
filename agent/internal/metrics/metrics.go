// Package metrics reads the measurements for the heartbeat (spec 6.2) from the
// system: temperature, used storage, Wi-Fi signal and uptime. Missing sources are
// left out.
package metrics

import (
	"bufio"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
)

// Values are the measurements of one heartbeat; nil fields are omitted.
type Values struct {
	TemperaturC           *float64 `json:"temperatur_c,omitempty"`
	SpeicherBelegtProzent *float64 `json:"speicher_belegt_prozent,omitempty"`
	SignalDBm             *float64 `json:"signal_dbm,omitempty"`
	LaufzeitS             *int64   `json:"laufzeit_s,omitempty"`
	ManifestVersion       string   `json:"manifest_version,omitempty"`
	// Netz and Wiedergabe are filled by the caller (diagnosis, spec 6.4).
	Netz any `json:"netz,omitempty"`
	// Display: whether it can be switched (HDMI-CEC) and is switched off by the IT.
	Display    any `json:"display,omitempty"`
	Wiedergabe any `json:"wiedergabe,omitempty"`
}

// Reader knows where to look; the roots can be replaced in tests.
type Reader struct {
	// SysRoot is "/sys", ProcRoot "/proc".
	SysRoot  string
	ProcRoot string
	// DataDir is the directory whose file system is reported.
	DataDir string
}

// Read collects the current values.
func (r Reader) Read() Values {
	var v Values
	if t, ok := r.temperature(); ok {
		v.TemperaturC = &t
	}
	if p, ok := r.storage(); ok {
		v.SpeicherBelegtProzent = &p
	}
	if s, ok := r.signal(); ok {
		v.SignalDBm = &s
	}
	if u, ok := r.uptime(); ok {
		v.LaufzeitS = &u
	}
	return v
}

// temperature is the hottest thermal zone in °C.
func (r Reader) temperature() (float64, bool) {
	zones, _ := filepath.Glob(filepath.Join(r.SysRoot, "class/thermal/thermal_zone*/temp"))
	found := false
	var hottest float64
	for _, z := range zones {
		raw, err := os.ReadFile(z)
		if err != nil {
			continue
		}
		milli, err := strconv.ParseFloat(strings.TrimSpace(string(raw)), 64)
		if err != nil {
			continue
		}
		c := milli / 1000
		if c < -40 || c > 150 {
			continue
		}
		if !found || c > hottest {
			hottest, found = c, true
		}
	}
	return hottest, found
}

func (r Reader) storage() (float64, bool) {
	var st syscall.Statfs_t
	if err := syscall.Statfs(r.DataDir, &st); err != nil || st.Blocks == 0 {
		return 0, false
	}
	used := float64(st.Blocks-st.Bavail) / float64(st.Blocks) * 100
	return float64(int(used*10+0.5)) / 10, true
}

// signal reads the level of the first wireless interface from /proc/net/wireless.
func (r Reader) signal() (float64, bool) {
	f, err := os.Open(filepath.Join(r.ProcRoot, "net/wireless"))
	if err != nil {
		return 0, false
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	for line := 0; sc.Scan(); line++ {
		if line < 2 {
			continue // two header lines
		}
		fields := strings.Fields(sc.Text())
		if len(fields) < 4 {
			continue
		}
		level, err := strconv.ParseFloat(strings.TrimSuffix(fields[3], "."), 64)
		if err != nil || level > 0 || level < -120 {
			continue
		}
		return level, true
	}
	return 0, false
}

func (r Reader) uptime() (int64, bool) {
	raw, err := os.ReadFile(filepath.Join(r.ProcRoot, "uptime"))
	if err != nil {
		return 0, false
	}
	fields := strings.Fields(string(raw))
	if len(fields) == 0 {
		return 0, false
	}
	s, err := strconv.ParseFloat(fields[0], 64)
	if err != nil || s < 0 {
		return 0, false
	}
	return int64(s), true
}
