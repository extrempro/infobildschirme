// Package control holds what agent and player UI share (pairing code, reload and
// identify requests, life sign of the UI) and carries out commands on the device:
// reload, identify, reboot, display on/off and the watchdog for the kiosk (spec 3.3, 6.3).
package control

import (
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

// IdentifyFor is how long the screen shows its name after "identifizieren".
const IdentifyFor = 30 * time.Second

// Action is something the agent does on the device with a fixed program.
type Action int

// The actions and their programs are fixed; the configuration only switches them on.
const (
	// Reboot restarts the player: systemctl reboot.
	Reboot Action = iota
	// KioskRestart restarts cage and Chromium: systemctl restart infobildschirme-kiosk.service.
	KioskRestart
	// DisplayOn and DisplayOff switch the display via HDMI-CEC: cec-ctl on the configured device.
	DisplayOn
	DisplayOff
)

// Enabled says which actions are set up on this device.
type Enabled struct {
	Reboot       bool
	KioskRestart bool
	// CECDevice is the CEC adapter, e.g. /dev/cec0; empty = no display control.
	CECDevice string
}

var cecDeviceRe = regexp.MustCompile(`^/dev/cec[0-9]{1,2}$`)

// ValidCECDevice checks the device path from the configuration.
func ValidCECDevice(path string) bool { return cecDeviceRe.MatchString(path) }

// execute runs the fixed program of an action (no shell, no configurable command).
func execute(ctx context.Context, a Action, cecDevice string) error {
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	switch a {
	case Reboot:
		return exec.CommandContext(ctx, "systemctl", "reboot").Run()
	case KioskRestart:
		return exec.CommandContext(ctx, "systemctl", "restart", "infobildschirme-kiosk.service").Run()
	case DisplayOn, DisplayOff:
		if !ValidCECDevice(cecDevice) {
			return errors.New("CEC-Gerät ungültig")
		}
		what := "--standby"
		if a == DisplayOn {
			what = "--image-view-on"
		}
		return exec.CommandContext(ctx, "cec-ctl", "-d", cecDevice, "--to", "0", what).Run()
	default:
		return errors.New("unbekannte Aktion")
	}
}

// Anzeige switches the display (anzeige.Pruefer): the way used comes back ("RS232", "HDMI-CEC").
type Anzeige interface {
	Steuerbar() bool
	Schalten(ctx context.Context, an bool) (string, error)
}

// steuerbar: the display can be switched in some way.
func (c *Control) steuerbar() bool {
	if c.Anzeige != nil {
		return c.Anzeige.Steuerbar()
	}
	return c.On.CECDevice != ""
}

// schalten switches the display over Anzeige, else over CEC (Run).
func (c *Control) schalten(ctx context.Context, an bool) (string, error) {
	if c.Anzeige != nil {
		return c.Anzeige.Schalten(ctx, an)
	}
	action := DisplayOff
	if an {
		action = DisplayOn
	}
	return "HDMI-CEC", c.Run(ctx, action)
}

// Status is what the player UI gets from the local server.
type Status struct {
	// Zustand: "koppeln" (not paired yet), "bereit", "neu_koppeln" (certificate refused or
	// expired: the last content keeps playing, the code shows small) or "gesperrt"
	// (certificate revoked; the last content keeps playing).
	Zustand string `json:"zustand"`
	// Code to show while pairing; empty until the server accepted one.
	Code string `json:"code,omitempty"`
	// NeuLaden increases with every "neu_laden" command; the UI reloads on change.
	NeuLaden int `json:"neu_laden"`
	// IdentifizierenBis is set while the screen should show its name.
	IdentifizierenBis *time.Time `json:"identifizieren_bis,omitempty"`
	// TestbildBis is set while the screen should show the test pattern.
	TestbildBis *time.Time `json:"testbild_bis,omitempty"`
	// PruefseiteBis is set while the screen should show the bright page of the check after an
	// update (bildpruefung.Startprobe).
	PruefseiteBis *time.Time `json:"pruefseite_bis,omitempty"`
}

// TestbildFor is how long the test pattern stays (command "testbild").
const TestbildFor = 60 * time.Second

// Control is safe for concurrent use.
type Control struct {
	// Version of the agent as in the status; when set, only a UI loaded from this version
	// counts for UISeen (health check after an update).
	Version string
	On      Enabled
	Log     func(format string, args ...any)
	// Run carries out an action; replaceable in tests.
	Run func(ctx context.Context, a Action) error
	Now func() time.Time
	// DisplayDa says whether a screen is connected (hdmi.Angeschlossen); nil = always. Without
	// one the UI cannot start (no output for cage), so the watchdog leaves the kiosk alone.
	DisplayDa func() bool
	// RebootDelay gives the acknowledgement time to reach the server.
	RebootDelay time.Duration
	// DisplayDir holds files the kiosk reads at its start (readable by the kiosk user):
	// "drehung" with the rotation in degrees. Empty = no rotation support.
	DisplayDir string
	// Screenshot and Logs carry out the diagnosis commands (upload for command id);
	// nil = not available on this device.
	Screenshot func(ctx context.Context, id string) error
	Logs       func(ctx context.Context, id string) error
	// UpdateJetzt asks for the released image update at once (command „update_jetzt“);
	// nil = not available on this device.
	UpdateJetzt func() (bool, string)
	// UpdateErneut forgets a failed or rolled back update so it is tried again (command
	// „update_erneut“, 0.122.0); nil = not available on this device.
	UpdateErneut func() (bool, string)
	// Selbsttest checks DNS, time, storage, display, certificate and contents (diagnosis);
	// BeforeReboot notes a restart ordered by the IT. Both may be nil.
	Selbsttest   func() (bool, string)
	BeforeReboot func()
	// Prozesse lists the programs using the most memory and CPU; may be nil.
	Prozesse func() (bool, string)
	// DisplayPruefen finds out how the display can be controlled (package anzeige); may be nil.
	DisplayPruefen func() (bool, string)
	// Anzeige switches the display over RS232 (MDC) or HDMI-CEC (0.108.0); nil = only CEC
	// through Run with On.CECDevice, as before.
	Anzeige Anzeige

	mu            sync.Mutex
	zustand       string
	code          string
	reload        int
	identifyUntil time.Time
	testbildUntil time.Time
	pruefseiteBis time.Time
	// manualOff: the IT switched the display off; the UI's life signs do not switch it on
	// again until "display_an" (or a restart of the agent).
	manualOff  bool
	lastUI     time.Time
	uiPasst    bool
	displayOn  *bool
	wiedergabe Wiedergabe
	// health of the UI since the agent started (diagnosis)
	gesundheit Gesundheit
}

// Gesundheit counts problems of the UI since the agent started: restarts of the kiosk by
// the watchdog (UI silent), script errors and dropped video frames reported by the UI.
type Gesundheit struct {
	UINeustarts     int `json:"ui_neustarts"`
	UIFehler        int `json:"ui_fehler"`
	BilderVerworfen int `json:"bilder_verworfen"`
}

// Lebenszeichen is the body of the UI's life sign: playback plus new problems since the
// last life sign.
type Lebenszeichen struct {
	Wiedergabe
	Fehler    int `json:"fehler,omitempty"`
	Verworfen int `json:"verworfen,omitempty"`
	// Agent is the agent version from the first status the UI got: the version it was loaded from.
	Agent string `json:"agent,omitempty"`
}

// Wiedergabe is what the player UI reports with its life sign (diagnosis, spec 6.4):
// state, playlist and slide. Checked by the local server.
type Wiedergabe struct {
	Zustand    string `json:"zustand"`
	PlaylistID string `json:"playlist_id,omitempty"`
	Playlist   string `json:"playlist,omitempty"`
	// Folie is the position of the shown slide (from 1), Folien the number of slides.
	Folie  int `json:"folie,omitempty"`
	Folien int `json:"folien,omitempty"`
	// FolieSeit: when the shown slide last changed (set by the agent).
	FolieSeit *time.Time `json:"folie_seit,omitempty"`
}

// New returns a Control in the state "koppeln".
func New(on Enabled, log func(string, ...any)) *Control {
	c := &Control{On: on, Log: log, Now: time.Now, RebootDelay: 2 * time.Second, zustand: "koppeln"}
	c.Run = func(ctx context.Context, a Action) error { return execute(ctx, a, c.On.CECDevice) }
	return c
}

// SetZustand switches between "koppeln", "bereit", "neu_koppeln" (the gateway refused the
// certificate: the last content keeps playing, the code shows small; spec 6.1) and
// "gesperrt".
func (c *Control) SetZustand(z string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.zustand = z
	if z != "koppeln" && z != "neu_koppeln" {
		c.code = ""
	}
}

// SetCode sets the pairing code to show.
func (c *Control) SetCode(code string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.code = code
}

// Drehung returns the rotation the kiosk uses (0 without a file).
func (c *Control) Drehung() int {
	if c.DisplayDir == "" {
		return 0
	}
	raw, err := os.ReadFile(filepath.Join(c.DisplayDir, "drehung"))
	if err != nil {
		return 0
	}
	d, err := strconv.Atoi(strings.TrimSpace(string(raw)))
	if err != nil || (d != 90 && d != 180 && d != 270) {
		return 0
	}
	return d
}

// SetDrehung stores the rotation for the kiosk (spec 3.3). When it differs from what the
// kiosk uses, the kiosk restarts so it rotates its output; returns whether it changed.
func (c *Control) SetDrehung(d int) (bool, error) {
	if c.DisplayDir == "" {
		return false, nil
	}
	if d != 0 && d != 90 && d != 180 && d != 270 {
		return false, errors.New("ungültige Drehung")
	}
	if c.Drehung() == d {
		return false, nil
	}
	tmp, err := os.CreateTemp(c.DisplayDir, ".drehung-*")
	if err != nil {
		return false, err
	}
	defer os.Remove(tmp.Name())
	// Readable by the kiosk user, written only by the agent.
	if err := tmp.Chmod(0o644); err != nil {
		tmp.Close()
		return false, err
	}
	if _, err := tmp.WriteString(strconv.Itoa(d) + "\n"); err != nil {
		tmp.Close()
		return false, err
	}
	if err := tmp.Close(); err != nil {
		return false, err
	}
	if err := os.Rename(tmp.Name(), filepath.Join(c.DisplayDir, "drehung")); err != nil {
		return false, err
	}
	c.Log("Drehung der Anzeige: %d°", d)
	if c.On.KioskRestart {
		if err := c.Run(context.Background(), KioskRestart); err != nil {
			c.Log("Kiosk-Neustart fehlgeschlagen: %v", err)
		}
	}
	return true, nil
}

// UISeen says whether the player UI of this version has sent a life sign since the start. The
// page of the previous version may still be open after an agent update; it does not count.
func (c *Control) UISeen() bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.uiPasst
}

