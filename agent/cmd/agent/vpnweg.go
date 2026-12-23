package main

import (
	"context"
	"fmt"
	"io"
	"log"
	"os/signal"
	"syscall"

	"github.com/extrempro/infobildschirme/agent/internal/store"
	"github.com/extrempro/infobildschirme/agent/internal/vpnweg"
)

// vpnWegCommand is the service infobildschirme-vpn-weg (root): direct or relayed way to the
// server for the info panel (package vpnweg).
func vpnWegCommand(getenv func(string) string, stderr io.Writer) int {
	const prefix = "INFOBILDSCHIRME_"
	befehl, err := vpnweg.Befehl(getenv(prefix + "VPN_STATUS"))
	if err != nil {
		fmt.Fprintln(stderr, err)
		return 2
	}
	dataDir := getenv(prefix + "DATA_DIR")
	if dataDir == "" {
		dataDir = "/var/lib/infobildschirme"
	}
	log.SetFlags(0)
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, syscall.SIGINT)
	defer stop()
	vpnweg.Neu(befehl, func() []string {
		return vpnZiele(store.Dir(dataDir), getenv(prefix+"SERVER_URL"))
	}, log.Printf).Laufen(ctx)
	return 0
}

// vpnZiele: the gateway once paired, else the admin server.
func vpnZiele(dir store.Dir, server string) []string {
	if p, err := dir.LoadPairing(); err == nil && p != nil {
		return []string{p.Gateway, server}
	}
	return []string{server}
}
