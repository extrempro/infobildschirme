// Package start finds out why the agent started (diagnosis, from 0.69.0): after a restart
// ordered by the IT, after a clean stop (shutdown) or unexpectedly (power cut, crash,
// watchdog). Marker files in the data directory carry the answer from one run to the next.
package start

import (
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

// Reasons sent with the heartbeat.
const (
	Befehl     = "befehl"
	Sauber     = "sauber"
	Unerwartet = "unerwartet"
	Erststart  = "erststart"
	// From 0.70.0: restart into a new image, reset by the hardware watchdog.
	Update   = "update"
	Watchdog = "watchdog"
)

const (
	dateiLaeuft = "start-laeuft"
	dateiSauber = "start-sauber"
	dateiBefehl = "start-befehl"
	dateiUpdate = "start-update"
)

// Info is the reason and time of this start.
type Info struct {
	Grund string    `json:"grund"`
	Zeit  time.Time `json:"zeit"`
}

// Markers lives in the data directory.
type Markers struct {
	Dir string
	// SysRoot ("/sys") tells a reset by the hardware watchdog from other unexpected starts;
	// empty: not checked.
	SysRoot string
}

func (m Markers) path(name string) string { return filepath.Join(m.Dir, name) }

func (m Markers) exists(name string) bool {
	_, err := os.Stat(m.path(name))
	return err == nil
}

func (m Markers) write(name string) {
	_ = os.WriteFile(m.path(name), []byte(time.Now().UTC().Format(time.RFC3339)), 0o600)
}

// Begin reads the markers of the last run, clears them and notes that the agent runs.
// `version` is the running agent: an update note counts only if another version started
// (a failed update returns without a reboot and leaves the note behind).
func (m Markers) Begin(now time.Time, version string) Info {
	grund := Erststart
	vorUpdate, err := os.ReadFile(m.path(dateiUpdate))
	switch {
	case err == nil && string(vorUpdate) != version:
		grund = Update
	case m.exists(dateiBefehl):
		grund = Befehl
	case m.exists(dateiSauber):
		grund = Sauber
	case m.exists(dateiLaeuft):
		grund = Unerwartet
		if m.watchdogReset() {
			grund = Watchdog
		}
	}
	for _, n := range []string{dateiUpdate, dateiBefehl, dateiSauber} {
		_ = os.Remove(m.path(n))
	}
	m.write(dateiLaeuft)
	return Info{Grund: grund, Zeit: now.UTC().Truncate(time.Second)}
}

// Stopped notes a clean stop (SIGTERM from systemd on shutdown or restart of the service).
func (m Markers) Stopped() { m.write(dateiSauber) }

// RebootOrdered notes a restart ordered by the IT, just before it happens.
func (m Markers) RebootOrdered() { m.write(dateiBefehl) }

// UpdateStarted notes the running version before the image update, which reboots.
func (m Markers) UpdateStarted(laufend string) {
	_ = os.WriteFile(m.path(dateiUpdate), []byte(laufend), 0o600)
}

// watchdogReset reads the boot status of the watchdogs: the flag WDIOF_CARDRESET (0x20)
// says the last reset came from the watchdog (drivers that support it).
func (m Markers) watchdogReset() bool {
	if m.SysRoot == "" {
		return false
	}
	pfade, _ := filepath.Glob(filepath.Join(m.SysRoot, "class", "watchdog", "watchdog*", "bootstatus"))
	for _, p := range pfade {
		raw, err := os.ReadFile(p)
		if err != nil {
			continue
		}
		if n, err := strconv.ParseUint(strings.TrimSpace(string(raw)), 0, 32); err == nil && n&0x20 != 0 {
			return true
		}
	}
	return false
}
