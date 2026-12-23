// Command agent is the service on the player (spec 3.3): it pairs the device, keeps the
// connection to the gateway, synchronises manifest and media, serves the player UI on
// localhost and carries out commands. Without network it keeps serving the last state.
package main

import (
	"context"
	"crypto"
	"crypto/x509"
	"errors"
	"flag"
	"fmt"
	"github.com/extrempro/infobildschirme/agent/internal/bildpruefung"
	"github.com/extrempro/infobildschirme/agent/internal/hardware"
	"github.com/extrempro/infobildschirme/agent/internal/hdmi"
	"github.com/extrempro/infobildschirme/agent/internal/konsole"
	"github.com/extrempro/infobildschirme/agent/internal/netzpruefung"
	"github.com/extrempro/infobildschirme/agent/internal/start"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"os/signal"
	"os/user"
	"path/filepath"
	"syscall"
	"time"

	"github.com/extrempro/infobildschirme/agent/internal/agentpaket"
	"github.com/extrempro/infobildschirme/agent/internal/anzeige"
	"github.com/extrempro/infobildschirme/agent/internal/config"
	"github.com/extrempro/infobildschirme/agent/internal/control"
	"github.com/extrempro/infobildschirme/agent/internal/diagnose"
	"github.com/extrempro/infobildschirme/agent/internal/erneuerung"
	"github.com/extrempro/infobildschirme/agent/internal/fern"
	"github.com/extrempro/infobildschirme/agent/internal/gateway"
	"github.com/extrempro/infobildschirme/agent/internal/geraet"
	"github.com/extrempro/infobildschirme/agent/internal/keystore"
	"github.com/extrempro/infobildschirme/agent/internal/live"
	"github.com/extrempro/infobildschirme/agent/internal/local"
	"github.com/extrempro/infobildschirme/agent/internal/manifest"
	"github.com/extrempro/infobildschirme/agent/internal/metrics"
	"github.com/extrempro/infobildschirme/agent/internal/pairing"
	"github.com/extrempro/infobildschirme/agent/internal/prozesse"
	"github.com/extrempro/infobildschirme/agent/internal/seriell"
	"github.com/extrempro/infobildschirme/agent/internal/store"
	"github.com/extrempro/infobildschirme/agent/internal/syncer"
	"github.com/extrempro/infobildschirme/agent/internal/update"
	"github.com/extrempro/infobildschirme/agent/internal/version"
	"github.com/extrempro/infobildschirme/agent/internal/vpnweg"
	"github.com/extrempro/infobildschirme/agent/internal/wartung"
)

