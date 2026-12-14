package main

import (
	"context"
	"flag"
	"fmt"
	"github.com/extrempro/infobildschirme/agent/internal/start"
	"io"
	"log"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"github.com/extrempro/infobildschirme/agent/internal/config"
	"github.com/extrempro/infobildschirme/agent/internal/manifest"
	"github.com/extrempro/infobildschirme/agent/internal/syncer"
	"github.com/extrempro/infobildschirme/agent/internal/update"
	"github.com/extrempro/infobildschirme/agent/internal/version"
)

// Defaults of the update commands (os-image: infobildschirme-update.service).
const (
	updateDir    = "/var/lib/infobildschirme-update"
	updateRoot   = "/etc/infobildschirme/update-wurzel.pem"
	updateRunDir = "/run/infobildschirme-update"
)

// updateCommand runs "update-pruefen" (check a package) or "update-einspielen" (check and
// write it into the free system partition; runs as root from infobildschirme-update.service).
// The root CA comes from the image, not from the pairing: the pairing lies on the data
// partition, which the agent can write.
func updateCommand(name string, args []string, stdout, stderr io.Writer) int {
	fs := flag.NewFlagSet(name, flag.ContinueOnError)
	fs.SetOutput(stderr)
	root := fs.String("wurzel", updateRoot, "Wurzel-Zertifikat der CA (PEM)")
	if err := fs.Parse(args); err != nil {
		return 2
	}
	dir := updateDir
	switch fs.NArg() {
	case 0:
	case 1:
		dir = fs.Arg(0)
	default:
		fmt.Fprintf(stderr, "Aufruf: infobildschirme-agent %s [-wurzel datei] [ordner]\n", name)
		return 2
	}
	pem, err := os.ReadFile(*root)
	if err != nil {
		fmt.Fprintf(stderr, "Wurzel-Zertifikat für Updates fehlt (%s, siehe os-image/README.md): %v\n", *root, err)
		return 1
	}
	roots, err := manifest.ParseRoot(string(pem))
	if err != nil {
		fmt.Fprintln(stderr, err)
		return 1
	}
	in, err := update.Load(dir, roots, time.Now())
	if err != nil {
		fmt.Fprintln(stderr, err)
		return 1
	}
	fmt.Fprintf(stdout, "Update %s: Signatur und Prüfsummen in Ordnung\n", in.Version)
	if name != "update-einspielen" {
		return 0
	}
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, syscall.SIGINT)
	defer stop()
	dev := update.Standard(updateRunDir)
	dev.Log = func(format string, args ...any) { fmt.Fprintf(stdout, format+"\n", args...) }
	if err := dev.Install(ctx, dir, in); err != nil {
		fmt.Fprintf(stderr, "Update %s nicht eingespielt: %v\n", in.Version, err)
		return 1
	}
	return 0
}

// newUpdater sets up the image updates over the gateway (spec 6.6) with the root CA from
// the image; without it the updater reports that the image cannot update.
func newUpdater(cfg *config.Config, sy *syncer.Syncer) *update.Updater {
	u := &update.Updater{
		Dir: cfg.UpdateDir, StatePath: filepath.Join(cfg.DataDir, "update-stand.json"),
		Running: version.Version, HTTP: sy.HTTP, BaseURL: sy.BaseURL, Log: log.Printf,
		Start: func(ctx context.Context) error {
			// the next start reports „update“ (diagnosis)
			// (counts only if a different version starts, see start.Begin)
			start.Markers{Dir: cfg.DataDir}.UpdateStarted(version.Version)
			// Writes the free partition and reboots; returns only when it failed.
			return exec.CommandContext(ctx, "systemctl", "start", "infobildschirme-update.service").Run()
		},
	}
	if !cfg.UpdateNow {
		// Before the nightly reboot of the automatic updates (3:30).
		u.Window = func(t time.Time) bool { return t.Hour() >= 1 && t.Hour() < 3 }
	}
	pem, err := os.ReadFile(cfg.UpdateRoot)
	if err == nil {
		u.Roots, err = manifest.ParseRoot(string(pem))
	}
	if err != nil {
		u.RootErr = err
		log.Printf("Image-Updates nicht möglich: Wurzel-Zertifikat %s: %v", cfg.UpdateRoot, err)
	}
	return u
}

// bootmenueRunDir is the private runtime directory of infobildschirme-bootmenue.service.
const bootmenueRunDir = "/run/infobildschirme-bootmenue"

// bootmenueCommand runs "bootmenue-sichern" (root, at every start): the boot menu stays
// hidden and its kernel command line cannot be edited (spec 3.3).
func bootmenueCommand(dev *update.Device, stdout, stderr io.Writer) int {
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, syscall.SIGINT)
	defer stop()
	changed, err := dev.SecureBootMenu(ctx)
	if err != nil {
		fmt.Fprintf(stderr, "Bootmenü nicht gesichert: %v\n", err)
		return 1
	}
	if changed {
		fmt.Fprintln(stdout, "Bootmenü gesichert: Kernel-Kommandozeile nicht mehr änderbar")
	} else {
		fmt.Fprintln(stdout, "Bootmenü bereits gesichert")
	}
	return 0
}
