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
	if c.DataDir != "/var/lib/infobildschirme" || c.Listen != "127.0.0.1:8173" || c.NightOnly || len(c.Commands.Reboot) != 0 {
		t.Fatalf("Vorgaben: %+v", c)
	}
}

func TestLoadCommandsAndFlags(t *testing.T) {
	c, err := Load(env(map[string]string{
		"INFOBILDSCHIRME_SERVER_URL":        "http://localhost:4173",
		"INFOBILDSCHIRME_REBOOT_CMD":        "systemctl reboot",
		"INFOBILDSCHIRME_KIOSK_RESTART_CMD": " systemctl restart  infobildschirme-kiosk.service ",
		"INFOBILDSCHIRME_NIGHT_ONLY":        "1",
		"INFOBILDSCHIRME_IMAGE":             strings.Repeat("x", 100),
	}))
	if err != nil {
		t.Fatal(err)
	}
	if strings.Join(c.Commands.KioskRestart, "|") != "systemctl|restart|infobildschirme-kiosk.service" || !c.NightOnly || len(c.Image) != 80 {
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
	}
	for name, m := range cases {
		if _, err := Load(env(m)); err == nil {
			t.Errorf("%s: angenommen", name)
		}
	}
}
