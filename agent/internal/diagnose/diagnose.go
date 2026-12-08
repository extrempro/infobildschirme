// Package diagnose collects what the IT needs on site when a player does not connect
// (spec 3.3, info panel): network interfaces, default route, server and gateway
// address, pairing and connection state and the last error in plain German. It holds
// no secrets: no keys, tokens or pairing codes.
package diagnose

import (
	"bufio"
	"context"
	"crypto/tls"
	"crypto/x509"
	"encoding/hex"
	"errors"
	"net"
	"os"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

// Message is an error whose text is meant for the display as it is.
type Message string

func (m Message) Error() string { return string(m) }

// State is safe for concurrent use.
type State struct {
	mu        sync.Mutex
	server    string
	gateway   string
	paired    bool
	connected bool
	err       string
	since     time.Time
	// Now is time.Now; replaceable in tests.
	Now func() time.Time
}

func (s *State) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

// SetServer records the admin server address.
func (s *State) SetServer(url string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.server = url
}

// SetPaired records a finished pairing and the gateway address from it.
func (s *State) SetPaired(gateway string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.paired, s.gateway = true, gateway
}

// SetConnected records the gateway connection; a connection clears the error.
func (s *State) SetConnected(on bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.connected = on
	if on {
		s.err, s.since = "", time.Time{}
	}
}

// SetError records the last error (nil clears it). The time is the first occurrence of
// the same text, so the panel shows how long the problem has lasted.
func (s *State) SetError(err error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err == nil {
		s.err, s.since = "", time.Time{}
		return
	}
	text := Explain(err)
	if text != s.err {
		s.err, s.since = text, s.now()
	}
}

// Explain turns an error into a short German text without technical details.
func Explain(err error) string {
	var msg Message
	var status interface{ StatusCode() int }
	var dns *net.DNSError
	var unknown x509.UnknownAuthorityError
	var invalid x509.CertificateInvalidError
	var host x509.HostnameError
	var verify *tls.CertificateVerificationError
	var netErr net.Error
	switch {
	case errors.As(err, &msg):
		return string(msg)
	case errors.As(err, &status):
		return "Server antwortet mit Fehler " + strconv.Itoa(status.StatusCode())
	case errors.As(err, &dns):
		return "Server-Adresse nicht auflösbar (DNS)"
	case errors.As(err, &unknown), errors.As(err, &invalid), errors.As(err, &host), errors.As(err, &verify):
		return "Zertifikat des Servers ungültig oder nicht vertrauenswürdig"
	case errors.Is(err, syscall.ECONNREFUSED):
		return "Verbindung abgelehnt – Dienst am Server nicht erreichbar"
	case errors.Is(err, syscall.ENETUNREACH), errors.Is(err, syscall.EHOSTUNREACH):
		return "Netz oder Server nicht erreichbar (keine Route)"
	case errors.Is(err, context.DeadlineExceeded), errors.As(err, &netErr) && netErr.Timeout():
		return "Zeitüberschreitung – keine Antwort vom Server"
	default:
		return "Verbindung fehlgeschlagen"
	}
}

// Interface is one network interface for the panel.
type Interface struct {
	Name      string   `json:"name"`
	MAC       string   `json:"mac,omitempty"`
	Active    bool     `json:"aktiv"`
	Addresses []string `json:"adressen"`
}

// System is how the package reads the machine; replaceable in tests.
type System struct {
	Interfaces func() ([]net.Interface, error)
	Addrs      func(net.Interface) ([]net.Addr, error)
	// RouteFile is /proc/net/route.
	RouteFile string
	Hostname  func() (string, error)
	// VPN (optional): configuration, unit state and whether a path exists.
	VPNConf VPNConfig
	Unit    func(name string) (Unit, error)
	Exists  func(path string) bool
	// Clock returns the system time and whether it is synchronised (NTP).
	Clock func() (time.Time, bool, error)
}

// Default reads the real machine.
func Default() System {
	return System{
		Interfaces: net.Interfaces,
		Addrs:      func(i net.Interface) ([]net.Addr, error) { return i.Addrs() },
		RouteFile:  "/proc/net/route",
		Hostname:   os.Hostname,
		Unit:       systemdUnit,
		Exists:     exists,
		Clock: func() (time.Time, bool, error) {
			ok, err := kernelSynced()
			return time.Now(), ok, err
		},
	}
}

// ListInterfaces returns all interfaces except loopback, with IPv4 and global IPv6
// addresses (no link-local).
func (sys System) ListInterfaces() []Interface {
	list, err := sys.Interfaces()
	if err != nil {
		return nil
	}
	out := []Interface{}
	for _, i := range list {
		if i.Flags&net.FlagLoopback != 0 {
			continue
		}
		e := Interface{Name: i.Name, MAC: i.HardwareAddr.String(), Active: i.Flags&net.FlagUp != 0 && i.Flags&net.FlagRunning != 0, Addresses: []string{}}
		addrs, _ := sys.Addrs(i)
		for _, a := range addrs {
			ipn, ok := a.(*net.IPNet)
			if !ok || ipn.IP.IsLinkLocalUnicast() {
				continue
			}
			ones, _ := ipn.Mask.Size()
			e.Addresses = append(e.Addresses, ipn.IP.String()+"/"+strconv.Itoa(ones))
		}
		out = append(out, e)
	}
	return out
}

// DefaultRoute returns the IPv4 default gateway from /proc/net/route ("" = none).
func (sys System) DefaultRoute() string {
	f, err := os.Open(sys.RouteFile)
	if err != nil {
		return ""
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	sc.Scan() // header
	for sc.Scan() {
		fields := strings.Fields(sc.Text())
		if len(fields) < 3 || fields[1] != "00000000" {
			continue
		}
		raw, err := hex.DecodeString(fields[2])
		if err != nil || len(raw) != 4 {
			continue
		}
		// little endian
		return net.IPv4(raw[3], raw[2], raw[1], raw[0]).String() + " (" + fields[0] + ")"
	}
	return ""
}

// Info is the answer of GET /api/diagnose.
type Info struct {
	Hostname   string      `json:"rechnername"`
	Interfaces []Interface `json:"schnittstellen"`
	Route      string      `json:"router,omitempty"`
	VPN        *VPNStatus  `json:"vpn,omitempty"`
	Server     string      `json:"server"`
	Gateway    string      `json:"gateway,omitempty"`
	Paired     bool        `json:"gekoppelt"`
	Connected  bool        `json:"verbunden"`
	Error      string      `json:"fehler,omitempty"`
	ErrorSince string      `json:"fehler_seit,omitempty"`
	// Time is the system time (UTC); Synced only when the kernel says so.
	Time     string `json:"uhrzeit"`
	Synced   bool   `json:"synchronisiert"`
	Agent    string `json:"agent"`
	Image    string `json:"image"`
	Manifest string `json:"manifest,omitempty"`
}

// Info builds the panel content.
func (s *State) Info(sys System, agent, image, manifest string) Info {
	host, _ := sys.Hostname()
	s.mu.Lock()
	info := Info{
		Server: s.server, Gateway: s.gateway, Paired: s.paired, Connected: s.connected,
		Error: s.err, Agent: agent, Image: image, Manifest: manifest,
	}
	if !s.since.IsZero() {
		info.ErrorSince = s.since.UTC().Format(time.RFC3339)
	}
	s.mu.Unlock()
	info.Hostname = host
	info.Interfaces = sys.ListInterfaces()
	info.Route = sys.DefaultRoute()
	info.VPN = sys.VPN(info.Interfaces)
	if sys.Clock != nil {
		now, synced, err := sys.Clock()
		info.Time = now.UTC().Format(time.RFC3339)
		info.Synced = err == nil && synced
	}
	return info
}
