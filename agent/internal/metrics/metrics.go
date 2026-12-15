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
	// free storage in GB, used memory and CPU load in percent.
	SpeicherFreiGB   *float64 `json:"speicher_frei_gb,omitempty"`
	RAMBelegtProzent *float64 `json:"ram_belegt_prozent,omitempty"`
	CPULastProzent   *float64 `json:"cpu_last_prozent,omitempty"`
	// size of the RAM in MB and the number of CPUs (diagnosis shows
	// absolute values beside the percentages).
	RAMGesamtMB     *int64 `json:"ram_gesamt_mb,omitempty"`
	CPUKerne        *int64 `json:"cpu_kerne,omitempty"`
	LaufzeitS       *int64 `json:"laufzeit_s,omitempty"`
	ManifestVersion string `json:"manifest_version,omitempty"`
	// Netz and Wiedergabe are filled by the caller (diagnosis, spec 6.4).
	Netz any `json:"netz,omitempty"`
	// Display: whether it can be switched (HDMI-CEC) and is switched off by the IT.
	Display any `json:"display,omitempty"`
	// why and when the agent started, its clock (the gateway compares it
	// with its own) and the HDMI output.
	Start any   `json:"start,omitempty"`
	UhrMs int64 `json:"uhr_ms,omitempty"`
	HDMI  any   `json:"hdmi,omitempty"`
	// UI restarts, script errors, dropped frames, image check.
	Gesundheit any `json:"gesundheit,omitempty"`
	// connection, hardware and synchronisation.
	Verbindung any `json:"verbindung,omitempty"`
	Hardware   any `json:"hardware,omitempty"`
	Sync       any `json:"sync,omitempty"`
	Wiedergabe any `json:"wiedergabe,omitempty"`
	// the largest programs, once, after memory or CPU stayed high.
	Prozesse string `json:"prozesse,omitempty"`
	// last login at the emergency console (maintenance menu); set only when known,
	// never as null (the gateway would reject the heartbeat).
	Wartung any `json:"wartung,omitempty"`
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
	if g, ok := r.storageFree(); ok {
		v.SpeicherFreiGB = &g
	}
	if m, gesamt, ok := r.memory(); ok {
		v.RAMBelegtProzent = &m
		v.RAMGesamtMB = &gesamt
	}
	if c, ok := r.cpuLoad(); ok {
		v.CPULastProzent = &c
	}
	if n := r.cpus(); n > 0 {
		k := int64(n)
		v.CPUKerne = &k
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

// storageFree is the space left for the agent in GB (one decimal).
func (r Reader) storageFree() (float64, bool) {
	var st syscall.Statfs_t
	if err := syscall.Statfs(r.DataDir, &st); err != nil || st.Blocks == 0 {
		return 0, false
	}
	gb := float64(st.Bavail) * float64(st.Bsize) / 1e9
	return float64(int(gb*10+0.5)) / 10, true
}

// memory is the used share of the RAM from /proc/meminfo (MemTotal − MemAvailable).
func (r Reader) memory() (float64, int64, bool) {
	f, err := os.Open(filepath.Join(r.ProcRoot, "meminfo"))
	if err != nil {
		return 0, 0, false
	}
	defer f.Close()
	var total, avail float64
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		fields := strings.Fields(sc.Text())
		if len(fields) < 2 {
			continue
		}
		v, err := strconv.ParseFloat(fields[1], 64)
		if err != nil {
			continue
		}
		switch fields[0] {
		case "MemTotal:":
			total = v
		case "MemAvailable:":
			avail = v
		}
	}
	if total <= 0 || avail < 0 || avail > total {
		return 0, 0, false
	}
	used := (total - avail) / total * 100
	// meminfo counts kB
	return float64(int(used*10+0.5)) / 10, int64(total/1024 + 0.5), true
}

// cpuLoad is the load of the last minute relative to the number of CPUs, at most 100 %.
func (r Reader) cpuLoad() (float64, bool) {
	raw, err := os.ReadFile(filepath.Join(r.ProcRoot, "loadavg"))
	if err != nil {
		return 0, false
	}
	fields := strings.Fields(string(raw))
	if len(fields) == 0 {
		return 0, false
	}
	load, err := strconv.ParseFloat(fields[0], 64)
	if err != nil || load < 0 {
		return 0, false
	}
	cpus := r.cpus()
	if cpus <= 0 {
		return 0, false
	}
	p := load / float64(cpus) * 100
	if p > 100 {
		p = 100
	}
	return float64(int(p + 0.5)), true
}

// cpus counts the processors in /proc/cpuinfo.
func (r Reader) cpus() int {
	raw, err := os.ReadFile(filepath.Join(r.ProcRoot, "cpuinfo"))
	if err != nil {
		return 0
	}
	n := 0
	for _, line := range strings.Split(string(raw), "\n") {
		if strings.HasPrefix(line, "processor") {
			n++
		}
	}
	return n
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
