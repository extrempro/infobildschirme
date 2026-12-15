package config

import (
	"strings"
	"testing"
)

func env(m map[string]string) func(string) string {
	return func(k string) string { return m[k] }
}

func TestLoadDefaults(t *testing.T) {
	c, err := Load(env(map[string]string{"INFOBILDSCHIRME_SERVER_URL": "https://signage.example.com"}))
	if err != nil {
		t.Fatal(err)
	}
	if c.DataDir != "/var/lib/infobildschirme" || c.Listen != "127.0.0.1:8173" || c.NightOnly || c.Actions.Reboot || c.Actions.CECDevice != "" {
		t.Fatalf("Vorgaben: %+v", c)
	}
}

func TestLoadCommandsAndFlags(t *testing.T) {
	c, err := Load(env(map[string]string{
		"INFOBILDSCHIRME_SERVER_URL":    "http://localhost:4173",
		"INFOBILDSCHIRME_REBOOT":        "1",
		"INFOBILDSCHIRME_KIOSK_RESTART": "ja",
		"INFOBILDSCHIRME_CEC_DEVICE":    "/dev/cec0",
		"INFOBILDSCHIRME_NIGHT_ONLY":    "1",
		"INFOBILDSCHIRME_IMAGE":         strings.Repeat("x", 100),
	}))
	if err != nil {
		t.Fatal(err)
	}
	if !c.Actions.Reboot || !c.Actions.KioskRestart || c.Actions.CECDevice != "/dev/cec0" || !c.NightOnly || len(c.Image) != 80 {
		t.Fatalf("%+v", c)
	}
}

func TestLoadRejects(t *testing.T) {
	cases := map[string]map[string]string{
		"ohne Server":         {},
		"http ohne localhost": {"INFOBILDSCHIRME_SERVER_URL": "http://signage.example.com"},
		"offene Adresse":      {"INFOBILDSCHIRME_SERVER_URL": "https://signage.example.com", "INFOBILDSCHIRME_LISTEN": "0.0.0.0:8173"},
		"Hostname statt IP":   {"INFOBILDSCHIRME_SERVER_URL": "https://signage.example.com", "INFOBILDSCHIRME_LISTEN": "example.com:80"},
		"NIGHT_ONLY kaputt":   {"INFOBILDSCHIRME_SERVER_URL": "https://signage.example.com", "INFOBILDSCHIRME_NIGHT_ONLY": "vielleicht"},
		"Befehl statt Gerät":  {"INFOBILDSCHIRME_SERVER_URL": "https://signage.example.com", "INFOBILDSCHIRME_CEC_DEVICE": "/dev/cec0; reboot"},
	}
	for name, m := range cases {
		if _, err := Load(env(m)); err == nil {
			t.Errorf("%s: angenommen", name)
		}
	}
}

func TestLoadVPN(t *testing.T) {
	c, err := Load(env(map[string]string{
		"INFOBILDSCHIRME_SERVER_URL":        "https://signage.example.com",
		"INFOBILDSCHIRME_VPN_DIENSTE":       " vpn.service  vpn-helfer@eins.service ",
		"INFOBILDSCHIRME_VPN_SCHNITTSTELLE": "vpn0",
	}))
	if err != nil {
		t.Fatal(err)
	}
	if len(c.VPNServices) != 2 || c.VPNServices[1] != "vpn-helfer@eins.service" || c.VPNInterface != "vpn0" {
		t.Fatalf("%+v", c)
	}
	if c, _ := Load(env(map[string]string{"INFOBILDSCHIRME_SERVER_URL": "https://signage.example.com"})); len(c.VPNServices) != 0 || c.VPNInterface != "" {
		t.Fatalf("ohne VPN: %+v", c)
	}
	for _, bad := range []map[string]string{
		{"INFOBILDSCHIRME_VPN_DIENSTE": "--all"},
		{"INFOBILDSCHIRME_VPN_DIENSTE": "vpn.service;rm"},
		{"INFOBILDSCHIRME_VPN_DIENSTE": "ohne-punkt"},
		{"INFOBILDSCHIRME_VPN_SCHNITTSTELLE": "viel-zu-lange-schnittstelle"},
		{"INFOBILDSCHIRME_VPN_SCHNITTSTELLE": "vpn0 x"},
	} {
		bad["INFOBILDSCHIRME_SERVER_URL"] = "https://signage.example.com"
		if _, err := Load(env(bad)); err == nil {
			t.Errorf("angenommen: %v", bad)
		}
	}
}

func TestLoadVPNServer(t *testing.T) {
	base := map[string]string{"INFOBILDSCHIRME_SERVER_URL": "https://signage.example.com"}
	ok := map[string]string{"INFOBILDSCHIRME_VPN_SERVER": "https://vpn.example.com:33073"}
	for k, v := range base {
		ok[k] = v
	}
	c, err := Load(env(ok))
	if err != nil || c.VPNServer != "https://vpn.example.com:33073" {
		t.Fatalf("%v %+v", err, c)
	}
	for _, bad := range []string{"vpn.example.com", "ftp://vpn.example.com", "https://", "https://nutzer:pw@vpn.example.com"} {
		m := map[string]string{"INFOBILDSCHIRME_VPN_SERVER": bad}
		for k, v := range base {
			m[k] = v
		}
		if _, err := Load(env(m)); err == nil {
			t.Errorf("angenommen: %s", bad)
		}
	}
}

func TestLoadWLAN(t *testing.T) {
	base := map[string]string{"INFOBILDSCHIRME_SERVER_URL": "https://signage.example.com", "INFOBILDSCHIRME_WLAN_SSID": "Test A"}
	c, err := Load(env(base))
	if err != nil || c.WLANSSID != "Test A" {
		t.Fatalf("%v %+v", err, c)
	}
	for _, bad := range []string{"123456789012345678901234567890123", "a\nb"} {
		base["INFOBILDSCHIRME_WLAN_SSID"] = bad
		if _, err := Load(env(base)); err == nil {
			t.Errorf("angenommen: %q", bad)
		}
	}
}

func TestMDCPort(t *testing.T) {
	basis := map[string]string{"INFOBILDSCHIRME_SERVER_URL": "https://signage.example.com"}
	get := func(extra map[string]string) func(string) string {
		return func(k string) string {
			if v, ok := extra[k]; ok {
				return v
			}
			return basis[k]
		}
	}
	c, err := Load(get(map[string]string{"INFOBILDSCHIRME_MDC_PORT": "/dev/ttyS0"}))
	if err != nil || c.MDCPort != "/dev/ttyS0" {
		t.Fatalf("%v %v", c, err)
	}
	if _, err := Load(get(map[string]string{"INFOBILDSCHIRME_MDC_PORT": "/dev/ttyS0;reboot"})); err == nil {
		t.Fatal("ungültige Schnittstelle angenommen")
	}
	if c, _ := Load(get(nil)); c.MDCPort != "" {
		t.Fatal("ohne Angabe: Suche")
	}
}
