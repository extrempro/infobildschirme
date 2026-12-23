// Package config reads the agent's settings from the environment (systemd
// EnvironmentFile /etc/infobildschirme/agent.env). All names start with INFOBILDSCHIRME_.
package config

import (
	"errors"
	"fmt"
	"net"
	"net/url"
	"regexp"
	"strings"

	"github.com/extrempro/infobildschirme/agent/internal/control"
	"github.com/extrempro/infobildschirme/agent/internal/pairing"
)

// Config holds all settings.
type Config struct {
	// ServerURL is the admin server for pairing, e.g. https://signage.example.com.
	ServerURL string
	DataDir   string
	// DisplayDir holds the rotation for the kiosk (readable by the kiosk user); empty = none.
	DisplayDir string
	// RunDir holds runtime files for other services (health check after an update).
	RunDir string
	// UpdateDir holds a downloaded image update until infobildschirme-update.service writes
	// it; UpdateRoot is the root CA in the image that update packages are checked against.
	UpdateDir, UpdateRoot string
	// UpdateNow installs image updates at once instead of in the night window 1–3 o'clock
	// (staging device, tests).
	UpdateNow bool
	// Listen is the local address for the kiosk; must be a loopback address.
	Listen   string
	WebDir   string
	LogoPath string
	// Image identifies the OS image in the hello message.
	Image string
	// ImageVersion is the version of the agent in the image; it differs from the running one
	// when an agent package runs (set by „infobildschirme-agent start“). Empty = the same.
	ImageVersion string
	// BasisFile holds the number of the interface the image offers to agent packages.
	BasisFile string
	// NightOnly loads large videos only between 1 and 5 o'clock (spec 6.5); off until
	// the admin UI can request "sofort".
	NightOnly bool
	Actions   control.Enabled
	// MDCPort is the serial port of a Samsung display (MDC); empty = search (package anzeige).
	MDCPort string
	// VPNServices and VPNInterface describe an optional VPN client for the info panel
	// (written by os-image/build.sh from bau.conf into vpn.env); empty = no VPN.
	VPNServices  []string
	VPNInterface string
	// VPNServer is the address of the VPN server for the reachability test (optional).
	VPNServer string
	// WLANSSID is the name of the WLAN of the image, for the info panel (optional).
	WLANSSID string
}

// validUnit accepts systemd unit names like vpn.service.
func validUnit(s string) bool {
	if len(s) == 0 || len(s) > 100 || strings.HasPrefix(s, "-") || !strings.Contains(s, ".") {
		return false
	}
	for _, r := range s {
		if !(r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' || strings.ContainsRune("-_.@:", r)) {
			return false
		}
	}
	return true
}

func validInterface(s string) bool {
	if len(s) > 15 {
		return false
	}
	for _, r := range s {
		if !(r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' || strings.ContainsRune("-_.", r)) {
			return false
		}
	}
	return true
}

const prefix = "INFOBILDSCHIRME_"

// mdcPortRe: a serial port below /dev (onboard ttyS, USB adapter, serial/by-id).
var mdcPortRe = regexp.MustCompile(`^/dev/[A-Za-z0-9/._:-]{1,120}$`)

func flag(get func(name, def string) string, name string) (bool, error) {
	switch v := strings.ToLower(get(name, "0")); v {
	case "1", "true", "ja":
		return true, nil
	case "0", "false", "nein":
		return false, nil
	default:
		return false, fmt.Errorf("%s%s: %q ist weder 1 noch 0", prefix, name, v)
	}
}

