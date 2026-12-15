package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os/signal"
	"syscall"
	"time"

	"github.com/extrempro/infobildschirme/agent/internal/wartung"
)

// agentEnv is the environment file of the agent service (os-image).
const agentEnv = "/etc/infobildschirme/agent.env"

// pruefenCommand prints the check chain of the info panel (Strg+Alt+I) for the maintenance
// menu of the emergency console. It asks the running agent; it needs no configuration.
func pruefenCommand(adresse string, stdout, stderr io.Writer) int {
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, syscall.SIGINT)
	defer stop()
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	info, err := wartung.Pruefen(ctx, &http.Client{Timeout: 30 * time.Second}, adresse)
	if errors.Is(err, wartung.ErrAgent) {
		fmt.Fprintln(stderr, "Der Agent antwortet nicht. Zustand: systemctl status infobildschirme-agent")
		return 1
	}
	if err != nil {
		fmt.Fprintf(stderr, "Prüfung nicht möglich: %v\n", err)
		return 1
	}
	zone, err := time.LoadLocation("Europe/Berlin")
	if err != nil {
		zone = time.UTC
	}
	fmt.Fprint(stdout, wartung.Text(info, zone))
	return 0
}
