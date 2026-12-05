// Package control holds what agent and player UI share (pairing code, reload and
// identify requests, life sign of the UI) and carries out commands on the device:
// reload, identify, reboot, display on/off and the watchdog for the kiosk (spec 3.3, 6.3).
package control

import (
	"context"
	"os/exec"
	"sync"
	"time"
)

// IdentifyFor is how long the screen shows its name after "identifizieren".
const IdentifyFor = 30 * time.Second

// Commands are the external programs for actions on the device, each as argv (no
// shell). An empty command means the action is not set up.
type Commands struct {
	Reboot       []string
	KioskRestart []string
	DisplayOn    []string
	DisplayOff   []string
}

// Status is what the player UI gets from the local server.
type Status struct {
	// Zustand: "koppeln" (not paired yet), "bereit", "gesperrt" (certificate revoked;
	// the last content keeps playing).
	Zustand string `json:"zustand"`
	// Code to show while pairing; empty until the server accepted one.
	Code string `json:"code,omitempty"`
	// NeuLaden increases with every "neu_laden" command; the UI reloads on change.
	NeuLaden int `json:"neu_laden"`
	// IdentifizierenBis is set while the screen should show its name.
	IdentifizierenBis *time.Time `json:"identifizieren_bis,omitempty"`
}

// Control is safe for concurrent use.
type Control struct {
	Cmds Commands
	Log  func(format string, args ...any)
	// Run executes a command; replaceable in tests.
	Run func(ctx context.Context, argv []string) error
	Now func() time.Time
	// RebootDelay gives the acknowledgement time to reach the server.
	RebootDelay time.Duration

	mu            sync.Mutex
	zustand       string
	code          string
	reload        int
	identifyUntil time.Time
	lastUI        time.Time
	displayOn     *bool
}

// New returns a Control in the state "koppeln".
func New(cmds Commands, log func(string, ...any)) *Control {
	return &Control{
		Cmds: cmds, Log: log, Now: time.Now, RebootDelay: 2 * time.Second, zustand: "koppeln",
		Run: func(ctx context.Context, argv []string) error {
			ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
			defer cancel()
			return exec.CommandContext(ctx, argv[0], argv[1:]...).Run() //nolint:gosec // argv from local configuration
		},
	}
}

// SetZustand switches between "koppeln", "bereit" and "gesperrt".
func (c *Control) SetZustand(z string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.zustand = z
	if z != "koppeln" {
		c.code = ""
	}
}

// SetCode sets the pairing code to show.
func (c *Control) SetCode(code string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.code = code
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
	return s
}

// Execute carries out a command from the server and returns the result for the ack.
func (c *Control) Execute(befehl string) (ok bool, meldung string) {
	switch befehl {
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
	case "neu_starten":
		if len(c.Cmds.Reboot) == 0 {
			return false, "Neustart ist auf diesem Gerät nicht eingerichtet"
		}
		go func() {
			time.Sleep(c.RebootDelay)
			if err := c.Run(context.Background(), c.Cmds.Reboot); err != nil {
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
func (c *Control) LifeSign(zustand string) {
	on := zustand != "aus"
	c.mu.Lock()
	c.lastUI = c.Now()
	changed := c.displayOn == nil || *c.displayOn != on
	c.displayOn = &on
	c.mu.Unlock()
	if !changed {
		return
	}
	argv := c.Cmds.DisplayOff
	if on {
		argv = c.Cmds.DisplayOn
	}
	if len(argv) == 0 {
		return
	}
	go func() {
		if err := c.Run(context.Background(), argv); err != nil {
			c.Log("Display %s: %v", map[bool]string{true: "an", false: "aus"}[on], err)
		}
	}()
}

// Watchdog restarts the kiosk when the UI sent no life sign for `timeout`. After a
// start or restart it waits `grace` before it judges again.
func (c *Control) Watchdog(ctx context.Context, every, timeout, grace time.Duration) {
	if len(c.Cmds.KioskRestart) == 0 {
		return
	}
	c.mu.Lock()
	notBefore := c.Now().Add(grace)
	c.mu.Unlock()
	ticker := time.NewTicker(every)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
		c.mu.Lock()
		now, last := c.Now(), c.lastUI
		c.mu.Unlock()
		if now.Before(notBefore) || now.Sub(last) < timeout {
			continue
		}
		c.Log("Oberfläche meldet sich nicht – Kiosk wird neu gestartet")
		if err := c.Run(ctx, c.Cmds.KioskRestart); err != nil {
			c.Log("Kiosk-Neustart fehlgeschlagen: %v", err)
		}
		notBefore = c.Now().Add(grace)
	}
}
