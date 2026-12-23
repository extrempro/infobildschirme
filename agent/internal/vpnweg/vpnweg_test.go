package vpnweg

import (
	"context"
	"errors"
	"fmt"
	"net/netip"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

var ziel = Ziel{Host: "gateway.signage.example.com", Adressen: []netip.Addr{netip.MustParseAddr("10.0.0.20")}}

func peers(p ...string) []byte {
	return []byte(`{"peers":{"total":3,"details":[` + strings.Join(p, ",") + `]},"relays":{"details":[{"uri":"rels://vpn.example.com"}]}}`)
}

func peer(ip, art string, netze ...string) string {
	n := `[]`
	if len(netze) > 0 {
		n = `["` + strings.Join(netze, `","`) + `"]`
	}
	return fmt.Sprintf(`{"fqdn":"x.vpn.example.com","ip":%q,"connectionType":%q,"networks":%s}`, ip, art, n)
}

func TestAuswerten(t *testing.T) {
	cases := []struct {
		name string
		raw  []byte
		want string
	}{
		{"Server ist selbst im VPN", peers(peer("100.64.0.7", "-"), peer("10.0.0.20", "P2P")), Direkt},
		{"über ein Netz, relayed", peers(peer("100.64.0.7", "P2P"), peer("100.64.0.1", "Relayed", "10.0.0.0/24")), Relay},
		{"genaueres Netz gewinnt", peers(peer("100.64.0.1", "Relayed", "10.0.0.0/8"), peer("100.64.0.2", "P2P", "10.0.0.0/24")), Direkt},
		{"Name statt Adresse", peers(peer("100.64.0.1", "Relayed", "gateway.signage.example.com")), Relay},
		{"Platzhalter-Name", peers(peer("100.64.0.1", "P2P", "*.signage.example.com")), Direkt},
		{"zwei gleiche Wege, einer verbunden", peers(peer("100.64.0.1", "-", "10.0.0.0/24"), peer("100.64.0.2", "P2P", "10.0.0.0/24")), Direkt},
		{"Weg zum Server steht nicht", peers(peer("100.64.0.1", "-", "10.0.0.0/24"), peer("100.64.0.2", "P2P")), ""},
		{"nur andere Geräte", peers(peer("100.64.0.7", "P2P"), peer("100.64.0.8", "Relayed")), ""},
		{"Vorgaberoute zählt nicht", peers(peer("100.64.0.7", "P2P", "0.0.0.0/0")), ""},
		{"keine Geräte", peers(), ""},
	}
	for _, c := range cases {
		got, err := Auswerten(c.raw, ziel)
		if err != nil || got != c.want {
			t.Errorf("%s: %q, %v", c.name, got, err)
		}
	}
	if _, err := Auswerten([]byte("Daemon status: Connected"), ziel); err == nil {
		t.Error("Text statt JSON angenommen")
	}
}

func TestBefehl(t *testing.T) {
	got, err := Befehl("vpn-client status --json")
	if err != nil || len(got) != 3 || got[0] != "vpn-client" {
		t.Fatalf("%v %v", got, err)
	}
	for _, s := range []string{"", "vpn; reboot", "vpn $(id)", "vpn  status", "-x", "vpn | sh", "vpn\nid"} {
		if _, err := Befehl(s); err == nil {
			t.Errorf("%q angenommen", s)
		}
	}
}

func TestZielAus(t *testing.T) {
	lookup := func(_ context.Context, h string) ([]string, error) {
		if h == "gateway.signage.example.com" {
			return []string{"10.0.0.20", "::ffff:10.0.0.21"}, nil
		}
		return nil, errors.New("unbekannt")
	}
	z, err := ZielAus(t.Context(), lookup, "", "wss://Gateway.signage.example.com:8443/v1/verbinden", "https://signage.example.com")
	if err != nil || z.Host != "gateway.signage.example.com" || len(z.Adressen) != 2 || z.Adressen[1].String() != "10.0.0.21" {
		t.Fatalf("%+v %v", z, err)
	}
	if z, err = ZielAus(t.Context(), lookup, "wss://10.0.0.20:8443"); err != nil || len(z.Adressen) != 1 {
		t.Fatalf("%+v %v", z, err)
	}
	// not resolvable: the name stays
	if z, err = ZielAus(t.Context(), lookup, "https://signage.example.com"); err != nil || z.Host != "signage.example.com" {
		t.Fatalf("%+v %v", z, err)
	}
	if _, err = ZielAus(t.Context(), lookup, ""); err == nil {
		t.Fatal("ohne Adresse angenommen")
	}
}

func TestDienst(t *testing.T) {
	datei := filepath.Join(t.TempDir(), "weg")
	var raw []byte
	var fehler error
	var log []string
	d := &Dienst{Befehl: []string{"x"}, Datei: datei,
		Adressen: func() []string { return []string{"wss://10.0.0.20:8443"} },
		Run:      func(context.Context, []string) ([]byte, error) { return raw, fehler },
		Log:      func(f string, a ...any) { log = append(log, fmt.Sprintf(f, a...)) }}

	raw = peers(peer("10.0.0.20", "Relayed"))
	d.Einmal(t.Context())
	d.Einmal(t.Context())
	if got := Lesen(datei, time.Now()); got != Relay {
		t.Fatalf("%q", got)
	}
	if st, _ := os.Stat(datei); st.Mode().Perm() != 0o644 {
		t.Fatal("für den Agent nicht lesbar")
	}
	raw = peers(peer("10.0.0.20", "P2P"))
	d.Einmal(t.Context())
	if got := Lesen(datei, time.Now()); got != Direkt {
		t.Fatalf("%q", got)
	}
	// a failure removes the file and keeps the output of the client out of the log
	raw, fehler = []byte("geheim"), errors.New("geheim")
	d.Einmal(t.Context())
	if got := Lesen(datei, time.Now()); got != "" {
		t.Fatalf("%q", got)
	}
	want := []string{"VPN-Weg zum Server: relay", "VPN-Weg zum Server: direkt",
		"VPN-Weg zum Server: nicht ermittelbar (Statusbefehl fehlgeschlagen)"}
	if strings.Join(log, "|") != strings.Join(want, "|") {
		t.Fatalf("%q", log)
	}
}

func TestLesen(t *testing.T) {
	datei := filepath.Join(t.TempDir(), "weg")
	if Lesen("", time.Now()) != "" || Lesen(datei, time.Now()) != "" {
		t.Fatal("ohne Datei leer")
	}
	if err := schreiben(datei, Direkt); err != nil {
		t.Fatal(err)
	}
	if got := Lesen(datei, time.Now().Add(Gueltig+time.Second)); got != "" {
		t.Fatalf("veraltet, aber %q", got)
	}
	if err := os.WriteFile(datei, []byte("<b>x</b>"), 0o644); err != nil {
		t.Fatal(err)
	}
	if got := Lesen(datei, time.Now()); got != "" {
		t.Fatalf("fremder Inhalt: %q", got)
	}
}

func TestAusfuehren(t *testing.T) {
	out, err := ausfuehren(t.Context(), []string{"echo", "{}"})
	if err != nil || strings.TrimSpace(string(out)) != "{}" {
		t.Fatalf("%q %v", out, err)
	}
	if _, err := ausfuehren(t.Context(), []string{"head", "-c", "5000000", "/dev/zero"}); err == nil {
		t.Fatal("zu große Ausgabe angenommen")
	}
}
