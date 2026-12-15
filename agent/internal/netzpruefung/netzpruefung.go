// Package netzpruefung watches the connection for the diagnosis: breaks of
// the gateway connection in the last 24 hours, whether the server's name resolves and how
// fast, and the Wi-Fi channel. Packet loss and latency measures the gateway itself.
package netzpruefung

import (
	"context"
	"net"
	"os/exec"
	"regexp"
	"strconv"
	"sync"
	"time"
)

// Stand is sent with the heartbeat.
type Stand struct {
	Abbrueche24h int `json:"abbrueche_24h"`
	// Abbrueche2h: breaks of the last two hours (0.107.0); the fleet warns on a sustained rate.
	Abbrueche2h int    `json:"abbrueche_2h"`
	DNSOK       *bool  `json:"dns_ok,omitempty"`
	DNSMs       *int64 `json:"dns_ms,omitempty"`
	WLANKanal   *int   `json:"wlan_kanal,omitempty"`
	WLANMHz     *int   `json:"wlan_mhz,omitempty"`
}

// Pruefer is safe for concurrent use.
type Pruefer struct {
	Now func() time.Time
	// Lookup resolves a name (replaceable in tests).
	Lookup func(ctx context.Context, host string) error
	// IW runs `iw dev <if> link` (replaceable in tests); nil = no Wi-Fi channel.
	IW func(ctx context.Context, iface string) ([]byte, error)

	mu        sync.Mutex
	abbrueche []time.Time
	verbunden bool
	geplant   bool
	dnsOK     *bool
	dnsMs     *int64
}

func (p *Pruefer) now() time.Time {
	if p.Now != nil {
		return p.Now()
	}
	return time.Now()
}

// Verbindung notes a change of the gateway connection; a loss counts as a break unless it
// was announced with Geplant.
func (p *Pruefer) Verbindung(on bool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.verbunden && !on && !p.geplant {
		p.abbrueche = append(p.abbrueche, p.now())
	}
	p.verbunden = on
	p.geplant = false
}

// Geplant marks the next loss as intended (server restart, device locked): no break.
func (p *Pruefer) Geplant() {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.geplant = true
}

// DNS resolves host and keeps the result.
func (p *Pruefer) DNS(ctx context.Context, host string) {
	lookup := p.Lookup
	if lookup == nil {
		lookup = func(ctx context.Context, h string) error {
			_, err := net.DefaultResolver.LookupHost(ctx, h)
			return err
		}
	}
	c, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	start := p.now()
	err := lookup(c, host)
	ok := err == nil
	ms := p.now().Sub(start).Milliseconds()
	p.mu.Lock()
	p.dnsOK = &ok
	if ok {
		p.dnsMs = &ms
	} else {
		p.dnsMs = nil
	}
	p.mu.Unlock()
}

// Stand returns the breaks of the last 24 hours, the last DNS result and the Wi-Fi channel
// of `wlan` (empty: no Wi-Fi).
func (p *Pruefer) Stand(ctx context.Context, wlan string) Stand {
	p.mu.Lock()
	grenze := p.now().Add(-24 * time.Hour)
	behalten := p.abbrueche[:0]
	for _, t := range p.abbrueche {
		if t.After(grenze) {
			behalten = append(behalten, t)
		}
	}
	p.abbrueche = behalten
	s := Stand{Abbrueche24h: len(behalten), DNSOK: p.dnsOK, DNSMs: p.dnsMs}
	zwei := p.now().Add(-2 * time.Hour)
	for _, t := range behalten {
		if t.After(zwei) {
			s.Abbrueche2h++
		}
	}
	p.mu.Unlock()
	if wlan != "" && p.IW != nil {
		if out, err := p.IW(ctx, wlan); err == nil {
			if mhz, ok := Frequenz(out); ok {
				k := Kanal(mhz)
				s.WLANMHz = &mhz
				if k > 0 {
					s.WLANKanal = &k
				}
			}
		}
	}
	return s
}

var ifaceRe = regexp.MustCompile(`^[A-Za-z0-9._-]{1,15}$`)

// IW runs the real `iw` (no shell, checked interface name).
func IW(ctx context.Context, iface string) ([]byte, error) {
	if !ifaceRe.MatchString(iface) {
		return nil, exec.ErrNotFound
	}
	c, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	return exec.CommandContext(c, "iw", "dev", iface, "link").Output()
}

var freqRe = regexp.MustCompile(`(?m)^\s*freq:\s*(\d{4,5})`)

// Frequenz reads "freq: 5180" from `iw dev … link`.
func Frequenz(out []byte) (int, bool) {
	m := freqRe.FindSubmatch(out)
	if m == nil {
		return 0, false
	}
	n, err := strconv.Atoi(string(m[1]))
	return n, err == nil
}

// Kanal converts a frequency in MHz to the Wi-Fi channel (2.4, 5 and 6 GHz); 0 if unknown.
func Kanal(mhz int) int {
	switch {
	case mhz == 2484:
		return 14
	case mhz >= 2412 && mhz <= 2472:
		return (mhz - 2407) / 5
	case mhz >= 5160 && mhz <= 5885:
		return (mhz - 5000) / 5
	case mhz >= 5955 && mhz <= 7115:
		return (mhz - 5950) / 5
	}
	return 0
}