// Gesund is the rule for the health check after an image update (spec 6.6): the UI lives
// and the gateway is reached or a manifest plays (offline with the last state counts). Without
// a screen the UI cannot start; then the reached gateway is enough, so an update does not
// roll back only because the display was switched off.
func Gesund(uiSeen, gateway, manifest, display bool) bool {
	if !display {
		return gateway
	}
	return uiSeen && (gateway || manifest)
}

// GesundText is the content of the health file: it names the version that is healthy, so the
// check after an agent update does not take the answer of the previous agent.
func GesundText(version string) string { return strings.TrimSpace("gesund "+version) + "\n" }

// UngesundFile lies next to the health file when the check after an update failed for good, so
// the player goes back at once; UngesundText names the version.
const UngesundFile = "ungesund"

func UngesundText(version string) string {
	return strings.TrimSpace("ungesund "+version) + "\n"
}

// MarkHealthy writes `path` once `ok` holds, checked every `every`, for the health check
// after an image update (spec 6.6, infobildschirme-gesund). It writes once and returns.
func (c *Control) MarkHealthy(ctx context.Context, every time.Duration, ok func() bool, path string) {
	ticker := time.NewTicker(every)
	defer ticker.Stop()
	for {
		if ok() {
			if err := os.WriteFile(path, []byte(GesundText(c.Version)), 0o644); err != nil {
				c.Log("Gesund-Meldung nicht geschrieben: %v", err)
			}
			return
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

// Pruefseite shows the bright check page until t; the zero time ends it.
func (c *Control) Pruefseite(t time.Time) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.pruefseiteBis = t
}

// Status returns the snapshot for the player UI.
func (c *Control) Status() Status {
	c.mu.Lock()
	defer c.mu.Unlock()
	s := Status{Zustand: c.zustand, Code: c.code, NeuLaden: c.reload}
	if c.Now().Before(c.identifyUntil) {
		t := c.identifyUntil
		s.IdentifizierenBis = &t
	}
	if c.Now().Before(c.testbildUntil) {
		t := c.testbildUntil
		s.TestbildBis = &t
	}
	if c.Now().Before(c.pruefseiteBis) {
		t := c.pruefseiteBis
		s.PruefseiteBis = &t
	}
	return s
}

// Execute carries out a command from the server and returns the result for the ack.
// Screenshot and logs take some seconds (upload); the gateway client runs commands outside
// its read loop.
func (c *Control) Execute(id, befehl string) (ok bool, meldung string) {
	switch befehl {
	case "screenshot", "logs":
		run := c.Screenshot
		if befehl == "logs" {
			run = c.Logs
		}
		if run == nil {
			return false, "Auf diesem Gerät nicht eingerichtet"
		}
		ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
		defer cancel()
		if err := run(ctx, id); err != nil {
			return false, err.Error()
		}
		return true, ""
	case "testbild":
		c.mu.Lock()
		c.testbildUntil = c.Now().Add(TestbildFor)
		c.mu.Unlock()
		return true, ""
	case "display_aus", "display_an":
		if !c.steuerbar() {
			return false, "Keine Display-Steuerung auf diesem Gerät (weder RS232 noch HDMI-CEC) – „Display prüfen“ zeigt, woran es liegt"
		}
		on := befehl == "display_an"
		weg, err := c.schalten(context.Background(), on)
		if err != nil {
			c.Log("Display %s: %v", map[bool]string{true: "an", false: "aus"}[on], err)
			return false, "Das Display reagiert nicht (weder über RS232 noch HDMI-CEC)"
		}
		c.mu.Lock()
		c.manualOff = !on
		c.displayOn = &on
		c.mu.Unlock()
		if on {
			return true, "Display an per " + weg
		}
		return true, "Display aus per " + weg + " bis „Display an“ oder Neustart"
	case "update_jetzt":
		if c.UpdateJetzt == nil {
			return false, "Image-Updates sind auf diesem Gerät nicht eingerichtet"
		}
		return c.UpdateJetzt()
	case "update_erneut":
		if c.UpdateErneut == nil {
			return false, "Image-Updates sind auf diesem Gerät nicht eingerichtet"
		}
		return c.UpdateErneut()
	case "neu_laden":
		c.mu.Lock()
		c.reload++
		c.mu.Unlock()
		return true, ""
	case "identifizieren":
		c.mu.Lock()
		c.identifyUntil = c.Now().Add(IdentifyFor)
		c.mu.Unlock()
		return true, ""
	case "selbsttest":
		if c.Selbsttest == nil {
			return false, "Selbsttest ist auf diesem Gerät nicht eingerichtet"
		}
		return c.Selbsttest()
	case "display_pruefen":
		if c.DisplayPruefen == nil {
			return false, "Display prüfen ist auf diesem Gerät nicht eingerichtet"
		}
		return c.DisplayPruefen()
	case "prozesse":
		if c.Prozesse == nil {
			return false, "Prozessliste ist auf diesem Gerät nicht eingerichtet"
		}
		return c.Prozesse()
	case "neu_starten":
		if !c.On.Reboot {
			return false, "Neustart ist auf diesem Gerät nicht eingerichtet"
		}
		if c.BeforeReboot != nil {
			c.BeforeReboot()
		}
		go func() {
			time.Sleep(c.RebootDelay)
			if err := c.Run(context.Background(), Reboot); err != nil {
				c.Log("Neustart fehlgeschlagen: %v", err)
			}
		}()
		return true, "Neustart in Kürze"
	default:
		return false, "Unbekannter Befehl"
	}
}

// LifeSign records that the player UI is alive and what it shows ("playlist",
// "rueckfall", "aus", "koppeln"). In the shutdown time ("aus") the display is switched
// off, otherwise on; the command only runs when the state changes.
func (c *Control) LifeSign(l Lebenszeichen) {
	w := l.Wiedergabe
	zustand := w.Zustand
	on := zustand != "aus"
	c.mu.Lock()
	now := c.Now()
	c.lastUI = now
	if c.Version == "" || l.Agent == c.Version {
		c.uiPasst = true
	}
	vorher := c.wiedergabe
	if vorher.FolieSeit == nil || vorher.Zustand != w.Zustand || vorher.PlaylistID != w.PlaylistID ||
		vorher.Folie != w.Folie {
		t := now.UTC().Truncate(time.Second)
		w.FolieSeit = &t
	} else {
		w.FolieSeit = vorher.FolieSeit
	}
	c.wiedergabe = w
	c.gesundheit.UIFehler += l.Fehler
	c.gesundheit.BilderVerworfen += l.Verworfen
	if zustand == "notfall" {
		// An emergency must be seen: it switches the display on, also after "display_aus".
		c.manualOff = false
	}
	if c.manualOff {
		// Switched off by the IT: stays off, whatever the UI shows.
		c.mu.Unlock()
		return
	}
	changed := c.displayOn == nil || *c.displayOn != on
	c.displayOn = &on
	c.mu.Unlock()
	if !changed {
		return
	}
	if !c.steuerbar() {
		return
	}
	go func() {
		if _, err := c.schalten(context.Background(), on); err != nil {
			c.Log("Display %s: %v", map[bool]string{true: "an", false: "aus"}[on], err)
		}
	}()
}

// Wiedergabe returns the last report of the UI; nil when it is older than `maxAge` (the
// UI reports every 15 s) or there was none.
func (c *Control) Wiedergabe(maxAge time.Duration) *Wiedergabe {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.lastUI.IsZero() || c.Now().Sub(c.lastUI) > maxAge {
		return nil
	}
	w := c.wiedergabe
	return &w
}

// Gesundheit returns the counters of the UI since the agent started.
func (c *Control) Gesundheit() Gesundheit {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.gesundheit
}

// Bildlage is what the image check needs: what the UI shows, or nil when no content should be
// visible (not paired, shutdown time, display switched off by the IT, no recent report).
func (c *Control) Bildlage(maxAge time.Duration) *Wiedergabe {
	c.mu.Lock()
	defer c.mu.Unlock()
	w := c.wiedergabe
	if c.lastUI.IsZero() || c.Now().Sub(c.lastUI) > maxAge || c.manualOff {
		return nil
	}
	switch w.Zustand {
	case "playlist", "wegweiser", "rueckfall", "notfall":
		return &w
	}
	return nil
}

// AnzeigeNeu restarts the kiosk because the picture is frozen (image check, 0.134.2); it counts
// like a restart by the watchdog.
func (c *Control) AnzeigeNeu(ctx context.Context) {
	if !c.On.KioskRestart {
		return
	}
	c.mu.Lock()
	c.gesundheit.UINeustarts++
	c.mu.Unlock()
	if err := c.Run(ctx, KioskRestart); err != nil {
		c.Log("Kiosk-Neustart fehlgeschlagen: %v", err)
	}
}

// DisplaySoll says whether the display should be on now (display watch, 0.110.0): off when
// the IT switched it off or the UI reported the shutdown time in the last two minutes; on
// otherwise – also without a recent report, so a display in standby is woken up for the UI
// after a start (without picture signal the kiosk cannot start).
func (c *Control) DisplaySoll() bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.manualOff {
		return false
	}
	if !c.lastUI.IsZero() && c.Now().Sub(c.lastUI) <= 2*time.Minute && c.wiedergabe.Zustand == "aus" {
		return false
	}
	return true
}

// Display reports whether the display can be switched (RS232 or CEC) and whether the IT
// switched it off; for the diagnosis in the admin UI.
func (c *Control) Display() (steuerbar, ausGeschaltet bool) {
	s := c.steuerbar()
	c.mu.Lock()
	defer c.mu.Unlock()
	return s, c.manualOff
}

// Watchdog restarts the kiosk when the UI sent no life sign for `timeout`. After a
// start or restart it waits `grace` before it judges again.
func (c *Control) Watchdog(ctx context.Context, every, timeout, grace time.Duration) {
	if !c.On.KioskRestart {
		return
	}
	c.mu.Lock()
	notBefore := c.Now().Add(grace)
	c.mu.Unlock()
	ticker := time.NewTicker(every)
	defer ticker.Stop()
	ohneDisplay := false
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
		c.mu.Lock()
		now, last := c.Now(), c.lastUI
		c.mu.Unlock()
		// No screen connected (switched off, cable out): restarting cannot help. Once it is
		// back, the UI gets the grace time again before the watchdog judges.
		if c.DisplayDa != nil && !c.DisplayDa() {
			if !ohneDisplay {
				c.Log("Kein Display angeschlossen – Kiosk-Neustarts ausgesetzt")
				ohneDisplay = true
			}
			notBefore = now.Add(grace)
			continue
		}
		if ohneDisplay {
			c.Log("Display wieder angeschlossen")
			ohneDisplay = false
		}
		if now.Before(notBefore) || now.Sub(last) < timeout {
			continue
		}
		c.Log("Oberfläche meldet sich nicht – Kiosk wird neu gestartet")
		c.mu.Lock()
		c.gesundheit.UINeustarts++
		c.mu.Unlock()
		if err := c.Run(ctx, KioskRestart); err != nil {
			c.Log("Kiosk-Neustart fehlgeschlagen: %v", err)
		}
		notBefore = c.Now().Add(grace)
	}
}