// Load reads the configuration; getenv is os.Getenv.
func Load(getenv func(string) string) (*Config, error) {
	get := func(name, def string) string {
		if v := strings.TrimSpace(getenv(prefix + name)); v != "" {
			return v
		}
		return def
	}
	c := &Config{
		ServerURL:    get("SERVER_URL", ""),
		DataDir:      get("DATA_DIR", "/var/lib/infobildschirme"),
		DisplayDir:   get("ANZEIGE_DIR", "/var/lib/infobildschirme-anzeige"),
		RunDir:       get("RUN_DIR", "/run/infobildschirme"),
		UpdateDir:    get("UPDATE_DIR", "/var/lib/infobildschirme-update"),
		UpdateRoot:   get("UPDATE_WURZEL", "/etc/infobildschirme/update-wurzel.pem"),
		Listen:       get("LISTEN", "127.0.0.1:8173"),
		WebDir:       get("WEB_DIR", "/usr/share/infobildschirme/player"),
		LogoPath:     get("LOGO", "/etc/infobildschirme/logo.svg"),
		Image:        get("IMAGE", "unbekannt"),
		ImageVersion: get("IMAGE_VERSION", ""),
		BasisFile:    get("BASIS_DATEI", "/usr/lib/infobildschirme/basis"),
		Actions:      control.Enabled{CECDevice: get("CEC_DEVICE", "")},
		MDCPort:      get("MDC_PORT", ""),
	}
	// The programs behind these actions are fixed (package control); the settings only
	// switch them on.
	var err error
	if c.Actions.Reboot, err = flag(get, "REBOOT"); err != nil {
		return nil, err
	}
	if c.Actions.KioskRestart, err = flag(get, "KIOSK_RESTART"); err != nil {
		return nil, err
	}
	if c.NightOnly, err = flag(get, "NIGHT_ONLY"); err != nil {
		return nil, err
	}
	if c.UpdateNow, err = flag(get, "UPDATE_SOFORT"); err != nil {
		return nil, err
	}
	if c.Actions.CECDevice != "" && !control.ValidCECDevice(c.Actions.CECDevice) {
		return nil, errors.New(prefix + "CEC_DEVICE muss ein Gerät wie /dev/cec0 sein")
	}
	if c.MDCPort != "" && !mdcPortRe.MatchString(c.MDCPort) {
		return nil, errors.New(prefix + "MDC_PORT muss eine Schnittstelle wie /dev/ttyS0 sein")
	}
	if c.ServerURL == "" {
		return nil, errors.New(prefix + "SERVER_URL fehlt (Adresse der Verwaltung, z. B. https://signage.example.com)")
	}
	if _, err := pairing.CheckServerURL(c.ServerURL); err != nil {
		return nil, err
	}
	host, _, err := net.SplitHostPort(c.Listen)
	if err != nil {
		return nil, fmt.Errorf("%sLISTEN: %w", prefix, err)
	}
	if ip := net.ParseIP(host); ip == nil || !ip.IsLoopback() {
		return nil, errors.New(prefix + "LISTEN muss eine lokale Adresse sein (127.0.0.1:Port)")
	}
	c.VPNServices = strings.Fields(get("VPN_DIENSTE", ""))
	for _, u := range c.VPNServices {
		if !validUnit(u) {
			return nil, fmt.Errorf("%sVPN_DIENSTE: %q ist kein Dienstname wie vpn.service", prefix, u)
		}
	}
	c.VPNInterface = get("VPN_SCHNITTSTELLE", "")
	if !validInterface(c.VPNInterface) {
		return nil, errors.New(prefix + "VPN_SCHNITTSTELLE: ungültiger Name einer Schnittstelle")
	}
	c.WLANSSID = get("WLAN_SSID", "")
	if len(c.WLANSSID) > 32 || strings.ContainsFunc(c.WLANSSID, func(r rune) bool { return r < 0x20 || r == 0x7f }) {
		return nil, errors.New(prefix + "WLAN_SSID: höchstens 32 Zeichen, keine Steuerzeichen")
	}
	if c.VPNServer = get("VPN_SERVER", ""); c.VPNServer != "" {
		u, err := url.Parse(c.VPNServer)
		if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Hostname() == "" || u.User != nil {
			return nil, errors.New(prefix + "VPN_SERVER muss eine Adresse wie https://vpn.example.com sein")
		}
	}
	if len(c.Image) > 80 {
		c.Image = c.Image[:80]
	}
	return c, nil
}
