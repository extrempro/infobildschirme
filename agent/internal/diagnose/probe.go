package diagnose

import (
	"context"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"time"
)

// Result of one active test, without raw error texts.
type Result struct {
	Done   bool
	OK     bool
	Kind   Kind
	Text   string // German text of the error
	Target string // what was tested, e.g. vpn.example.com:443
	Detail string // e.g. the addresses of a lookup or the HTTP status
}

// Probes are the results of the last active test run (Strg+Alt+I, key T).
type Probes struct {
	At         time.Time
	Lookup     Result // DNS lookup of the first name outside the VPN
	VPNServer  Result // TCP to the VPN server
	Management Result // HTTPS to the admin server
}

func failed(target string, err error) Result {
	kind, text := Classify(err)
	return Result{Done: true, Kind: kind, Text: text, Target: target}
}

// hostPort returns host and host:port of a URL, with the default port of its scheme.
func hostPort(raw string) (string, string, bool) {
	u, err := url.Parse(raw)
	if err != nil || u.Hostname() == "" {
		return "", "", false
	}
	port := u.Port()
	if port == "" {
		port = "443"
		if u.Scheme == "http" || u.Scheme == "ws" {
			port = "80"
		}
	}
	return u.Hostname(), net.JoinHostPort(u.Hostname(), port), true
}

// lookupHost is the name the DNS step tests: the VPN server when there is one (it must
// be resolvable without the VPN), else the admin server when there is no VPN at all.
func (sys System) lookupHost(server string) string {
	if sys.VPNConf.Server != "" {
		host, _, _ := hostPort(sys.VPNConf.Server)
		return host
	}
	if !sys.VPNConf.Enabled() {
		host, _, _ := hostPort(server)
		return host
	}
	return ""
}

// Probe runs the active tests; each one is limited in time, together at most ~12 s.
func (sys System) Probe(ctx context.Context, server string, at time.Time) Probes {
	p := Probes{At: at}
	if host := sys.lookupHost(server); host != "" {
		c, cancel := context.WithTimeout(ctx, 3*time.Second)
		addrs, err := sys.Lookup(c, host)
		cancel()
		if err != nil {
			p.Lookup = failed(host, err)
		} else {
			p.Lookup = Result{Done: true, OK: true, Target: host, Detail: joinMax(addrs, 2)}
		}
	}
	if sys.VPNConf.Server != "" {
		_, addr, _ := hostPort(sys.VPNConf.Server)
		c, cancel := context.WithTimeout(ctx, 3*time.Second)
		err := sys.Dial(c, addr)
		cancel()
		if err != nil {
			p.VPNServer = failed(addr, err)
		} else {
			p.VPNServer = Result{Done: true, OK: true, Target: addr}
		}
	}
	if server != "" {
		c, cancel := context.WithTimeout(ctx, 5*time.Second)
		status, err := sys.Get(c, server)
		cancel()
		switch {
		case err != nil:
			p.Management = failed(server, err)
		case status >= 500:
			p.Management = Result{Done: true, Kind: KindStatus, Text: "Server antwortet mit Fehler " + strconv.Itoa(status), Target: server}
		default:
			p.Management = Result{Done: true, OK: true, Target: server, Detail: "HTTP " + strconv.Itoa(status)}
		}
	}
	return p
}

func joinMax(list []string, n int) string {
	if len(list) > n {
		list = append(list[:n:n], "…")
	}
	out := ""
	for i, s := range list {
		if i > 0 {
			out += ", "
		}
		out += s
	}
	return out
}

func lookup(ctx context.Context, host string) ([]string, error) {
	return net.DefaultResolver.LookupHost(ctx, host)
}

func dial(ctx context.Context, addr string) error {
	var d net.Dialer
	c, err := d.DialContext(ctx, "tcp", addr)
	if err != nil {
		return err
	}
	return c.Close()
}

// get fetches a URL without following redirects; any answer counts as reached.
func get(ctx context.Context, raw string) (int, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, raw, nil)
	if err != nil {
		return 0, err
	}
	client := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	res, err := client.Do(req)
	if err != nil {
		return 0, err
	}
	_ = res.Body.Close()
	return res.StatusCode, nil
}
