// Package start finds out why the agent started (diagnosis, from 0.69.0): after a restart
// ordered by the IT, after a clean stop (shutdown) or unexpectedly (power cut, crash,
// watchdog). Marker files in the data directory carry the answer from one run to the next.
package start

import (
	"os"
	"path/filepath"
	"time"
)

// Reasons sent with the heartbeat.
const (
	Befehl     = "befehl"
	Sauber     = "sauber"
	Unerwartet = "unerwartet"
	Erststart  = "erststart"
)

const (
	dateiLaeuft = "start-laeuft"
	dateiSauber = "start-sauber"
	dateiBefehl = "start-befehl"
)

// Info is the reason and time of this start.
type Info struct {
	Grund string    `json:"grund"`
	Zeit  time.Time `json:"zeit"`
}

// Markers lives in the data directory.
type Markers struct{ Dir string }

func (m Markers) path(name string) string { return filepath.Join(m.Dir, name) }

func (m Markers) exists(name string) bool {
	_, err := os.Stat(m.path(name))
	return err == nil
}

func (m Markers) write(name string) {
	_ = os.WriteFile(m.path(name), []byte(time.Now().UTC().Format(time.RFC3339)), 0o600)
}

// Begin reads the markers of the last run, clears them and notes that the agent runs.
func (m Markers) Begin(now time.Time) Info {
	grund := Erststart
	switch {
	case m.exists(dateiBefehl):
		grund = Befehl
	case m.exists(dateiSauber):
		grund = Sauber
	case m.exists(dateiLaeuft):
		grund = Unerwartet
	}
	for _, n := range []string{dateiBefehl, dateiSauber} {
		_ = os.Remove(m.path(n))
	}
	m.write(dateiLaeuft)
	return Info{Grund: grund, Zeit: now.UTC().Truncate(time.Second)}
}

// Stopped notes a clean stop (SIGTERM from systemd on shutdown or restart of the service).
func (m Markers) Stopped() { m.write(dateiSauber) }

// RebootOrdered notes a restart ordered by the IT, just before it happens.
func (m Markers) RebootOrdered() { m.write(dateiBefehl) }
