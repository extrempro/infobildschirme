package diagnose

import (
	"context"
	"crypto/x509"
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"testing"
	"time"
)

// chainSystem: wired enp2s0 (1 Gbit/s), WLAN, VPN vpn0; DNS 10.0.0.53; VPN server.
func chainSystem(t *testing.T) System {
	t.Helper()
	dir := t.TempDir()
	netDir := filepath.Join(dir, "net")
	for _, p := range []string{"enp2s0/device", "wlan0/device", "wlan0/wireless", "vpn0"} {
		if err := os.MkdirAll(filepath.Join(netDir, p), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	write := func(p, s string) {
		if err := os.WriteFile(p, []byte(s), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	write(filepath.Join(netDir, "enp2s0", "speed"), "1000\n")
	write(filepath.Join(dir, "resolv.conf"), "# von DHCP\nnameserver 10.0.0.53\nnameserver fe80::1%eth0\nsearch example.com\n")
	route := filepath.Join(dir, "route")
	write(route, "Iface\tDestination\tGateway\nenp2s0\t00000000\t0100000A\n")
	mac, _ := net.ParseMAC("52:54:00:12:1f:3e")
	wmac, _ := net.ParseMAC("52:54:00:aa:bb:cc")
	return System{
		Interfaces: func() ([]net.Interface, error) {
			return []net.Interface{
				{Name: "lo", Flags: net.FlagUp | net.FlagLoopback},
				{Name: "enp2s0", HardwareAddr: mac, Flags: net.FlagUp | net.FlagRunning},
				{Name: "wlan0", HardwareAddr: wmac, Flags: net.FlagUp | net.FlagRunning},
				{Name: "vpn0", Flags: net.FlagUp | net.FlagRunning},
			}, nil
		},
		Addrs: func(i net.Interface) ([]net.Addr, error) {
			switch i.Name {
			case "enp2s0":
				return []net.Addr{&net.IPNet{IP: net.ParseIP("10.0.0.23").To4(), Mask: net.CIDRMask(24, 32)}}, nil
			case "vpn0":
				return []net.Addr{&net.IPNet{IP: net.ParseIP("100.64.0.5").To4(), Mask: net.CIDRMask(16, 32)}}, nil
			}
			return nil, nil
		},
		RouteFile:  route,
		ResolvFile: filepath.Join(dir, "resolv.conf"),
		NetDir:     netDir,
		Hostname:   func() (string, error) { return "player-1f3e", nil },
		Clock:      func() (time.Time, bool, error) { return time.Date(2026, 12, 8, 17, 0, 0, 0, time.UTC), true, nil },
		VPNConf: VPNConfig{Services: []string{"vpn.service"}, Interface: "vpn0", Server: "https://vpn.example.com",
			EnrolDir: filepath.Join(dir, "vpn-anmeldung"), EnrolUnit: "anmelden.service", ErrorFile: filepath.Join(dir, "fehler")},
		Unit:   func(string) (Unit, error) { return running, nil },
		Exists: func(p string) bool { _, err := os.Stat(p); return err == nil },
		Lookup: func(context.Context, string) ([]string, error) { return []string{"203.0.113.10"}, nil },
		Dial:   func(context.Context, string) error { return nil },
		Get:    func(context.Context, string) (int, error) { return 200, nil },
	}
}

func step(t *testing.T, c Chain, id string) Step {
	t.Helper()
	for _, s := range c.Steps {
		if s.ID == id {
			return s
		}
	}
	t.Fatalf("Schritt %s fehlt: %+v", id, c.Steps)
	return Step{}
}

func ids(c Chain) string {
	var out []string
	for _, s := range c.Steps {
		out = append(out, s.ID+"="+s.State)
	}
	return strings.Join(out, " ")
}

func probed(t *testing.T, sys System, s *State) Info {
	t.Helper()
	s.Probe(context.Background(), sys)
	return s.Info(sys, "", "", "")
}

func newState() *State {
	s := &State{Now: func() time.Time { return time.Date(2026, 12, 8, 17, 0, 0, 0, time.UTC) }}
	s.SetServer("https://signage.example.com")
	return s
}

func TestChainAllFine(t *testing.T) {
	sys := chainSystem(t)
	s := newState()
	s.SetPaired("wss://gateway.example.com:8443/v1/verbinden")
	s.SetConnected(true)
	c := probed(t, sys, s).Chain
	want := "netz=ok ip=ok router=ok dns=ok uhr=ok vpnserver=ok vpnanmeldung=ok vpnverbindung=ok verwaltung=ok kopplung=ok gateway=ok"
	if got := ids(c); got != want {
		t.Fatalf("%s", got)
	}
	if k := step(t, c, "netz"); k.Text != "enp2s0 verbunden (Kabel) · 1 Gbit/s" || k.Detail != "52:54:00:12:1f:3e" {
		t.Fatalf("%+v", k)
	}
	if d := step(t, c, "dns"); d.Text != "vpn.example.com → 203.0.113.10" || d.Detail != "Server 10.0.0.53" {
		t.Fatalf("%+v", d)
	}
	if v := step(t, c, "verwaltung"); v.Text != "erreichbar (HTTP 200)" {
		t.Fatalf("%+v", v)
	}
	if c.ProbedAt != "2026-12-08T17:00:00Z" {
		t.Fatalf("%q", c.ProbedAt)
	}
}

func TestChainNotProbedYet(t *testing.T) {
	c := newState().Info(chainSystem(t), "", "", "").Chain
	if v := step(t, c, "verwaltung"); v.State != StepOpen || !strings.Contains(v.Text, "Taste T") || v.Detail != "https://signage.example.com" {
		t.Fatalf("%+v", v)
	}
	if c.ProbedAt != "" {
		t.Fatal("ohne Prüfung keine Zeit")
	}
}

func TestChainStopsAtFirstFailure(t *testing.T) {
	sys := chainSystem(t)
	inner := sys.Interfaces
	sys.Interfaces = func() ([]net.Interface, error) {
		list, _ := inner()
		list[1].Flags = net.FlagUp // no carrier
		return list, nil
	}
	c := probed(t, sys, newState()).Chain
	if k := step(t, c, "netz"); k.State != StepFailed || k.Do == "" {
		t.Fatalf("%+v", k)
	}
	for _, s := range c.Steps[1:] {
		if s.State != StepOpen || s.Text != "nicht geprüft" || s.Do != "" {
			t.Fatalf("nach dem Fehler: %+v", s)
		}
	}
}

func TestChainWLANIsNoCable(t *testing.T) {
	sys := chainSystem(t)
	inner := sys.Interfaces
	sys.Interfaces = func() ([]net.Interface, error) {
		list, _ := inner()
		return []net.Interface{list[0], list[2], list[3]}, nil // only WLAN and VPN
	}
	if k := step(t, newState().Info(sys, "", "", "").Chain, "netz"); k.State != StepFailed {
		t.Fatalf("%+v", k)
	}
}

func TestChainDNSAndVPNServer(t *testing.T) {
	sys := chainSystem(t)
	sys.Lookup = func(context.Context, string) ([]string, error) {
		return nil, &net.DNSError{Err: "no such host", Name: "vpn.example.com", IsNotFound: true}
	}
	c := probed(t, sys, newState()).Chain
	if d := step(t, c, "dns"); d.State != StepFailed || d.Text != "vpn.example.com nicht auflösbar" {
		t.Fatalf("%+v", d)
	}

	sys = chainSystem(t)
	sys.Dial = func(context.Context, string) error { return context.DeadlineExceeded }
	c = probed(t, sys, newState()).Chain
	v := step(t, c, "vpnserver")
	if v.State != StepFailed || v.Detail != "vpn.example.com:443" || v.Do != "Firewall bzw. VPN-Richtlinie zu vpn.example.com prüfen" {
		t.Fatalf("%+v", v)
	}
	if step(t, c, "vpnanmeldung").State != StepOpen {
		t.Fatal("nach VPN-Server-Fehler nicht weiter prüfen")
	}
}

func TestChainEnrolmentReason(t *testing.T) {
	sys := chainSystem(t)
	if err := os.MkdirAll(sys.VPNConf.EnrolDir, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(sys.VPNConf.ErrorFile, []byte("Anmeldedaten ungültig oder abgelaufen\x1b[31m\nzweite Zeile\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	sys.Unit = func(name string) (Unit, error) {
		if name == "anmelden.service" {
			return Unit{Load: "loaded", Active: "activating", Result: "exit-code", Restarts: 3}, nil
		}
		return running, nil
	}
	c := probed(t, sys, newState()).Chain
	e := step(t, c, "vpnanmeldung")
	if e.State != StepFailed || e.Text != "fehlgeschlagen: Anmeldedaten ungültig oder abgelaufen[31m (3 Versuche)" || e.Do == "" {
		t.Fatalf("%+v", e)
	}
}

func TestChainVPNNotConnected(t *testing.T) {
	sys := chainSystem(t)
	inner := sys.Interfaces
	sys.Interfaces = func() ([]net.Interface, error) { list, _ := inner(); return list[:3], nil }
	c := probed(t, sys, newState()).Chain
	if v := step(t, c, "vpnverbindung"); v.State != StepFailed || !strings.Contains(v.Do, "VPN-Verwaltung") {
		t.Fatalf("%+v", v)
	}
}

func TestChainManagementCertAndClock(t *testing.T) {
	sys := chainSystem(t)
	sys.Clock = func() (time.Time, bool, error) { return time.Date(2025, 1, 1, 0, 0, 0, 0, time.UTC), false, nil }
	sys.Get = func(context.Context, string) (int, error) {
		return 0, fmt.Errorf("tls: %w", x509.UnknownAuthorityError{})
	}
	c := probed(t, sys, newState()).Chain
	if u := step(t, c, "uhr"); u.State != StepWarning {
		t.Fatalf("%+v", u)
	}
	v := step(t, c, "verwaltung")
	if v.State != StepFailed || v.Text != "Zertifikat des Servers ungültig oder nicht vertrauenswürdig" || v.Do != "Uhrzeit des Players prüfen (NTP, UDP 123)" {
		t.Fatalf("%+v", v)
	}

	sys = chainSystem(t)
	sys.Get = func(context.Context, string) (int, error) { return 502, nil }
	v = step(t, probed(t, sys, newState()).Chain, "verwaltung")
	if v.State != StepFailed || v.Text != "Server antwortet mit Fehler 502" || !strings.Contains(v.Do, "Reverse Proxy") {
		t.Fatalf("%+v", v)
	}
}

func TestChainPairingAndGateway(t *testing.T) {
	sys := chainSystem(t)
	s := newState()
	c := probed(t, sys, s).Chain
	if k := step(t, c, "kopplung"); k.State != StepWarning || k.Text != "wartet auf Kopplung" {
		t.Fatalf("%+v", k)
	}
	if g := step(t, c, "gateway"); g.State != StepOpen {
		t.Fatalf("%+v", g)
	}
	s.SetPaired("wss://gateway.example.com:8443/v1/verbinden")
	s.SetError(&net.OpError{Op: "dial", Err: os.NewSyscallError("connect", syscall.ECONNREFUSED)})
	g := step(t, s.Info(sys, "", "", "").Chain, "gateway")
	if g.State != StepFailed || g.Do != "Dienst auf gateway.example.com prüfen (läuft er, richtiger Port?)" || g.Detail == "" {
		t.Fatalf("%+v", g)
	}
}

func TestChainWithoutVPN(t *testing.T) {
	sys := chainSystem(t)
	sys.VPNConf = VPNConfig{}
	var asked string
	sys.Lookup = func(_ context.Context, host string) ([]string, error) {
		asked = host
		return []string{"198.51.100.7"}, nil
	}
	c := probed(t, sys, newState()).Chain
	if strings.Contains(ids(c), "vpn") || asked != "signage.example.com" {
		t.Fatalf("%s / %s", ids(c), asked)
	}
}

func TestVPNWithoutServerSkipsLookup(t *testing.T) {
	sys := chainSystem(t)
	sys.VPNConf.Server = ""
	sys.Lookup = func(context.Context, string) ([]string, error) { t.Fatal("kein Name zu prüfen"); return nil, nil }
	c := probed(t, sys, newState()).Chain
	if d := step(t, c, "dns"); d.State != StepOK || d.Text != "Server 10.0.0.53" {
		t.Fatalf("%+v", d)
	}
	if strings.Contains(ids(c), "vpnserver") {
		t.Fatal("ohne Server-Adresse kein Schritt VPN-Server")
	}
}

func TestHistory(t *testing.T) {
	sys := chainSystem(t)
	s := newState()
	sys.Get = func(context.Context, string) (int, error) { return 0, context.DeadlineExceeded }
	_ = probed(t, sys, s)
	_ = s.Info(sys, "", "", "") // unchanged: no new entry
	sys.Get = func(context.Context, string) (int, error) { return 200, nil }
	s.SetPaired("wss://gateway.example.com:8443/v1/verbinden")
	s.SetConnected(true)
	h := probed(t, sys, s).History
	var texts []string
	for _, e := range h {
		texts = append(texts, e.Text)
	}
	want := "Prüfung ohne Fehler|Mit dem Gateway verbunden|Gekoppelt|Prüfung: Verwaltung: Zeitüberschreitung – keine Antwort vom Server"
	if strings.Join(texts, "|") != want {
		t.Fatalf("%q", texts)
	}
	for i := 0; i < 20; i++ {
		s.SetError(errors.New(strings.Repeat("x", i)))
		s.SetError(Message("Fehler " + strings.Repeat("x", i)))
	}
	if n := len(s.Info(sys, "", "", "").History); n != maxEvents {
		t.Fatalf("%d Einträge", n)
	}
}

func TestDNSServersAndSpeed(t *testing.T) {
	sys := chainSystem(t)
	if got := sys.DNSServers(); len(got) != 1 || got[0] != "10.0.0.53" {
		t.Fatalf("%v", got)
	}
	for in, want := range map[string]string{"100": "100 Mbit/s", "2500": "2500 Mbit/s", "10000": "10 Gbit/s", "-1": "", "x": ""} {
		if err := os.WriteFile(filepath.Join(sys.NetDir, "enp2s0", "speed"), []byte(in), 0o644); err != nil {
			t.Fatal(err)
		}
		if got := sys.speed("enp2s0"); got != want {
			t.Errorf("%s: %q", in, got)
		}
	}
}

func TestVPNErrorIsCut(t *testing.T) {
	sys := chainSystem(t)
	if sys.VPNError() != "" {
		t.Fatal("ohne Datei leer")
	}
	if err := os.WriteFile(sys.VPNConf.ErrorFile, []byte(strings.Repeat("ä", 200)), 0o644); err != nil {
		t.Fatal(err)
	}
	if r := []rune(sys.VPNError()); len(r) != 121 {
		t.Fatalf("%d Zeichen", len(r))
	}
}

func TestProbeRealHelpers(t *testing.T) {
	// dial and get against a closed port: an error, no panic.
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	if err := dial(ctx, "127.0.0.1:1"); err == nil {
		t.Fatal("Port 1 offen?")
	}
	if _, err := get(ctx, "http://127.0.0.1:1/"); err == nil {
		t.Fatal("Abruf ohne Dienst gelungen?")
	}
	if _, _, ok := hostPort("::kaputt"); ok {
		t.Fatal("kaputte URL angenommen")
	}
	if h, a, _ := hostPort("http://signage.example.com"); h != "signage.example.com" || a != "signage.example.com:80" {
		t.Fatalf("%s %s", h, a)
	}
}

func TestChainResolverDown(t *testing.T) {
	sys := chainSystem(t)
	if err := os.Remove(sys.ResolvFile); err != nil {
		t.Fatal(err)
	}
	c := probed(t, sys, newState()).Chain
	d := step(t, c, "dns")
	if d.State != StepFailed || d.Text != "DNS-Dienst läuft nicht (systemd-resolved)" || !strings.Contains(d.Do, "systemctl status systemd-resolved") {
		t.Fatalf("%+v", d)
	}
}

func TestChainNoDNSFromDHCP(t *testing.T) {
	sys := chainSystem(t)
	if err := os.WriteFile(sys.ResolvFile, []byte("# kein Server\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if d := step(t, probed(t, sys, newState()).Chain, "dns"); d.State != StepFailed || d.Text != "kein DNS-Server per DHCP" {
		t.Fatalf("%+v", d)
	}
}

func TestChainWLAN(t *testing.T) {
	sys := chainSystem(t)
	sys.WLAN = WLANConfig{SSID: "Test A"}
	sys.WirelessFile = filepath.Join(t.TempDir(), "wireless")
	if err := os.WriteFile(sys.WirelessFile, []byte("Inter-| sta-|   Quality        |   Discarded packets\n face | tus | link level noise |  nwid  crypt\n wlan0: 0000   48.  -62.  -256        0      0\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	inner := sys.Interfaces
	innerAddrs := sys.Addrs
	sys.Interfaces = func() ([]net.Interface, error) {
		list, _ := inner()
		list[1].Flags = net.FlagUp // cable out
		return list, nil
	}
	sys.Addrs = func(i net.Interface) ([]net.Addr, error) {
		if i.Name == "wlan0" {
			return []net.Addr{&net.IPNet{IP: net.ParseIP("10.0.1.7").To4(), Mask: net.CIDRMask(24, 32)}}, nil
		}
		return innerAddrs(i)
	}
	c := probed(t, sys, newState()).Chain
	n := step(t, c, "netz")
	if n.State != StepOK || n.Text != "WLAN „Test A“ verbunden · -62 dBm" || n.Detail != "wlan0 · 52:54:00:aa:bb:cc" {
		t.Fatalf("%+v", n)
	}
	if ip := step(t, c, "ip"); ip.Text != "10.0.1.7/24" {
		t.Fatalf("%+v", ip)
	}

	// WLAN configured, not connected, no cable
	sys.Interfaces = func() ([]net.Interface, error) {
		list, _ := inner()
		list[1].Flags = net.FlagUp
		list[2].Flags = net.FlagUp
		return list, nil
	}
	n = step(t, probed(t, sys, newState()).Chain, "netz")
	if n.State != StepFailed || n.Text != "kein Kabel, WLAN „Test A“ nicht verbunden" || !strings.Contains(n.Do, "Passwort") {
		t.Fatalf("%+v", n)
	}
	// no WLAN card at all
	sys.Interfaces = func() ([]net.Interface, error) {
		list, _ := inner()
		list[1].Flags = net.FlagUp
		return []net.Interface{list[0], list[1], list[3]}, nil
	}
	n = step(t, probed(t, sys, newState()).Chain, "netz")
	if n.Text != "kein Kabel und keine WLAN-Karte erkannt" {
		t.Fatalf("%+v", n)
	}
}

func TestSignalOhneDatei(t *testing.T) {
	sys := chainSystem(t)
	if _, ok := sys.signal("wlan0"); ok {
		t.Fatal("ohne Datei kein Signal")
	}
}

func TestNetzKabelMitVPN(t *testing.T) {
	sys := chainSystem(t)
	n := sys.Netz()
	if n.Art != "kabel" || n.Schnittstelle != "enp2s0" || n.Adresse != "10.0.0.23/24" ||
		n.Router != "10.0.0.1" || n.Geschwindigkeit != "1 Gbit/s" || n.SSID != "" {
		t.Fatalf("%+v", n)
	}
	if n.VPN == "" {
		t.Fatalf("VPN fehlt: %+v", n)
	}
}

func TestNetzWLANOhneVPN(t *testing.T) {
	sys := chainSystem(t)
	sys.VPNConf = VPNConfig{}
	sys.WLAN = WLANConfig{SSID: "Test A"}
	if err := os.WriteFile(sys.RouteFile, []byte("Iface\tDestination\tGateway\nwlan0\t00000000\t0100000A\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	n := sys.Netz()
	if n.Art != "wlan" || n.SSID != "Test A" || n.Geschwindigkeit != "" || n.Adresse != "" || n.VPN != "" {
		t.Fatalf("%+v", n)
	}
}

func TestNetzOhneRoute(t *testing.T) {
	sys := chainSystem(t)
	sys.VPNConf = VPNConfig{}
	sys.RouteFile = filepath.Join(t.TempDir(), "fehlt")
	if n := sys.Netz(); n != (Netz{}) {
		t.Fatalf("%+v", n)
	}
}
