// Command agent is the service on the player (spec 3.3): it pairs the device, keeps the
// connection to the gateway, synchronises manifest and media, serves the player UI on
// localhost and carries out commands. Without network it keeps serving the last state.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"github.com/extrempro/infobildschirme/agent/internal/config"
	"github.com/extrempro/infobildschirme/agent/internal/control"
	"github.com/extrempro/infobildschirme/agent/internal/diagnose"
	"github.com/extrempro/infobildschirme/agent/internal/fern"
	"github.com/extrempro/infobildschirme/agent/internal/gateway"
	"github.com/extrempro/infobildschirme/agent/internal/keystore"
	"github.com/extrempro/infobildschirme/agent/internal/local"
	"github.com/extrempro/infobildschirme/agent/internal/manifest"
	"github.com/extrempro/infobildschirme/agent/internal/metrics"
	"github.com/extrempro/infobildschirme/agent/internal/pairing"
	"github.com/extrempro/infobildschirme/agent/internal/store"
	"github.com/extrempro/infobildschirme/agent/internal/syncer"
	"github.com/extrempro/infobildschirme/agent/internal/version"
)

func main() {
	if len(os.Args) > 1 && (os.Args[1] == "update-pruefen" || os.Args[1] == "update-einspielen") {
		os.Exit(updateCommand(os.Args[1], os.Args[2:], os.Stdout, os.Stderr))
	}
	showVersion := flag.Bool("version", false, "Version ausgeben und beenden")
	flag.Parse()
	if *showVersion {
		fmt.Println(version.String())
		return
	}
	// journald adds the time itself.
	log.SetFlags(0)
	cfg, err := config.Load(os.Getenv)
	if err != nil {
		log.Fatalf("Konfiguration: %v", err)
	}
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, syscall.SIGINT)
	defer stop()
	if err := run(ctx, cfg); err != nil && !errors.Is(err, context.Canceled) {
		log.Fatalf("Agent: %v", err)
	}
}

