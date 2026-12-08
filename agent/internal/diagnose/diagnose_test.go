package diagnose

import (
	"context"
	"crypto/x509"
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"syscall"
	"testing"
	"time"
)

type statusErr int

func (e statusErr) Error() string   { return fmt.Sprintf("status %d", int(e)) }
func (e statusErr) StatusCode() int { return int(e) }

type timeoutErr struct{}

func (timeoutErr) Error() string   { return "i/o timeout" }
func (timeoutErr) Timeout() bool   { return true }
func (timeoutErr) Temporary() bool { return true }

func TestExplain(t *testing.T) {
	cases := []struct {
		err  error
		want string
	}{
		{Message("Gerät ist gesperrt"), "Gerät ist gesperrt"},
		{fmt.Errorf("Kopplung: %w", statusErr(404)), "Server antwortet mit Fehler 404"},
		{&net.OpError{Op: "dial", Err: &net.DNSError{Err: "no such host", Name: "signage.example.com"}}, "Server-Adresse nicht auflösbar (DNS)"},
		{fmt.Errorf("tls: %w", x509.UnknownAuthorityError{}), "Zertifikat des Servers ungültig oder nicht vertrauenswürdig"},
		{&net.OpError{Op: "dial", Err: os.NewSyscallError("connect", syscall.ECONNREFUSED)}, "Verbindung abgelehnt – Dienst am Server nicht erreichbar"},
		{&net.OpError{Op: "dial", Err: os.NewSyscallError("connect", syscall.EHOSTUNREACH)}, "Netz oder Server nicht erreichbar (keine Route)"},
		{fmt.Errorf("post: %w", context.DeadlineExceeded), "Zeitüberschreitung – keine Antwort vom Server"},
		{&net.OpError{Op: "read", Err: timeoutErr{}}, "Zeitüberschreitung – keine Antwort vom Server"},
		{errors.New("irgendwas mit /geheim/pfad"), "Verbindung fehlgeschlagen"},
	}
	for _, c := range cases {
		if got := Explain(c.err); got != c.want {
			t.Errorf("%v: %q, erwartet %q", c.err, got, c.want)
		}
	}
}

func TestStateErrorKeepsFirstTimeAndConnectClears(t *testing.T) {
	now := time.Date(2026, 1, 23, 10, 0, 0, 0, time.UTC)
	s := &State{Now: func() time.Time { return now }}
	s.SetServer("https://signage.example.com")
	s.SetError(statusErr(502))
	now = now.Add(time.Minute)
	s.SetError(statusErr(502))
	sys := fakeSystem(t, nil)
	info := s.Info(sys, "agent/test", "image/test", "")
	if info.Error != "Server antwortet mit Fehler 502" || info.ErrorSince != "2026-01-23T10:00:00Z" || info.Server != "https://signage.example.com" {
		t.Fatalf("%+v", info)
	}
	s.SetPaired("wss://signage.example.com:8443/v1/verbinden")
	s.SetConnected(true)
	info = s.Info(sys, "agent/test", "image/test", "v1")
	if info.Error != "" || info.ErrorSince != "" || !info.Paired || !info.Connected || info.Gateway == "" || info.Manifest != "v1" {
		t.Fatalf("%+v", info)
	}
	s.SetConnected(false)
	s.SetError(nil)
	if s.Info(sys, "", "", "").Connected {
		t.Fatal("noch verbunden")
	}
}

func fakeSystem(t *testing.T, route []byte) System {
	t.Helper()
	path := filepath.Join(t.TempDir(), "route")
	if route != nil {
		if err := os.WriteFile(path, route, 0o600); err != nil {
			t.Fatal(err)
		}
	}
	mac, _ := net.ParseMAC("52:54:00:12:1f:3e")
	return System{
		Interfaces: func() ([]net.Interface, error) {
			return []net.Interface{
				{Name: "lo", Flags: net.FlagUp | net.FlagLoopback},
				{Name: "enp2s0", HardwareAddr: mac, Flags: net.FlagUp | net.FlagRunning},
				{Name: "wt0", Flags: net.FlagUp},
			}, nil
		},
		Addrs: func(i net.Interface) ([]net.Addr, error) {
			switch i.Name {
			case "enp2s0":
				return []net.Addr{
					&net.IPNet{IP: net.ParseIP("10.0.0.23").To4(), Mask: net.CIDRMask(24, 32)},
					&net.IPNet{IP: net.ParseIP("fe80::1"), Mask: net.CIDRMask(64, 128)},
					&net.IPNet{IP: net.ParseIP("2001:db8::23"), Mask: net.CIDRMask(64, 128)},
				}, nil
			case "wt0":
				return []net.Addr{&net.IPNet{IP: net.ParseIP("100.64.0.5").To4(), Mask: net.CIDRMask(16, 32)}}, nil
			}
			return nil, nil
		},
		RouteFile: path,
		Hostname:  func() (string, error) { return "player-1f3e", nil },
	}
}

func TestInfoInterfacesAndRoute(t *testing.T) {
	route := []byte("Iface\tDestination\tGateway \tFlags\tRefCnt\tUse\tMetric\tMask\n" +
		"enp2s0\t0000000A\t00000000\t0001\t0\t0\t0\t00FFFFFF\n" +
		"enp2s0\t00000000\t0100000A\t0003\t0\t0\t100\t00000000\n")
	info := (&State{}).Info(fakeSystem(t, route), "", "", "")
	if info.Hostname != "player-1f3e" || info.Route != "10.0.0.1 (enp2s0)" {
		t.Fatalf("%+v", info)
	}
	if len(info.Interfaces) != 2 {
		t.Fatalf("Schnittstellen: %+v", info.Interfaces)
	}
	lan, vpn := info.Interfaces[0], info.Interfaces[1]
	if lan.Name != "enp2s0" || lan.MAC != "52:54:00:12:1f:3e" || !lan.Active ||
		len(lan.Addresses) != 2 || lan.Addresses[0] != "10.0.0.23/24" || lan.Addresses[1] != "2001:db8::23/64" {
		t.Fatalf("LAN: %+v", lan)
	}
	if vpn.Active || vpn.MAC != "" || vpn.Addresses[0] != "100.64.0.5/16" {
		t.Fatalf("VPN: %+v", vpn)
	}
}

func TestInfoWithoutRouteFile(t *testing.T) {
	if r := fakeSystem(t, nil).DefaultRoute(); r != "" {
		t.Fatalf("%q", r)
	}
}

func TestInfoClock(t *testing.T) {
	sys := fakeSystem(t, nil)
	at := time.Date(2026, 12, 8, 17, 5, 0, 0, time.FixedZone("x", 3600))
	sys.Clock = func() (time.Time, bool, error) { return at, true, nil }
	info := (&State{}).Info(sys, "", "", "")
	if info.Time != "2026-12-08T16:05:00Z" || !info.Synced {
		t.Fatalf("%+v", info)
	}
	sys.Clock = func() (time.Time, bool, error) { return at, true, errors.New("kaputt") }
	if (&State{}).Info(sys, "", "", "").Synced {
		t.Fatal("bei Fehler nicht synchronisiert")
	}
}

func TestKernelSynced(t *testing.T) {
	// Only that the call works without rights; the result depends on the machine.
	if _, err := kernelSynced(); err != nil {
		t.Fatal(err)
	}
}
