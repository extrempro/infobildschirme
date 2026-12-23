package main

import (
	"strings"
	"testing"

	"github.com/extrempro/infobildschirme/agent/internal/store"
)

func TestVPNZiele(t *testing.T) {
	dir := store.Dir(t.TempDir())
	if got := vpnZiele(dir, "https://signage.example.com"); len(got) != 1 || got[0] != "https://signage.example.com" {
		t.Fatalf("%q", got)
	}
	if err := dir.SavePairing(&store.Pairing{Zertifikat: "z", Wurzel: "w", Gateway: "wss://gateway.example.com:8443"}); err != nil {
		t.Fatal(err)
	}
	if got := vpnZiele(dir, "https://signage.example.com"); len(got) != 2 || got[0] != "wss://gateway.example.com:8443" {
		t.Fatalf("%q", got)
	}
}

func TestVPNWegOhneBefehl(t *testing.T) {
	var fehler strings.Builder
	if rc := vpnWegCommand(func(string) string { return "" }, &fehler); rc != 2 || !strings.Contains(fehler.String(), "VPN_STATUS") {
		t.Fatalf("%d %q", rc, fehler.String())
	}
}
