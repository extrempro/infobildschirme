package main

import (
	"context"
	"fmt"
	"net"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/extrempro/infobildschirme/agent/internal/anzeige"
	"github.com/extrempro/infobildschirme/agent/internal/config"
	"github.com/extrempro/infobildschirme/agent/internal/erneuerung"
	"github.com/extrempro/infobildschirme/agent/internal/hdmi"
	"github.com/extrempro/infobildschirme/agent/internal/metrics"
)

// pruefung is one line of the self test.
type pruefung struct {
	ok   bool
	text string
}

// selbsttest checks what most often explains a dark screen (diagnosis):
// name resolution of the server, time sync, free storage, HDMI signal, certificate and
// contents. The answer is one line for the command result (at most 300 characters).
func selbsttest(ctx context.Context, cfg *config.Config, r metrics.Reader, zertifikat string, inhalte bool, display *anzeige.Ergebnis) (bool, string) {
	var p []pruefung
	if u, err := url.Parse(cfg.ServerURL); err == nil && u.Hostname() != "" {
		c, cancel := context.WithTimeout(ctx, 3*time.Second)
		_, err := net.DefaultResolver.LookupHost(c, u.Hostname())
		cancel()
		p = append(p, pruefung{err == nil, map[bool]string{true: "DNS ok", false: "DNS-Fehler"}[err == nil]})
	}
	// systemd-timesyncd creates this file once the clock is synchronised
	_, err := os.Stat("/run/systemd/timesync/synchronized")
	p = append(p, pruefung{err == nil, map[bool]string{true: "Uhr synchron", false: "Uhr nicht synchronisiert"}[err == nil]})
	if v := r.Read(); v.SpeicherFreiGB != nil {
		p = append(p, pruefung{*v.SpeicherFreiGB >= 1, fmt.Sprintf("%.1f GB frei", *v.SpeicherFreiGB)})
	}
	if h := hdmi.Read(r.SysRoot); h != nil {
		p = append(p, pruefung{h.Verbunden, map[bool]string{true: "HDMI-Signal", false: "Kein HDMI-Signal"}[h.Verbunden]})
	}
	if _, bis, err := erneuerung.Due(zertifikat, time.Now()); err == nil {
		tage := int(time.Until(bis).Hours() / 24)
		p = append(p, pruefung{tage > 14, fmt.Sprintf("Zertifikat noch %d Tage", tage)})
	}
	p = append(p, pruefung{inhalte, map[bool]string{true: "Inhalte vorhanden", false: "Keine Inhalte"}[inhalte]})
	// Display control from the last „Display prüfen“: only when there is one – a player
	// without RS232 or CEC is no fault.
	if display != nil && display.Ok() {
		art := "CEC"
		if display.MDC.Antwortet {
			art = "RS232 (MDC)"
		}
		p = append(p, pruefung{true, "Display steuerbar per " + art})
	}
	alle := true
	teile := make([]string, 0, len(p))
	for _, x := range p {
		zeichen := "✓"
		if !x.ok {
			zeichen, alle = "✗", false
		}
		teile = append(teile, zeichen+" "+x.text)
	}
	return alle, strings.Join(teile, " · ")
}