func main() {
	if len(os.Args) > 1 && (os.Args[1] == "update-pruefen" || os.Args[1] == "update-einspielen") {
		os.Exit(updateCommand(os.Args[1], os.Args[2:], os.Stdout, os.Stderr))
	}
	if len(os.Args) == 2 && os.Args[1] == "pruefen" {
		os.Exit(pruefenCommand(wartung.Adresse(agentEnv), os.Stdout, os.Stderr))
	}
	if len(os.Args) == 3 && os.Args[1] == "konsole" {
		os.Exit(konsoleCommand(os.Args[2], os.Stdout, os.Stderr))
	}
	if len(os.Args) == 2 && os.Args[1] == "bootmenue-sichern" {
		os.Exit(bootmenueCommand(update.Standard(bootmenueRunDir), os.Stdout, os.Stderr))
	}
	if len(os.Args) == 2 && os.Args[1] == "vpn-weg" {
		os.Exit(vpnWegCommand(os.Getenv, os.Stderr))
	}
	if len(os.Args) == 2 && (os.Args[1] == "agent-waehlen" || os.Args[1] == "agent-einspielen" || os.Args[1] == "agent-bestaetigen") {
		os.Exit(agentpaketCommand(os.Args[1], os.Stdout, os.Stderr))
	}
	if len(os.Args) == 2 && os.Args[1] == "version-aktiv" {
		v := version.Version
		if paket, _, _, ok := agentpaket.Aktiv(agentpaket.Lauf); ok {
			v = paket
		}
		fmt.Println("infobildschirme-agent/" + v)
		return
	}
	if len(os.Args) == 2 && os.Args[1] == "start" {
		// journald adds the time itself.
		log.SetFlags(0)
		// The path comes from root (agent-waehlen, checked signature), not from the agent.
		agentStarten(agentpaket.Lauf, os.Environ(), syscall.Exec)
		os.Args = os.Args[:1]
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
	// why this start happened (diagnosis): the markers of the last run tell it
	marker := start.Markers{Dir: cfg.DataDir, SysRoot: "/sys"}
	startInfo = marker.Begin(time.Now(), laufend(cfg))
	log.Printf("Start: %s", startInfo.Grund)
	err = run(ctx, cfg)
	// a stop by systemd or a planned restart is clean; a crash never gets here
	marker.Stopped()
	if errors.Is(err, errNeustart) {
		// systemd starts the agent again (Restart=always) with the new certificate.
		log.Printf("Agent startet neu")
		return
	}
	if err != nil && !errors.Is(err, context.Canceled) {
		log.Fatalf("Agent: %v", err)
	}
}

// gesundheitWerte is the health of the playback sent with the heartbeat.
type gesundheitWerte struct {
	control.Gesundheit
	Bild *bildpruefung.Stand `json:"bild,omitempty"`
}

// startInfo is sent with every heartbeat (the server logs a new start once).
var startInfo start.Info

// errNeustart: new certificate (renewed or paired again); start over with it.
var errNeustart = errors.New("Neustart mit neuem Zertifikat")

// gatewayTest tries the gateway with a new certificate before the agent switches to it.
func gatewayTest(base string, roots *x509.CertPool) func(context.Context, string, crypto.Signer) error {
	return func(ctx context.Context, chain string, key crypto.Signer) error {
		tlsCfg, err := gateway.TLSConfig(chain, key, roots)
		if err != nil {
			return err
		}
		c := &http.Client{Timeout: 30 * time.Second, Transport: &http.Transport{TLSClientConfig: tlsCfg}}
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, base+"/v1/manifest", nil)
		if err != nil {
			return err
		}
		res, err := c.Do(req)
		if err != nil {
			return err
		}
		res.Body.Close()
		if res.StatusCode == http.StatusUnauthorized || res.StatusCode == http.StatusForbidden {
			return fmt.Errorf("Gateway antwortet mit %d", res.StatusCode)
		}
		return nil
	}
}

