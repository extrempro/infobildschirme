package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"github.com/extrempro/infobildschirme/agent/internal/agentpaket"
	"github.com/extrempro/infobildschirme/agent/internal/config"
	"github.com/extrempro/infobildschirme/agent/internal/manifest"
	"github.com/extrempro/infobildschirme/agent/internal/start"
	"github.com/extrempro/infobildschirme/agent/internal/syncer"
	"github.com/extrempro/infobildschirme/agent/internal/update"
	"github.com/extrempro/infobildschirme/agent/internal/version"
)

const (
	basisFile  = "/usr/lib/infobildschirme/basis"
	gesundFile = "/run/infobildschirme/gesund"
)

// agentStarten replaces this process (agent of the image) with the version „agent-waehlen“
// prepared. It returns when there is none or it cannot start: then the image runs.
func agentStarten(lauf string, environ []string, ausfuehren func(string, []string, []string) error) {
	v, programm, web, ok := agentpaket.Aktiv(lauf)
	if !ok {
		return
	}
	// Later entries do not win everywhere: drop earlier ones.
	env := make([]string, 0, len(environ)+2)
	for _, e := range environ {
		if !hatName(e, "INFOBILDSCHIRME_WEB_DIR") && !hatName(e, "INFOBILDSCHIRME_IMAGE_VERSION") {
			env = append(env, e)
		}
	}
	env = append(env, "INFOBILDSCHIRME_WEB_DIR="+web, "INFOBILDSCHIRME_IMAGE_VERSION="+version.Version)
	err := ausfuehren(programm, []string{programm}, env)
	log.Printf("Agent-Paket %s startet nicht, es läuft der Agent des Images: %v", v, err)
}

func hatName(eintrag, name string) bool {
	return len(eintrag) > len(name) && eintrag[:len(name)] == name && eintrag[len(name)] == '='
}

// agentpaketCommand runs the root part from the image (never from a package):
// agent-waehlen (before every start of the agent), agent-einspielen (install, restart the
// agent, wait for its health) and agent-bestaetigen (the same wait after a reboot).
func agentpaketCommand(name string, stdout, stderr io.Writer) int {
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, syscall.SIGINT)
	defer stop()
	a := &agentpaket.Ablage{
		Dir: agentpaket.Dir, Lauf: agentpaket.Lauf, Image: version.Version, Basis: agentpaket.Basis(basisFile),
		Log: func(format string, args ...any) { fmt.Fprintf(stdout, format+"\n", args...) },
	}
	if pem, err := os.ReadFile(updateRoot); err == nil {
		if a.Roots, err = manifest.ParseRoot(string(pem)); err != nil {
			fmt.Fprintln(stderr, err)
		}
	}
	neustart := func() error {
		return exec.Command("systemctl", "restart", "infobildschirme-agent.service").Run()
	}
	// A broken page asks nobody and would stay until the watchdog of the previous agent.
	anzeige := func() error {
		return exec.Command("systemctl", "restart", "--no-block", "infobildschirme-kiosk.service").Run()
	}
	if err := agentpaketAusfuehren(ctx, name, a, updateDir, gesundFile, agentpaket.Frist, time.Second, neustart, anzeige, stdout); err != nil {
		fmt.Fprintln(stderr, err)
		return 1
	}
	return 0
}

func agentpaketAusfuehren(ctx context.Context, name string, a *agentpaket.Ablage, quelle, gesund string,
	frist, takt time.Duration, neustart, anzeige func() error, stdout io.Writer) error {
	var v string
	switch name {
	case "agent-waehlen":
		v, err := a.Waehlen()
		if err == nil && v != "" {
			fmt.Fprintf(stdout, "Agent-Paket %s (Image %s)\n", v, a.Image)
		}
		return err
	case "agent-bestaetigen":
		if v = a.Offen(); v == "" {
			return nil
		}
	case "agent-einspielen":
		var err error
		if v, err = a.Uebernehmen(quelle, time.Now()); err != nil {
			return err
		}
		if err := neustart(); err != nil {
			fmt.Fprintf(stdout, "Agent-Neustart: %v\n", err)
		}
	default:
		return fmt.Errorf("Unbekannter Befehl %s", name)
	}
	err := a.Beaufsichtigen(ctx, v, gesund, frist, takt)
	if errors.Is(err, agentpaket.ErrZurueck) {
		// The state names the previous version again; the restart takes it.
		if rerr := neustart(); rerr != nil {
			return errors.Join(err, rerr)
		}
		if aerr := anzeige(); aerr != nil {
			fmt.Fprintf(stdout, "Neustart der Anzeige: %v\n", aerr)
		}
	}
	if err == nil {
		fmt.Fprintf(stdout, "Agent-Update %s ist gesund und bestätigt\n", v)
	}
	return err
}

// newAgentUpdater loads agent packages over the gateway like the image updates.
func newAgentUpdater(cfg *config.Config, sy *syncer.Syncer, image *update.Updater) *update.Updater {
	return &update.Updater{
		Art: agentpaket.Paketart(agentpaket.Basis(cfg.BasisFile)),
		Dir: cfg.UpdateDir, StatePath: filepath.Join(cfg.DataDir, "agent-update-stand.json"),
		GrundPath: filepath.Join(cfg.DataDir, grundFile),
		Running:   version.Version, HTTP: sy.HTTP, BaseURL: sy.BaseURL, Log: log.Printf,
		Roots: image.Roots, RootErr: image.RootErr, Window: image.Window,
		Start: func(ctx context.Context) error {
			start.Markers{Dir: cfg.DataDir}.UpdateStarted(laufend(cfg))
			return exec.CommandContext(ctx, "systemctl", "start", "infobildschirme-agent-einspielen.service").Run()
		},
	}
}

// standVon reports the state of an updater to the gateway; nil without an update.
func standVon(u *update.Updater) func() any {
	return func() any {
		if s := u.Stand(); s != nil {
			return s
		}
		return nil
	}
}

// laufend names agent and image together: a start with another agent or image counts as update.
func laufend(cfg *config.Config) string { return version.Version + "@" + imageVersion(cfg) }

func imageVersion(cfg *config.Config) string {
	if cfg.ImageVersion != "" {
		return cfg.ImageVersion
	}
	return version.Version
}

// beide sends a command of the IT to the image updater and the agent updater and answers with
// the one that accepts it; if none does, with the answer about the image.
func beide(imageFrei, agentFrei bool, image, agent func() (bool, string)) (bool, string) {
	ok, meldung := image()
	if !agentFrei {
		return ok, meldung
	}
	aok, ameldung := agent()
	if !imageFrei {
		return aok, ameldung
	}
	if aok && !ok {
		return true, ameldung
	}
	return ok, meldung
}
