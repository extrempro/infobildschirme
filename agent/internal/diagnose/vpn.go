package diagnose

import (
	"bufio"
	"context"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"time"

	"github.com/extrempro/infobildschirme/agent/internal/vpnweg"
)

// VPNConfig describes the optional VPN client of the image (os-image, bau.conf).
type VPNConfig struct {
	Services  []string
	Interface string
	// EnrolDir exists until the enrolment succeeded; EnrolUnit runs the enrolment.
	EnrolDir  string
	EnrolUnit string
	// Server is the address of the VPN server (URL), tested from outside the VPN.
	Server string
	// ErrorFile holds the reason of the last failed enrolment (written by the wrapper).
	ErrorFile string
	// WayFile says whether the server is reached directly or over a relay (package vpnweg).
	WayFile string
}

// Enabled: the image has a VPN client.
func (v VPNConfig) Enabled() bool { return len(v.Services) > 0 || v.Interface != "" }

// Unit is the state of a systemd unit.
type Unit struct {
	Load     string // loaded, not-found, …
	Active   string // active, activating, failed, inactive, …
	Result   string // success, exit-code, …
	Restarts int
}

// VPNStatus is the VPN line of the panel. State is for tests and the UI, Text for people.
type VPNStatus struct {
	State   string `json:"zustand"`
	Text    string `json:"text"`
	Address string `json:"adresse,omitempty"`
}

// The states, from worst to best.
const (
	VPNUnknown     = "unbekannt"
	VPNServiceDown = "dienst_aus"
	VPNEnrolFailed = "anmeldung_fehler"
	VPNEnrolling   = "anmeldung"
	VPNNoLink      = "getrennt"
	VPNConnected   = "verbunden"
)

func activeText(a string) string {
	switch a {
	case "failed":
		return "fehlgeschlagen"
	case "inactive":
		return "gestoppt"
	case "activating":
		return "startet"
	case "deactivating":
		return "wird beendet"
	default:
		return "Zustand unbekannt"
	}
}

// wayText is the addition to "Verbunden"; empty when the way is not known.
func wayText(way string) string {
	switch way {
	case vpnweg.Direkt:
		return ", direkt zum Server"
	case vpnweg.Relay:
		return ", über Relay zum Server"
	default:
		return ""
	}
}

// VPN works out the VPN line; nil when the image has no VPN client.
func (sys System) VPN(ifaces []Interface) *VPNStatus {
	v := sys.VPNConf
	if !v.Enabled() {
		return nil
	}
	// The service first: without it neither enrolment nor connection can work.
	for _, name := range v.Services {
		u, err := sys.Unit(name)
		switch {
		case err != nil:
			return &VPNStatus{State: VPNUnknown, Text: "Zustand des VPN-Dienstes nicht abfragbar"}
		case u.Load == "not-found":
			return &VPNStatus{State: VPNServiceDown, Text: "VPN-Dienst " + name + " fehlt im Image"}
		case u.Active != "active":
			return &VPNStatus{State: VPNServiceDown, Text: "VPN-Dienst " + name + " läuft nicht (" + activeText(u.Active) + ")"}
		}
	}
	if v.EnrolDir != "" && sys.Exists(v.EnrolDir) {
		u, err := sys.Unit(v.EnrolUnit)
		if err == nil && (u.Restarts > 0 || u.Active == "failed" || (u.Result != "" && u.Result != "success")) {
			n := max(u.Restarts, 1)
			versuche := strconv.Itoa(n) + " Versuche"
			if n == 1 {
				versuche = "1 Versuch"
			}
			if reason := sys.VPNError(); reason != "" {
				return &VPNStatus{State: VPNEnrolFailed, Text: "fehlgeschlagen: " + reason + " (" + versuche + ")"}
			}
			return &VPNStatus{State: VPNEnrolFailed, Text: "Anmeldung im VPN fehlgeschlagen (" + versuche + "), neuer Versuch jede Minute"}
		}
		return &VPNStatus{State: VPNEnrolling, Text: "Anmeldung im VPN läuft"}
	}
	if v.Interface == "" {
		return &VPNStatus{State: VPNConnected, Text: "VPN-Dienst läuft"}
	}
	for _, i := range ifaces {
		if i.Name != v.Interface {
			continue
		}
		if len(i.Addresses) == 0 {
			return &VPNStatus{State: VPNNoLink, Text: "Dienst läuft, aber " + v.Interface + " hat keine Adresse"}
		}
		return &VPNStatus{State: VPNConnected, Text: "Verbunden (" + v.Interface + ")" + wayText(vpnweg.Lesen(v.WayFile, time.Now())),
			Address: i.Addresses[0]}
	}
	return &VPNStatus{State: VPNNoLink, Text: "Dienst läuft, aber nicht verbunden (keine Schnittstelle " + v.Interface + ")"}
}

// systemdUnit asks systemd over the system bus; needs no extra rights. The name is
// checked by the configuration (package config).
func systemdUnit(name string) (Unit, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	out, err := exec.CommandContext(ctx, "systemctl", "show", "--no-pager",
		"-p", "LoadState", "-p", "ActiveState", "-p", "Result", "-p", "NRestarts", "--", name).Output()
	if err != nil {
		return Unit{}, err
	}
	return parseUnit(string(out)), nil
}

func parseUnit(out string) Unit {
	var u Unit
	sc := bufio.NewScanner(strings.NewReader(out))
	for sc.Scan() {
		k, v, ok := strings.Cut(sc.Text(), "=")
		if !ok {
			continue
		}
		switch k {
		case "LoadState":
			u.Load = v
		case "ActiveState":
			u.Active = v
		case "Result":
			u.Result = v
		case "NRestarts":
			u.Restarts, _ = strconv.Atoi(v)
		}
	}
	return u
}

func exists(path string) bool {
	_, err := os.Stat(path)
	return err == nil
}
