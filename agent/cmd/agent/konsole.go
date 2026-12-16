package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os/signal"
	"syscall"
	"time"

	"github.com/extrempro/infobildschirme/agent/internal/anzeige"
	"github.com/extrempro/infobildschirme/agent/internal/control"
	"github.com/extrempro/infobildschirme/agent/internal/geraet"
	"github.com/extrempro/infobildschirme/agent/internal/hardware"
	"github.com/extrempro/infobildschirme/agent/internal/konsole"
	"github.com/extrempro/infobildschirme/agent/internal/netzpruefung"
)

// konsoleCommand asks the running agent for the maintenance menu (root on tty9):
// infobildschirme-agent konsole stand|display-pruefen|display-an|display-aus
func konsoleCommand(befehl string, stdout, stderr io.Writer) int {
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, syscall.SIGINT)
	defer stop()
	ctx, cancel := context.WithTimeout(ctx, 80*time.Second)
	defer cancel()
	ok, text, err := konsole.Fragen(ctx, konsole.Pfad, befehl)
	if errors.Is(err, konsole.ErrAgent) {
		fmt.Fprintln(stderr, "Der Agent antwortet nicht. Zustand: systemctl status infobildschirme-agent")
		return 1
	}
	if err != nil {
		fmt.Fprintln(stderr, err)
		return 2
	}
	fmt.Fprintln(stdout, text)
	if !ok {
		return 1
	}
	return 0
}

// konsoleHandler carries out the console commands with the parts of the running agent.
func konsoleHandler(ctl *control.Control, anz *anzeige.Pruefer, hw hardware.Reader,
	np *netzpruefung.Pruefer) konsole.Handler {
	g := geraet.Lesen("/sys", "/proc")
	zone, err := time.LoadLocation("Europe/Berlin")
	if err != nil {
		zone = time.UTC
	}
	return func(ctx context.Context, befehl string) (bool, string) {
		ok, text := konsoleAusfuehren(ctx, befehl, ctl, anz, hw, np, g, zone)
		return ok, konsole.Textkonsole(text)
	}
}

func konsoleAusfuehren(ctx context.Context, befehl string, ctl *control.Control, anz *anzeige.Pruefer,
	hw hardware.Reader, np *netzpruefung.Pruefer, g geraet.Angaben, zone *time.Location) (bool, string) {
	switch befehl {
	case "stand":
		steuerbar, aus := ctl.Display()
		v := np.Stand(ctx, "")
		h := hw.Read()
		s := konsole.Stand{Hersteller: g.Hersteller, Modell: g.Modell, BIOS: g.BIOS,
			SecureBoot: h.SecureBoot, Daten: h.Daten.Text(), Steuerbar: steuerbar, AusVonHand: aus,
			Abbrueche2h: v.Abbrueche2h, Abbrueche24h: v.Abbrueche24h}
		if e := anz.Stand(); e != nil {
			s.Pruefung, s.GeprueftUm = e.Text(), e.Zeit
		}
		return true, s.Text(zone)
	case "display-pruefen":
		c, cancel := context.WithTimeout(ctx, time.Minute)
		defer cancel()
		e := anz.Pruefen(c)
		return e.Ok(), e.Text()
	case "display-an":
		return ctl.Execute("konsole", "display_an")
	case "display-aus":
		return ctl.Execute("konsole", "display_aus")
	}
	return false, "Unbekannter Befehl"
}