func run(ctx context.Context, cfg *config.Config) error {
	dir := store.Dir(cfg.DataDir)
	keys, err := keystore.OpenFile(dir.Keys())
	if err != nil {
		return fmt.Errorf("Schlüssel: %w", err)
	}
	ctl := control.New(cfg.Actions, log.Printf)
	ctl.DisplayDir = cfg.DisplayDir
	sy := &syncer.Syncer{
		Dir: dir, Log: log.Printf,
		NightOnly: cfg.NightOnly, NightFrom: 1, NightTo: 5, LargeBytes: 50 << 20,
	}
	if err := sy.Load(); err != nil {
		log.Printf("Gespeichertes Manifest nicht lesbar: %v", err)
	}
	// Rotation of the picture from the active manifest; the kiosk restarts when it changes.
	drehen := func() {
		if _, c := sy.Active(); c != nil {
			if _, err := ctl.SetDrehung(c.Bildschirm.Drehung); err != nil {
				log.Printf("Drehung nicht gespeichert: %v", err)
			}
		}
	}
	drehen()

	diag := &diagnose.State{}
	diag.SetServer(cfg.ServerURL)
	sys := diagnose.Default()
	sys.WLAN = diagnose.WLANConfig{SSID: cfg.WLANSSID}
	sys.VPNConf = diagnose.VPNConfig{
		Services: cfg.VPNServices, Interface: cfg.VPNInterface,
		EnrolDir: "/var/lib/infobildschirme-vpn", EnrolUnit: "infobildschirme-vpn-anmelden.service",
		Server: cfg.VPNServer, ErrorFile: "/run/infobildschirme-vpn/fehler",
	}
	info := func() any {
		i := diag.Info(sys, version.String(), cfg.Image, sy.ActiveVersion())
		i.Drehung = ctl.Drehung()
		return i
	}

	// Local server first: the kiosk shows the pairing code or the last content at once.
	listener, err := net.Listen("tcp", cfg.Listen)
	if err != nil {
		return err
	}
	srv := &http.Server{
		Handler: (&local.Server{Control: ctl, Sync: sy, WebDir: cfg.WebDir, LogoPath: cfg.LogoPath, Version: version.String(), Diagnose: info,
			Probe: func(ctx context.Context) { diag.Probe(ctx, sys) }}).Handler(),
		ReadHeaderTimeout: 10 * time.Second,
	}
	go func() {
		if err := srv.Serve(listener); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Printf("Lokaler Server: %v", err)
		}
	}()
	defer srv.Close()
	log.Printf("%s gestartet, Oberfläche auf http://%s", version.String(), listener.Addr())
	go ctl.Watchdog(ctx, 15*time.Second, 90*time.Second, 3*time.Minute)
	// Healthy for the check after an image update: the UI lives and the gateway is reached
	// or a manifest plays (offline with the last state counts; spec 6.6).
	go ctl.MarkHealthy(ctx, 5*time.Second, func() bool {
		return ctl.UISeen() && (diag.Connected() || sy.ActiveVersion() != "")
	}, filepath.Join(cfg.RunDir, "gesund"))

	p, err := dir.LoadPairing()
	if err != nil {
		return fmt.Errorf("Kopplung: %w", err)
	}
	if p == nil {
		log.Printf("Gerät ist nicht gekoppelt – Code erscheint am Display")
		pc := &pairing.Client{
			BaseURL: cfg.ServerURL, HTTP: &http.Client{Timeout: 30 * time.Second}, Keys: keys,
			OnCode: ctl.SetCode, OnError: diag.SetError, Log: log.Printf,
		}
		if p, err = pc.Run(ctx); err != nil {
			return err
		}
		if err := dir.SavePairing(p); err != nil {
			return fmt.Errorf("Kopplung speichern: %w", err)
		}
		log.Printf("Gerät gekoppelt")
	}
	ctl.SetZustand("bereit")
	diag.SetPaired(p.Gateway)

	roots, err := manifest.ParseRoot(p.Wurzel)
	if err != nil {
		return err
	}
	tlsCfg, err := gateway.TLSConfig(p.Zertifikat, keys.Signer(), roots)
	if err != nil {
		return err
	}
	base, err := gateway.BaseURL(p.Gateway)
	if err != nil {
		return err
	}
	sy.Roots, sy.BaseURL = roots, base
	sy.HTTP = &http.Client{Transport: &http.Transport{
		TLSClientConfig:       tlsCfg.Clone(),
		ResponseHeaderTimeout: 60 * time.Second,
		IdleConnTimeout:       90 * time.Second,
		ForceAttemptHTTP2:     false,
	}}

	// Screenshot and logs on request of the IT (spec 6.3), uploaded over the gateway.
	fd := &fern.Diagnose{HTTP: sy.HTTP, BaseURL: base, Run: fern.Run, ReadFile: os.ReadFile,
		Stat: os.Stat, VPNUnits: cfg.VPNServices}
	ctl.Screenshot = fd.Screenshot
	ctl.Logs = fd.Logs

	// Image updates (spec 6.6): after every sync and every ten minutes (night window).
	upd := newUpdater(cfg, sy)
	upd.Init()
	updTrigger := make(chan struct{}, 1)
	ctl.UpdateJetzt = func() (bool, string) {
		var env *manifest.Envelope
		if _, c := sy.Active(); c != nil {
			env = c.Update
		}
		ok, meldung := upd.Jetzt(env)
		if ok {
			select {
			case updTrigger <- struct{}{}:
			default:
			}
		}
		return ok, meldung
	}
	go func() {
		tick := time.NewTicker(10 * time.Minute)
		defer tick.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-updTrigger:
			case <-tick.C:
			}
			var env *manifest.Envelope
			if _, c := sy.Active(); c != nil {
				env = c.Update
			}
			upd.Check(ctx, env)
		}
	}()

	// Sync on request (new version announced), after errors and every few minutes.
	trigger := make(chan struct{}, 1)
	request := func() {
		select {
		case trigger <- struct{}{}:
		default:
		}
	}
	go func() {
		retry := time.NewTicker(5 * time.Minute)
		daily := time.NewTicker(24 * time.Hour)
		defer retry.Stop()
		defer daily.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-daily.C:
				sy.Cleanup()
				continue
			case <-trigger:
			case <-retry.C:
			}
			neu, err := sy.Sync(ctx)
			if err != nil && ctx.Err() == nil {
				log.Printf("Synchronisation: %v", err)
			}
			if neu {
				drehen()
			}
			select {
			case updTrigger <- struct{}{}:
			default:
			}
		}
	}()
	request()

	reader := metrics.Reader{SysRoot: "/sys", ProcRoot: "/proc", DataDir: cfg.DataDir}
	gw := &gateway.Client{
		URL: p.Gateway, TLS: tlsCfg, Version: version.String(), Image: cfg.Image,
		Metrics: func() metrics.Values {
			v := reader.Read()
			v.ManifestVersion = sy.ActiveVersion()
			v.Netz = sys.Netz()
			steuerbar, aus := ctl.Display()
			v.Display = map[string]bool{"steuerbar": steuerbar, "aus": aus}
			// The UI reports every 15 s; older reports say nothing about now.
			if w := ctl.Wiedergabe(time.Minute); w != nil {
				v.Wiedergabe = w
			}
			return v
		},
		Execute: ctl.Execute,
		OnManifest: func(v string) {
			if v != sy.ActiveVersion() {
				request()
			}
		},
		OnConnected: func(on bool) {
			diag.SetConnected(on)
			if on {
				log.Printf("Mit dem Gateway verbunden")
			}
		},
		OnError: diag.SetError,
		UpdateStand: func() any {
			if s := upd.Stand(); s != nil {
				return s
			}
			return nil
		},
		Log: log.Printf,
	}
	err = gw.Run(ctx)
	if errors.Is(err, gateway.ErrLocked) {
		// Revoked: no reconnect; the last content keeps playing (spec 6.1).
		log.Printf("Gerät ist gesperrt – spielt den letzten Stand weiter")
		ctl.SetZustand("gesperrt")
		diag.SetError(diagnose.Message("Gerät ist in der Verwaltung gesperrt oder ersetzt"))
		<-ctx.Done()
		return nil
	}
	return err
}
