package diagnose

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func vpnSystem(units map[string]Unit, enrolPending bool) System {
	return System{
		VPNConf: VPNConfig{Services: []string{"vpn.service"}, Interface: "vpn0",
			EnrolDir: "/var/lib/infobildschirme-vpn", EnrolUnit: "infobildschirme-vpn-anmelden.service"},
		Unit: func(name string) (Unit, error) {
			u, ok := units[name]
			if !ok {
				return Unit{}, errors.New("systemctl nicht erreichbar")
			}
			return u, nil
		},
		Exists: func(p string) bool { return enrolPending && p == "/var/lib/infobildschirme-vpn" },
	}
}

var (
	running = Unit{Load: "loaded", Active: "active", Result: "success"}
	lan     = Interface{Name: "enp2s0", Active: true, Addresses: []string{"10.0.0.23/24"}}
)

func TestVPNStates(t *testing.T) {
	cases := []struct {
		name    string
		units   map[string]Unit
		pending bool
		ifaces  []Interface
		state   string
		text    string
	}{
		{"Dienst fehlt", map[string]Unit{"vpn.service": {Load: "not-found", Active: "inactive"}}, true, nil,
			VPNServiceDown, "VPN-Dienst vpn.service fehlt im Image"},
		{"Dienst ausgefallen", map[string]Unit{"vpn.service": {Load: "loaded", Active: "failed", Result: "exit-code"}}, false, nil,
			VPNServiceDown, "VPN-Dienst vpn.service läuft nicht (fehlgeschlagen)"},
		{"systemctl kaputt", map[string]Unit{}, false, nil,
			VPNUnknown, "Zustand des VPN-Dienstes nicht abfragbar"},
		{"Anmeldung läuft", map[string]Unit{"vpn.service": running,
			"infobildschirme-vpn-anmelden.service": {Load: "loaded", Active: "activating", Result: "success"}}, true, nil,
			VPNEnrolling, "Anmeldung im VPN läuft"},
		{"Anmeldung scheitert", map[string]Unit{"vpn.service": running,
			"infobildschirme-vpn-anmelden.service": {Load: "loaded", Active: "activating", Result: "exit-code", Restarts: 4}}, true, nil,
			VPNEnrolFailed, "Anmeldung im VPN fehlgeschlagen (4 Versuche), neuer Versuch jede Minute"},
		{"erster Versuch gescheitert", map[string]Unit{"vpn.service": running,
			"infobildschirme-vpn-anmelden.service": {Load: "loaded", Active: "failed", Result: "exit-code"}}, true, nil,
			VPNEnrolFailed, "Anmeldung im VPN fehlgeschlagen (1 Versuch), neuer Versuch jede Minute"},
		{"keine Schnittstelle", map[string]Unit{"vpn.service": running}, false, []Interface{lan},
			VPNNoLink, "Dienst läuft, aber nicht verbunden (keine Schnittstelle vpn0)"},
		{"Schnittstelle ohne Adresse", map[string]Unit{"vpn.service": running}, false,
			[]Interface{lan, {Name: "vpn0", Addresses: []string{}}},
			VPNNoLink, "Dienst läuft, aber vpn0 hat keine Adresse"},
		{"verbunden", map[string]Unit{"vpn.service": running}, false,
			[]Interface{lan, {Name: "vpn0", Active: true, Addresses: []string{"100.64.0.5/16"}}},
			VPNConnected, "Verbunden (vpn0)"},
	}
	for _, c := range cases {
		got := vpnSystem(c.units, c.pending).VPN(c.ifaces)
		if got == nil || got.State != c.state || got.Text != c.text {
			t.Errorf("%s: %+v", c.name, got)
		}
	}
	got := vpnSystem(map[string]Unit{"vpn.service": running}, false).VPN([]Interface{{Name: "vpn0", Addresses: []string{"100.64.0.5/16"}}})
	if got.Address != "100.64.0.5/16" {
		t.Fatalf("%+v", got)
	}
}

func TestVPNWay(t *testing.T) {
	sys := vpnSystem(map[string]Unit{"vpn.service": running}, false)
	sys.VPNConf.WayFile = filepath.Join(t.TempDir(), "weg")
	ifaces := []Interface{{Name: "vpn0", Addresses: []string{"100.64.0.5/16"}}}
	for inhalt, text := range map[string]string{
		"direkt\n": "Verbunden (vpn0), direkt zum Server",
		"relay\n":  "Verbunden (vpn0), über Relay zum Server",
		"etwas\n":  "Verbunden (vpn0)",
	} {
		if err := os.WriteFile(sys.VPNConf.WayFile, []byte(inhalt), 0o644); err != nil {
			t.Fatal(err)
		}
		// a relay is no fault: the step stays fine
		if got := sys.VPN(ifaces); got.State != VPNConnected || got.Text != text {
			t.Errorf("%q: %+v", inhalt, got)
		}
	}
}

func TestVPNOff(t *testing.T) {
	if (System{}).VPN(nil) != nil {
		t.Fatal("ohne VPN keine Zeile")
	}
	sys := vpnSystem(map[string]Unit{"vpn.service": running}, false)
	sys.VPNConf.Interface = ""
	if got := sys.VPN(nil); got.State != VPNConnected || got.Text != "VPN-Dienst läuft" {
		t.Fatalf("%+v", got)
	}
}

func TestParseUnit(t *testing.T) {
	u := parseUnit("LoadState=loaded\nActiveState=activating\nResult=exit-code\nNRestarts=7\nUnbekannt\n")
	if u != (Unit{Load: "loaded", Active: "activating", Result: "exit-code", Restarts: 7}) {
		t.Fatalf("%+v", u)
	}
}

func TestInfoContainsVPN(t *testing.T) {
	sys := fakeSystem(t, nil)
	sys.VPNConf = VPNConfig{Services: []string{"vpn.service"}, Interface: "wt0"}
	sys.Unit = func(string) (Unit, error) { return running, nil }
	sys.Exists = func(string) bool { return false }
	info := (&State{}).Info(sys, "", "", "")
	// wt0 in fakeSystem has an address
	if info.VPN == nil || info.VPN.State != VPNConnected || info.VPN.Address != "100.64.0.5/16" {
		t.Fatalf("%+v", info.VPN)
	}
}
