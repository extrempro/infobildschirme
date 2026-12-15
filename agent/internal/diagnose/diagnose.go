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
	errKind   Kind
	since     time.Time
	probes    Probes
	events    []Event
	lastFirst string
	probing   sync.Mutex
	// Now is time.Now; replaceable in tests.
	Now func() time.Time
}

// Event is one entry of the history in the panel.
type Event struct {
	Time string `json:"zeit"`
	Text string `json:"text"`
}

const maxEvents = 10

// event adds to the history (newest first); the caller holds s.mu.
func (s *State) event(text string) {
	e := Event{Time: s.now().UTC().Format(time.RFC3339), Text: text}
	s.events = append([]Event{e}, s.events...)
	if len(s.events) > maxEvents {
		s.events = s.events[:maxEvents]
	}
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
	if !s.paired {
		s.event("Gekoppelt")
	}
	s.paired, s.gateway = true, gateway
}

// SetConnected records the gateway connection; a connection clears the error.
func (s *State) SetConnected(on bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if on && !s.connected {
		s.event("Mit dem Gateway verbunden")
	}
	if !on && s.connected {
		s.event("Verbindung zum Gateway getrennt")
	}
	s.connected = on
	if on {
		s.err, s.since, s.errKind = "", time.Time{}, KindOther
	}
}

// SetError records the last error (nil clears it). The time is the first occurrence of
// the same text, so the panel shows how long the problem has lasted.
// Connected says whether the gateway connection is up.
func (s *State) Connected() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.connected
}

func (s *State) SetError(err error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err == nil {
		s.err, s.since, s.errKind = "", time.Time{}, KindOther
		return
	}
	kind, text := Classify(err)
	if text != s.err {
		s.err, s.since, s.errKind = text, s.now(), kind
		s.event("Fehler: " + text)
	}
}

// Kind is the category of an error; it decides the text and what to do.
type Kind int

// Error categories.
const (
	KindOther Kind = iota
	KindMessage
	KindStatus
	KindDNS
	KindCert
	KindRefused
	KindUnreachable
	KindTimeout
)

// Classify sorts an error into a category with a short German text (no technical details).
func Classify(err error) (Kind, string) {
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
		return KindMessage, string(msg)
	case errors.As(err, &status):
		return KindStatus, "Server antwortet mit Fehler " + strconv.Itoa(status.StatusCode())
	case errors.As(err, &dns):
		return KindDNS, "Server-Adresse nicht auflösbar (DNS)"
	case errors.As(err, &unknown), errors.As(err, &invalid), errors.As(err, &host), errors.As(err, &verify):
		return KindCert, "Zertifikat des Servers ungültig oder nicht vertrauenswürdig"
	case errors.Is(err, syscall.ECONNREFUSED):
		return KindRefused, "Verbindung abgelehnt – Dienst am Server nicht erreichbar"
	case errors.Is(err, syscall.ENETUNREACH), errors.Is(err, syscall.EHOSTUNREACH):
		return KindUnreachable, "Netz oder Server nicht erreichbar (keine Route)"
	case errors.Is(err, context.DeadlineExceeded), errors.As(err, &netErr) && netErr.Timeout():
		return KindTimeout, "Zeitüberschreitung – keine Antwort vom Server"
	default:
		return KindOther, "Verbindung fehlgeschlagen"
	}
}

// Explain turns an error into a short German text without technical details.
func Explain(err error) string {
	_, text := Classify(err)
	return text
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
	// WLAN from the image (os-image, bau.conf): its name; empty = no WLAN.
	WLAN WLANConfig
	// WirelessFile is /proc/net/wireless (signal level).
	WirelessFile string
	// NetDir is /sys/class/net, ResolvFile the resolv.conf with the DHCP servers.
	NetDir     string
	ResolvFile string
	// Active tests.
	Lookup func(ctx context.Context, host string) ([]string, error)
	Dial   func(ctx context.Context, addr string) error
	Get    func(ctx context.Context, url string) (int, error)
}