func run(ctx context.Context, cfg *config.Config) error {
	dir := store.Dir(cfg.DataDir)
	keys, err := keystore.OpenFile(dir.Keys())
	if err != nil {
		return fmt.Errorf("Schlüssel: %w", err)
	}
	ctl := control.New(cfg.Actions, log.Printf)
	ctl.Version = version.String()
	// Display control (0.105.0 check, 0.108.0 switching): set before the local server starts.
	anz := &anzeige.Pruefer{SysRoot: "/sys", DevRoot: "/dev", MDCPort: cfg.MDCPort,
		CECGeraet: cfg.Actions.CECDevice, Merker: filepath.Join(cfg.DataDir, "display-mdc"),
		Oeffnen: oeffnen, Run: cecCtl}
	ctl.Anzeige = anz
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

	// Live figures of data sources (0.113.0): the last ones from disk at once, fetched once paired.
	lv := &live.Holer{Pfad: filepath.Join(cfg.DataDir, "live.json"), Log: log.Printf}
	lv.Load()

	diag := &diagnose.State{}
	diag.SetServer(cfg.ServerURL)
	sys := diagnose.Default()
	sys.WLAN = diagnose.WLANConfig{SSID: cfg.WLANSSID}
	sys.VPNConf = diagnose.VPNConfig{
		Services: cfg.VPNServices, Interface: cfg.VPNInterface,
		EnrolDir: "/var/lib/infobildschirme-vpn", EnrolUnit: "infobildschirme-vpn-anmelden.service",
		Server: cfg.VPNServer, ErrorFile: "/run/infobildschirme-vpn/fehler",
		WayFile: vpnweg.Datei,
	}
	geraetName := geraet.Lesen("/sys", "/proc").Name()
	info := func() any {
		i := diag.Info(sys, version.String(), cfg.Image, sy.ActiveVersion())
		i.Drehung = ctl.Drehung()
		i.Geraet = geraetName
		steuerbar, aus := ctl.Display()
		i.Display = anzeige.Kurz(anz.Stand(), steuerbar, aus)
		return i
	}

	// Local server first: the kiosk shows the pairing code or the last content at once.
	listener, err := net.Listen("tcp", cfg.Listen)
	if err != nil {
		return err
	}
	srv := &http.Server{
		Handler: (&local.Server{Control: ctl, Sync: sy, WebDir: cfg.WebDir, LogoPath: cfg.LogoPath, Version: version.String(), Diagnose: info, Live: lv.Daten,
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
	ctl.DisplayDa = func() bool { return hdmi.Angeschlossen("/sys") }
	go ctl.Watchdog(ctx, 15*time.Second, 90*time.Second, 3*time.Minute)
	// Screenshot and logs on request of the IT (spec 6.3), uploaded over the gateway (HTTP and
	// BaseURL follow once paired); the checks of the picture use the screenshot, too.
	fd := &fern.Diagnose{Run: fern.Run, ReadFile: os.ReadFile,
		Stat: os.Stat, VPNUnits: cfg.VPNServices, KioskUID: kioskUID()}
	// Healthy for the check after an update (control.Gesund, spec 6.6): a new image or agent
	// has to show a picture first.
	probe := &bildpruefung.Startprobe{
		Lebt: func() bool {
			return control.Gesund(ctl.UISeen(), diag.Connected(), sy.ActiveVersion() != "", true)
		},
		Gateway: diag.Connected, DisplayDa: ctl.DisplayDa, Bild: fd.Bild, Hell: ctl.Pruefseite,
		Neustart: ctl.AnzeigeNeu, FotoBekannt: fotoGemerkt(cfg), Log: log.Printf, Now: time.Now,
	}
	offen := neuePruefzeit(cfg)
	go gesundMelden(ctx, cfg, ctl, probe, offen, 5*time.Second, func() bool {
		return control.Gesund(ctl.UISeen(), diag.Connected(), sy.ActiveVersion() != "", ctl.DisplayDa())
	})

	p, err := dir.LoadPairing()
	if err != nil {
		return fmt.Errorf("Kopplung: %w", err)
	}
	// A renewal interrupted after saving the new certificate: take its key now.
	if ok, err := erneuerung.Reconcile(dir.Keys(), p); err != nil {
		log.Printf("Erneuerung abschließen: %v", err)
	} else if ok {
		if keys, err = keystore.OpenFile(dir.Keys()); err != nil {
			return fmt.Errorf("Schlüssel: %w", err)
		}
		log.Printf("Erneuertes Gerätezertifikat übernommen")
	}
	// koppeln pairs (again). When pairing again, a locked device shows „gesperrt“ (the server
	// gives it no code) and switches to „neu_koppeln“ as soon as it gets one.
	koppeln := func(wieder bool) (*store.Pairing, error) {
		onCode, onError := ctl.SetCode, diag.SetError
		if wieder {
			onCode = func(code string) {
				if code != "" {
					ctl.SetZustand("neu_koppeln")
				}
				ctl.SetCode(code)
			}
			onError = func(err error) {
				if errors.Is(err, pairing.ErrLocked) {
					ctl.SetZustand("gesperrt")
				}
				diag.SetError(err)
			}
		}
		pc := &pairing.Client{
			BaseURL: cfg.ServerURL, HTTP: &http.Client{Timeout: 30 * time.Second}, Keys: keys,
			OnCode: onCode, OnError: onError, Log: log.Printf,
		}
		np, err := pc.Run(ctx)
		if err != nil {
			return nil, err
		}
		if err := dir.SavePairing(np); err != nil {
			return nil, fmt.Errorf("Kopplung speichern: %w", err)
		}
		return np, nil
	}
	if p == nil {
		log.Printf("Gerät ist nicht gekoppelt – Code erscheint am Display")
		if p, err = koppeln(false); err != nil {
			return err
		}
		log.Printf("Gerät gekoppelt")
	} else if leaf, err := erneuerung.Leaf(p.Zertifikat); err == nil && time.Now().After(leaf.NotAfter) {
		// Expired: no grace period (spec 6.1). The last content keeps playing, the code
		// shows small until the IT confirms „Neu koppeln“.
		log.Printf("Gerätezertifikat abgelaufen – neu koppeln, Code erscheint klein am Display")
		ctl.SetZustand("neu_koppeln")
		if p, err = koppeln(true); err != nil {
			return err
		}
		log.Printf("Gerät neu gekoppelt")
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

	lv.HTTP, lv.BaseURL = sy.HTTP, base
	go lv.Run(ctx, time.Minute, func() bool {
		_, c := sy.Active()
		return c != nil && c.HatLive()
	})

	fd.HTTP, fd.BaseURL = sy.HTTP, base
	ctl.Screenshot = fd.Screenshot
	ctl.Logs = fd.Logs
	// Image check (diagnosis): about every 2 minutes a picture, judged on the player; a frozen
	// output restarts the kiosk (0.134.2).
	bw := &bildpruefung.Waechter{
		Lage: func() bildpruefung.Lage {
			w := ctl.Bildlage(time.Minute)
			if w == nil {
				return bildpruefung.Lage{}
			}
			l := bildpruefung.Lage{Aktiv: true, PlaylistID: w.PlaylistID, Folie: w.Folie, Folien: w.Folien}
			if w.FolieSeit != nil {
				l.FolieSeit = *w.FolieSeit
			}
			return l
		},
		Bild: fd.Bild, DisplayDa: ctl.DisplayDa, Neustart: ctl.AnzeigeNeu,
		Pause: probe.Laeuft, FotoGelungen: func() { fotoMerken(cfg) },
		Log: log.Printf, Now: time.Now,
	}
	go bw.Run(ctx)

	// Image updates (spec 6.6): after every sync and every ten minutes (night window).
	upd := newUpdater(cfg, sy)
	upd.Pruefzeit = offen.image.Load
	upd.Init()
	updTrigger := make(chan struct{}, 1)
	// Agent and UI on their own (spec 6.6), after the image: a newer image restarts the device.
	agentUpd := newAgentUpdater(cfg, sy, upd)
	agentUpd.Pruefzeit = offen.agent.Load
	agentUpd.Init()
	ziele := func() (image, agent *manifest.Envelope) {
		if _, c := sy.Active(); c != nil {
			return c.Update, c.AgentUpdate
		}
		return nil, nil
	}
	anstossen := func(image, agent func(*manifest.Envelope) (bool, string)) func() (bool, string) {
		return func() (bool, string) {
			env, agentEnv := ziele()
			ok, meldung := beide(env != nil, agentEnv != nil, func() (bool, string) { return image(env) },
				func() (bool, string) { return agent(agentEnv) })
			if ok {
				select {
				case updTrigger <- struct{}{}:
				default:
				}
			}
			return ok, meldung
		}
	}
	ctl.UpdateErneut = anstossen(upd.Erneut, agentUpd.Erneut)
	ctl.UpdateJetzt = anstossen(upd.Jetzt, agentUpd.Jetzt)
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
			env, agentEnv := ziele()
			upd.Check(ctx, env)
			agentUpd.Check(ctx, agentEnv)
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
			// a withdrawn release stops a running download at once (0.122.0)
			if _, c := sy.Active(); c != nil {
				upd.Ziel(c.Update)
				agentUpd.Ziel(c.AgentUpdate)
			}
			select {
			case updTrigger <- struct{}{}:
			default:
			}
		}
	}()
	request()

	reader := metrics.Reader{SysRoot: "/sys", ProcRoot: "/proc", DataDir: cfg.DataDir}
	// Network, sync and hardware for the diagnosis.
	np := &netzpruefung.Pruefer{IW: netzpruefung.IW}
	// Checks the name again: the first check at the start runs before the VPN is up.
	dnsNeu := make(chan struct{}, 1)
	hw := hardware.Reader{SysRoot: "/sys", ProcRoot: "/proc"}
	// The maintenance menu (root on tty9) asks the agent through a socket only it and root reach.
	go func() {
		if err := konsole.Bedienen(ctx, konsole.Pfad, konsoleHandler(ctl, anz, hw, np), log.Printf); err != nil {
			log.Printf("Notfall-Konsole: Socket nicht verfügbar: %v", err)
		}
	}()
	go func() {
		host := ""
		if u, err := url.Parse(cfg.ServerURL); err == nil {
			host = u.Hostname()
		}
		dns := time.NewTicker(5 * time.Minute)
		defer dns.Stop()
		// SMART report: at start and every 6 hours (root service, polkit)
		smart := func() {
			if err := exec.CommandContext(ctx, "systemctl", "start", "--no-block", "infobildschirme-smart.service").Run(); err != nil {
				log.Printf("SMART-Bericht nicht angefordert: %v", err)
			}
		}
		smart()
		smartTakt := time.NewTicker(6 * time.Hour)
		defer smartTakt.Stop()
		if host != "" {
			np.DNS(ctx, host)
		}
		for {
			select {
			case <-ctx.Done():
				return
			case <-dnsNeu:
				if host != "" {
					np.DNS(ctx, host)
				}
			case <-dns.C:
				if host != "" {
					np.DNS(ctx, host)
				}
			case <-smartTakt.C:
				smart()
			}
		}
	}()
	ctl.BeforeReboot = start.Markers{Dir: cfg.DataDir}.RebootOrdered
	// Largest programs on demand and once on its own after 5 minutes over 90 % (0.81.0).
	pl := prozesse.Neu()
	ctl.Prozesse = func() (bool, string) {
		t := prozesse.Text(pl.Messen(ctx, 2*time.Second), 5)
		if t == "" {
			return false, "Keine Prozesse gefunden"
		}
		return true, t
	}
	waechter := &prozesse.Waechter{Grenze: 90, Dauer: 5 * time.Minute, Pause: time.Hour,
		Messen: func(c context.Context) string { return prozesse.Text(pl.Messen(c, 2*time.Second), 5) }}
	// Display control (spec 3.3): once shortly after the start (cage is up), then only on
	// the command „display_pruefen“ from the admin UI.
	ctl.DisplayPruefen = func() (bool, string) {
		c, cancel := context.WithTimeout(ctx, time.Minute)
		defer cancel()
		e := anz.Pruefen(c)
		log.Printf("Display prüfen: %s", e.Text())
		return e.Ok(), e.Text()
	}
	go func() {
		select {
		case <-ctx.Done():
			return
		case <-time.After(20 * time.Second):
		}
		ctl.DisplayPruefen()
		// Display watch (0.110.0): right after the check (wakes a display in standby, so the
		// UI gets a picture signal after a start), then every 5 minutes – power as it should
		// be and the input from the manifest. Only over RS232.
		angleichen := func() {
			soll := anzeige.Soll{An: ctl.DisplaySoll()}
			if _, c := sy.Active(); c != nil {
				soll.Eingang = c.Bildschirm.DisplayEingang
			}
			k, err := anz.Angleichen(soll)
			if err != nil {
				log.Printf("Display angleichen: %v", err)
			}
			if k != nil {
				log.Printf("Display angeglichen: %s %s", k.Art, k.Eingang)
			}
		}
		angleichen()
		t := time.NewTicker(5 * time.Minute)
		defer t.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-t.C:
				angleichen()
			}
		}
	}()
	ctl.Selbsttest = func() (bool, string) {
		return selbsttest(ctx, cfg, reader, p.Zertifikat, sy.ActiveVersion() != "", anz.Stand())
	}
	gw := &gateway.Client{
		URL: p.Gateway, TLS: tlsCfg, Version: version.String(), Image: cfg.Image,
		Geraet: geraet.Lesen("/sys", "/proc"),
		Metrics: func() metrics.Values {
			v := reader.Read()
			v.ManifestVersion = sy.ActiveVersion()
			v.Start = startInfo
			v.UhrMs = time.Now().UnixMilli()
			v.Prozesse = waechter.Pruefen(time.Now(), v.RAMBelegtProzent, v.CPULastProzent)
			if w := wartung.Lesen(wartung.AnmeldungDatei, time.Now()); w != nil {
				v.Wartung = w
			}
			if h := hdmi.Read("/sys"); h != nil {
				v.HDMI = h
			}
			v.Netz = sys.Netz()
			steuerbar, aus := ctl.Display()
			display := map[string]any{"steuerbar": steuerbar, "aus": aus}
			if e := anz.Stand(); e != nil {
				display["steuerung"] = e.Steuerung()
			}
			if k := anz.LetzteKorrektur(); k != nil {
				display["korrektur"] = k
			}
			v.Display = display
			// The UI reports every 15 s; older reports say nothing about now.
			if w := ctl.Wiedergabe(time.Minute); w != nil {
				v.Wiedergabe = w
			}
			n := sys.Netz()
			wlan := ""
			if n.Art == "wlan" {
				wlan = n.Schnittstelle
			}
			v.Verbindung = np.Stand(ctx, wlan)
			v.Hardware = hw.Read()
			v.Sync = sy.Stand()
			g := ctl.Gesundheit()
			v.Gesundheit = gesundheitWerte{Gesundheit: g, Bild: bw.Stand()}
			return v
		},
		Execute: ctl.Execute,
		OnManifest: func(v string) {
			if v != sy.ActiveVersion() {
				request()
			}
		},
		OnGeplant: np.Geplant,
		OnConnected: func(on bool) {
			np.Verbindung(on)
			diag.SetConnected(on)
			if on {
				log.Printf("Mit dem Gateway verbunden")
				select {
				case dnsNeu <- struct{}{}:
				default:
				}
			}
		},
		OnError:     diag.SetError,
		UpdateStand: standVon(upd), AgentStand: standVon(agentUpd),
		Log: log.Printf,
	}
	// Renewal of the device certificate (spec 6.1): a minute after the start, then daily
	// (after an error every 6 hours). The agent switches only after the gateway accepts the
	// new certificate; then it starts over.
	neu := make(chan struct{})
	go func() {
		wait := time.Minute
		for {
			select {
			case <-ctx.Done():
				return
			case <-time.After(wait):
			}
			wait = 24 * time.Hour
			due, bis, err := erneuerung.Due(p.Zertifikat, time.Now())
			if err != nil || !due || time.Now().After(bis) {
				continue
			}
			r := &erneuerung.Renewer{ServerURL: cfg.ServerURL, HTTP: &http.Client{Timeout: 30 * time.Second},
				KeyDir: dir.Keys(), Keys: keys, Roots: roots, Test: gatewayTest(base, roots)}
			np, pending, err := r.Renew(ctx, p)
			if err != nil {
				log.Printf("Erneuerung des Gerätezertifikats: %v", err)
				if !errors.Is(err, erneuerung.ErrRefused) {
					wait = 6 * time.Hour
				}
				continue
			}
			if err := dir.SavePairing(np); err != nil {
				log.Printf("Erneuertes Zertifikat speichern: %v", err)
				wait = 6 * time.Hour
				continue
			}
			if err := pending.Commit(); err != nil {
				log.Printf("Neuen Schlüssel übernehmen: %v", err) // Reconcile finishes at the start
			}
			if leaf, err := erneuerung.Leaf(np.Zertifikat); err == nil {
				log.Printf("Gerätezertifikat erneuert (gültig bis %s)", leaf.NotAfter.Format("2.1.2006"))
			}
			close(neu)
			return
		}
	}()

	gwCtx, gwStop := context.WithCancel(ctx)
	defer gwStop()
	ergebnis := make(chan error, 1)
	go func() { ergebnis <- gw.Run(gwCtx) }()
	select {
	case <-neu:
		gwStop()
		<-ergebnis
		return errNeustart
	case err = <-ergebnis:
	}
	if errors.Is(err, gateway.ErrLocked) {
		// Refused (expired, after a CA change, locked or replaced): the last content keeps
		// playing; the device asks to pair again and shows the code small (spec 6.1). A locked
		// device gets no code from the server.
		log.Printf("Gateway lehnt das Zertifikat ab – spielt den letzten Stand weiter und fragt neu an")
		ctl.SetZustand("neu_koppeln")
		diag.SetError(diagnose.Message("Gateway lehnt das Gerätezertifikat ab – Kopplung nötig"))
		if _, err := koppeln(true); err != nil {
			return err
		}
		log.Printf("Gerät neu gekoppelt")
		return errNeustart
	}
	return err
}

// kioskUID is the account id of the kiosk (os-image: user kiosk); empty when unknown.
func kioskUID() string {
	u, err := user.Lookup("kiosk")
	if err != nil {
		return ""
	}
	return u.Uid
}

// oeffnen opens a serial port for the display check.
func oeffnen(pfad string) (anzeige.Port, error) {
	f, err := seriell.Open(pfad)
	if err != nil {
		return nil, err
	}
	return f, nil
}

// cecCtl runs cec-ctl (only this program) for the display check.
func cecCtl(ctx context.Context, name string, args ...string) ([]byte, error) {
	if name != "cec-ctl" {
		return nil, errors.New("nur cec-ctl")
	}
	return exec.CommandContext(ctx, "cec-ctl", args...).CombinedOutput()
}
