// Package hdmi reads whether a display is connected to an HDMI output, its model (EDID) and
// the mode from /sys/class/drm (diagnosis, from 0.69.0). It tells „the player runs, but the
// screen gets no signal“ apart from a real failure.
package hdmi

import (
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
)

// Stand of the HDMI output; Modell and Modus are empty when unknown.
type Stand struct {
	Verbunden bool   `json:"verbunden"`
	Modell    string `json:"modell,omitempty"`
	Modus     string `json:"modus,omitempty"`
}

// Read looks at all HDMI connectors and reports the first connected one, else the first.
// No HDMI connector (or no DRM): nil.
func Read(sysRoot string) *Stand {
	dirs, _ := filepath.Glob(filepath.Join(sysRoot, "class/drm/card*-HDMI-*"))
	sort.Strings(dirs)
	var first *Stand
	for _, d := range dirs {
		raw, err := os.ReadFile(filepath.Join(d, "status"))
		if err != nil {
			continue
		}
		s := &Stand{Verbunden: strings.TrimSpace(string(raw)) == "connected"}
		if s.Verbunden {
			if edid, err := os.ReadFile(filepath.Join(d, "edid")); err == nil {
				s.Modell = Modell(edid)
			}
			if modes, err := os.ReadFile(filepath.Join(d, "modes")); err == nil {
				if line, _, _ := strings.Cut(string(modes), "\n"); line != "" {
					if m := strings.TrimSpace(line); gueltigerModus.MatchString(m) {
						s.Modus = m
					}
				}
			}
			return s
		}
		if first == nil {
			first = s
		}
	}
	return first
}

// Modell is the monitor name from the EDID descriptors (tag 0xFC), without padding.
var (
	gueltigesModell = regexp.MustCompile(`^[A-Za-z0-9 ._-]{1,13}$`)
	gueltigerModus  = regexp.MustCompile(`^[0-9a-zA-Z@x.]{1,20}$`)
)

func Modell(edid []byte) string {
	if len(edid) < 128 {
		return ""
	}
	for off := 54; off+18 <= 126; off += 18 {
		d := edid[off : off+18]
		if d[0] == 0 && d[1] == 0 && d[2] == 0 && d[3] == 0xFC {
			name, _, _ := strings.Cut(string(d[5:18]), "\n")
			name = strings.TrimSpace(name)
			// the gateway accepts only these characters; anything else would drop the heartbeat
			if gueltigesModell.MatchString(name) {
				return name
			}
		}
	}
	return ""
}