// Default reads the real machine.
func Default() System {
	return System{
		Interfaces:   net.Interfaces,
		Addrs:        func(i net.Interface) ([]net.Addr, error) { return i.Addrs() },
		RouteFile:    "/proc/net/route",
		Hostname:     os.Hostname,
		Unit:         systemdUnit,
		Exists:       exists,
		NetDir:       "/sys/class/net",
		WirelessFile: "/proc/net/wireless",
		ResolvFile:   "/run/systemd/resolve/resolv.conf",
		Lookup:       lookup,
		Dial:         dial,
		Get:          get,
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
	ip, iface := sys.defaultRoute()
	if ip == "" {
		return ""
	}
	return ip + " (" + iface + ")"
}

// defaultRoute returns gateway address and interface of the IPv4 default route.
func (sys System) defaultRoute() (string, string) {
	f, err := os.Open(sys.RouteFile)
	if err != nil {
		return "", ""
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
		return net.IPv4(raw[3], raw[2], raw[1], raw[0]).String(), fields[0]
	}
	return "", ""
}

// Netz is the network summary of the heartbeat (diagnosis in the admin UI, spec 6.4):
// the interface of the default route, its address and kind, and the VPN state. Never
// keys or error texts.
type Netz struct {
	// Art: "kabel" or "wlan"; empty without a default route.
	Art             string `json:"art,omitempty"`
	Schnittstelle   string `json:"schnittstelle,omitempty"`
	Adresse         string `json:"adresse,omitempty"`
	Router          string `json:"router,omitempty"`
	Geschwindigkeit string `json:"geschwindigkeit,omitempty"`
	SSID            string `json:"ssid,omitempty"`
	// VPN is the state of the VPN client (VPNStatus.State); empty without a client.
	VPN        string `json:"vpn,omitempty"`
	VPNAdresse string `json:"vpn_adresse,omitempty"`
}

// Netz reads the network summary.
func (sys System) Netz() Netz {
	var n Netz
	ifaces := sys.ListInterfaces()
	router, name := sys.defaultRoute()
	if name != "" {
		n.Router, n.Schnittstelle = router, name
		n.Art = "kabel"
		for _, w := range sys.wireless(ifaces) {
			if w.Name == name {
				n.Art = "wlan"
				n.SSID = sys.WLAN.SSID
			}
		}
		if n.Art == "kabel" {
			n.Geschwindigkeit = sys.speed(name)
		}
		for _, i := range ifaces {
			if i.Name == name && len(i.Addresses) > 0 {
				n.Adresse = i.Addresses[0]
			}
		}
	}
	if v := sys.VPN(ifaces); v != nil {
		n.VPN = v.State
		n.VPNAdresse = v.Address
	}
	return n
}

// WLANConfig is the WLAN of the image (only the name, never the key).
type WLANConfig struct {
	SSID string
}

// Info is the answer of GET /api/diagnose.
type Info struct {
	Hostname   string      `json:"rechnername"`
	Interfaces []Interface `json:"schnittstellen"`
	Route      string      `json:"router,omitempty"`
	VPN        *VPNStatus  `json:"vpn,omitempty"`
	Chain      Chain       `json:"pruefung"`
	History    []Event     `json:"verlauf"`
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
	// Drehung is the rotation of the picture the kiosk uses (degrees).
	Drehung int `json:"drehung"`
	// Geraet (manufacturer and model) and Display (how it is switched, off by the IT) – plain
	// facts for people on site, no security state (0.109.0).
	Geraet  string `json:"geraet,omitempty"`
	Display string `json:"display,omitempty"`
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
	in := chainInput{probes: s.probes, server: s.server, gateway: s.gateway, paired: s.paired,
		connected: s.connected, err: s.err, errKind: s.errKind}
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
	in.ifaces, in.route, in.dns, in.synced, in.vpn = info.Interfaces, info.Route, sys.DNSServers(), info.Synced, info.VPN
	in.resolver = sys.ResolvFile == "" || sys.Exists(sys.ResolvFile)
	info.Chain = sys.buildChain(in)

	s.mu.Lock()
	if first := firstProblem(info.Chain); first != s.lastFirst {
		if first == "" {
			s.event("Prüfung ohne Fehler")
		} else {
			s.event("Prüfung: " + first)
		}
		s.lastFirst = first
	}
	info.History = append([]Event{}, s.events...)
	s.mu.Unlock()
	return info
}

// Probe runs the active tests (DNS, VPN server, admin server) and keeps the result for
// the following Info calls. Only one run at a time; a second caller waits for it.
func (s *State) Probe(ctx context.Context, sys System) {
	s.probing.Lock()
	defer s.probing.Unlock()
	s.mu.Lock()
	server := s.server
	s.mu.Unlock()
	p := sys.Probe(ctx, server, s.now())
	s.mu.Lock()
	s.probes = p
	s.mu.Unlock()
}
