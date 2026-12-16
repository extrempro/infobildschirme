package netzpruefung

import (
	"context"
	"errors"
	"testing"
	"time"
)

func TestAbbruecheUndDNS(t *testing.T) {
	jetzt := time.Date(2026, 12, 12, 10, 0, 0, 0, time.UTC)
	p := &Pruefer{Now: func() time.Time { return jetzt }}
	p.Verbindung(false) // never connected: no break
	p.Verbindung(true)
	p.Verbindung(false)
	p.Verbindung(true)
	jetzt = jetzt.Add(25 * time.Hour)
	p.Verbindung(false)
	p.Verbindung(true)
	p.Geplant() // server restart: not counted
	p.Verbindung(false)
	if s := p.Stand(context.Background(), ""); s.Abbrueche24h != 1 || s.Abbrueche2h != 1 {
		t.Fatalf("%+v", s)
	}
	jetzt = jetzt.Add(3 * time.Hour)
	if s := p.Stand(context.Background(), ""); s.Abbrueche24h != 1 || s.Abbrueche2h != 0 {
		t.Fatalf("nach 3 Std.: %+v", s)
	}
	p.Lookup = func(context.Context, string) error { return errors.New("nein") }
	p.DNS(context.Background(), "signage.example.com")
	if s := p.Stand(context.Background(), ""); s.DNSOK == nil || *s.DNSOK || s.DNSMs != nil {
		t.Fatalf("%+v", s)
	}
}

func TestKanal(t *testing.T) {
	out := []byte("Connected to 00:11:22:33:44:55 (on wlan0)\n\tSSID: Test A\n\tfreq: 5180.0\n\tsignal: -55 dBm\n")
	p := &Pruefer{IW: func(context.Context, string) ([]byte, error) { return out, nil }}
	s := p.Stand(context.Background(), "wlan0")
	if s.WLANMHz == nil || *s.WLANMHz != 5180 || *s.WLANKanal != 36 {
		t.Fatalf("%+v", s)
	}
	for mhz, k := range map[int]int{2412: 1, 2437: 6, 2484: 14, 5500: 100, 5975: 5, 1000: 0} {
		if Kanal(mhz) != k {
			t.Errorf("%d → %d, erwartet %d", mhz, Kanal(mhz), k)
		}
	}
}
