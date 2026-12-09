package diagnose

import (
	"bufio"
	"net"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
	"unicode"
)

// Step states. A failed step ends the chain: the steps after it are "offen".
const (
	StepOK      = "ok"
	StepWarning = "warnung"
	StepFailed  = "fehler"
	StepOpen    = "offen"
)

// Step is one link of the check chain in the info panel.
type Step struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	State  string `json:"zustand"`
	Text   string `json:"text"`
	Detail string `json:"detail,omitempty"`
	// Do says what to do when the step failed or warns.
	Do string `json:"tun,omitempty"`
}

// Chain is the check chain with the time of the last active test.
type Chain struct {
	Steps    []Step `json:"schritte"`
	ProbedAt string `json:"geprueft_um,omitempty"`
}

// chainInput is everything the chain is built from.
type chainInput struct {
	ifaces    []Interface
	route     string
	dns       []string
	resolver  bool // the local DNS service runs (its resolv.conf exists)
	synced    bool
	vpn       *VPNStatus
	probes    Probes
	server    string
	gateway   string
	paired    bool
	connected bool
	err       string
	errKind   Kind
}

func notChecked(id, name string) Step {
	return Step{ID: id, Name: name, State: StepOpen, Text: "noch nicht geprüft – Taste T"}
}

func firstActive(list []Interface) *Interface {
	for i := range list {
		if list[i].Active {
			return &list[i]
		}
	}
	return nil
}

// wireless returns the WLAN interfaces (sysfs "wireless" directory).
func (sys System) wireless(ifaces []Interface) []Interface {
	var out []Interface
	if sys.NetDir == "" {
		return out
	}
	for _, i := range ifaces {
		if sys.Exists(filepath.Join(sys.NetDir, i.Name, "wireless")) {
			out = append(out, i)
		}
	}
	return out
}

// signal reads the signal level in dBm from /proc/net/wireless.
func (sys System) signal(name string) (int, bool) {
	if sys.WirelessFile == "" {
		return 0, false
	}
	raw, err := os.ReadFile(sys.WirelessFile)
	if err != nil {
		return 0, false
	}
	for _, line := range strings.Split(string(raw), "\n") {
		kopf, rest, ok := strings.Cut(strings.TrimSpace(line), ":")
		if !ok || kopf != name {
			continue
		}
		f := strings.Fields(rest)
		if len(f) < 3 {
			return 0, false
		}
		v, err := strconv.ParseFloat(strings.TrimSuffix(f[2], "."), 64)
		if err != nil || v >= 0 || v < -120 {
			return 0, false
		}
		return int(v), true
	}
	return 0, false
}

// wired returns the wired interfaces: with a device, without wireless, not the VPN.
func (sys System) wired(ifaces []Interface) []Interface {
	var out []Interface
	for _, i := range ifaces {
		if i.MAC == "" || i.Name == sys.VPNConf.Interface {
			continue
		}
		if sys.NetDir != "" && (sys.Exists(filepath.Join(sys.NetDir, i.Name, "wireless")) ||
			!sys.Exists(filepath.Join(sys.NetDir, i.Name, "device"))) {
			continue
		}
		out = append(out, i)
	}
	return out
}

func (sys System) speed(name string) string {
	if sys.NetDir == "" {
		return ""
	}
	raw, err := os.ReadFile(filepath.Join(sys.NetDir, name, "speed"))
	if err != nil {
		return ""
	}
	mbit, err := strconv.Atoi(strings.TrimSpace(string(raw)))
	switch {
	case err != nil || mbit <= 0:
		return ""
	case mbit >= 1000 && mbit%1000 == 0:
		return strconv.Itoa(mbit/1000) + " Gbit/s"
	default:
		return strconv.Itoa(mbit) + " Mbit/s"
	}
}

// DNSServers reads the servers systemd-resolved got by DHCP.
func (sys System) DNSServers() []string {
	f, err := os.Open(sys.ResolvFile)
	if err != nil {
		return nil
	}
	defer f.Close()
	var out []string
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		fields := strings.Fields(sc.Text())
		if len(fields) == 2 && fields[0] == "nameserver" && net.ParseIP(fields[1]) != nil {
			out = append(out, fields[1])
		}
	}
	return out
}

// VPNError reads the line the enrolment wrapper wrote after a failure; it comes from
// the fixed messages in vpn-fehler.conf, still it is cut and cleaned.
func (sys System) VPNError() string {
	if sys.VPNConf.ErrorFile == "" {
		return ""
	}
	raw, err := os.ReadFile(sys.VPNConf.ErrorFile)
	if err != nil {
		return ""
	}
	line, _, _ := strings.Cut(string(raw), "\n")
	line = strings.Map(func(r rune) rune {
		if unicode.IsPrint(r) {
			return r
		}
		return -1
	}, strings.TrimSpace(line))
	if r := []rune(line); len(r) > 120 {
		line = string(r[:120]) + "…"
	}
	return line
}

func whatToDo(kind Kind, synced bool, where string) string {
	switch kind {
	case KindDNS:
		return "DNS-Eintrag für " + where + " prüfen; ist der Name nur im VPN bekannt, zuerst das VPN"
	case KindTimeout:
		return "Firewall bzw. VPN-Richtlinie zu " + where + " prüfen"
	case KindRefused:
		return "Dienst auf " + where + " prüfen (läuft er, richtiger Port?)"
	case KindUnreachable:
		return "Route bzw. VPN zu " + where + " prüfen"
	case KindCert:
		if !synced {
			return "Uhrzeit des Players prüfen (NTP, UDP 123)"
		}
		return "Zertifikat von " + where + " prüfen"
	case KindStatus:
		return "Dienst hinter " + where + " prüfen (Container, Reverse Proxy)"
	default:
		return ""
	}
}

func resultStep(id, name string, r Result, synced bool) Step {
	switch {
	case !r.Done:
		return notChecked(id, name)
	case r.OK:
		text := "erreichbar"
		if r.Detail != "" {
			text += " (" + r.Detail + ")"
		}
		return Step{ID: id, Name: name, State: StepOK, Text: text, Detail: r.Target}
	default:
		host := r.Target
		if h, _, ok := hostPort(r.Target); ok {
			host = h
		} else if h, _, err := net.SplitHostPort(r.Target); err == nil {
			host = h
		}
		return Step{ID: id, Name: name, State: StepFailed, Text: r.Text, Detail: r.Target, Do: whatToDo(r.Kind, synced, host)}
	}
}

// buildChain puts the steps in order and closes the chain after the first failure.
func (sys System) buildChain(in chainInput) Chain {
	var steps []Step
	wired := sys.wired(in.ifaces)

	// 1. Network: cable first (it also wins the route), else WLAN.
	var link *Interface
	for i := range wired {
		if wired[i].Active {
			link = &wired[i]
			break
		}
	}
	funk := sys.wireless(in.ifaces)
	ssid := sys.WLAN.SSID
	switch {
	case link != nil:
		text := link.Name + " verbunden (Kabel)"
		if sp := sys.speed(link.Name); sp != "" {
			text += " · " + sp
		}
		steps = append(steps, Step{ID: "netz", Name: "Netzwerk", State: StepOK, Text: text, Detail: link.MAC})
	case ssid != "" && firstActive(funk) != nil:
		link = firstActive(funk)
		text := "WLAN „" + ssid + "“ verbunden"
		if dbm, ok := sys.signal(link.Name); ok {
			text += " · " + strconv.Itoa(dbm) + " dBm"
		}
		steps = append(steps, Step{ID: "netz", Name: "Netzwerk", State: StepOK, Text: text, Detail: link.Name + " · " + link.MAC})
	case ssid != "" && len(funk) == 0:
		steps = append(steps, Step{ID: "netz", Name: "Netzwerk", State: StepFailed,
			Text: "kein Kabel und keine WLAN-Karte erkannt", Do: "Kabel stecken; WLAN-Karte und Treiber prüfen"})
	case ssid != "":
		steps = append(steps, Step{ID: "netz", Name: "Netzwerk", State: StepFailed,
			Text: "kein Kabel, WLAN „" + ssid + "“ nicht verbunden",
			Do:   "Kabel stecken – oder: WLAN in Reichweite? Name und Passwort in der Bau-Einstellung prüfen"})
	default:
		steps = append(steps, Step{ID: "netz", Name: "Netzwerk", State: StepFailed,
			Text: "kein Netzwerkkabel erkannt", Do: "Kabel, Netzwerkdose und Switch-Port prüfen"})
	}

	// 2. IP address (IPv4 by DHCP)
	var v4 []string
	if link != nil {
		for _, a := range link.Addresses {
			if ip, _, err := net.ParseCIDR(a); err == nil && ip.To4() != nil {
				v4 = append(v4, a)
			}
		}
	}
	if len(v4) == 0 {
		steps = append(steps, Step{ID: "ip", Name: "IP-Adresse", State: StepFailed,
			Text: "keine IP-Adresse per DHCP", Do: "DHCP-Server und VLAN des Switch-Ports prüfen"})
	} else {
		steps = append(steps, Step{ID: "ip", Name: "IP-Adresse", State: StepOK, Text: strings.Join(v4, ", ")})
	}

	// 3. Router
	if in.route == "" {
		steps = append(steps, Step{ID: "router", Name: "Router", State: StepFailed,
			Text: "kein Router per DHCP", Do: "DHCP-Option „Router“ prüfen"})
	} else {
		steps = append(steps, Step{ID: "router", Name: "Router", State: StepOK, Text: in.route})
	}

	// 4. DNS: servers by DHCP, and with a test one name outside the VPN.
	switch {
	case !in.resolver:
		steps = append(steps, Step{ID: "dns", Name: "DNS", State: StepFailed,
			Text: "DNS-Dienst läuft nicht (systemd-resolved)",
			Do:   "Dienst am Player prüfen: systemctl status systemd-resolved"})
	case len(in.dns) == 0:
		steps = append(steps, Step{ID: "dns", Name: "DNS", State: StepFailed,
			Text: "kein DNS-Server per DHCP", Do: "DHCP-Option „DNS-Server“ prüfen"})
	case in.probes.Lookup.Done && !in.probes.Lookup.OK:
		steps = append(steps, Step{ID: "dns", Name: "DNS", State: StepFailed,
			Text: in.probes.Lookup.Target + " nicht auflösbar", Detail: "Server " + joinMax(in.dns, 2),
			Do: "DNS-Server und Eintrag für " + in.probes.Lookup.Target + " prüfen"})
	case in.probes.Lookup.Done:
		steps = append(steps, Step{ID: "dns", Name: "DNS", State: StepOK,
			Text: in.probes.Lookup.Target + " → " + in.probes.Lookup.Detail, Detail: "Server " + joinMax(in.dns, 2)})
	default:
		steps = append(steps, Step{ID: "dns", Name: "DNS", State: StepOK, Text: "Server " + joinMax(in.dns, 2)})
	}

	// 5. Clock: only a warning, but certificates depend on it.
	if in.synced {
		steps = append(steps, Step{ID: "uhr", Name: "Uhrzeit", State: StepOK, Text: "synchronisiert"})
	} else {
		steps = append(steps, Step{ID: "uhr", Name: "Uhrzeit", State: StepWarning,
			Text: "nicht synchronisiert", Do: "NTP freigeben (UDP 123) oder per DHCP einen NTP-Server mitgeben"})
	}

	// 6.–8. VPN (only with a VPN client in the image)
	if sys.VPNConf.Enabled() {
		if sys.VPNConf.Server != "" {
			steps = append(steps, resultStep("vpnserver", "VPN-Server", in.probes.VPNServer, in.synced))
		}
		steps = append(steps, sys.vpnSteps(in.vpn)...)
	}

	// 9. Admin server
	mgmt := resultStep("verwaltung", "Verwaltung", in.probes.Management, in.synced)
	if mgmt.State == StepOpen {
		mgmt.Detail = in.server
	}
	steps = append(steps, mgmt)

	// 10. Pairing
	switch {
	case in.paired:
		steps = append(steps, Step{ID: "kopplung", Name: "Kopplung", State: StepOK, Text: "gekoppelt"})
	case in.err != "":
		steps = append(steps, Step{ID: "kopplung", Name: "Kopplung", State: StepFailed, Text: in.err,
			Do: whatToDo(in.errKind, in.synced, "der Verwaltung")})
	default:
		steps = append(steps, Step{ID: "kopplung", Name: "Kopplung", State: StepWarning,
			Text: "wartet auf Kopplung", Do: "Code vom Bildschirm in der Verwaltung unter „Geräte“ eingeben"})
	}

	// 11. Gateway
	switch {
	case !in.paired:
		steps = append(steps, Step{ID: "gateway", Name: "Gateway", State: StepOpen, Text: "erst nach der Kopplung"})
	case in.connected:
		steps = append(steps, Step{ID: "gateway", Name: "Gateway", State: StepOK, Text: "verbunden", Detail: in.gateway})
	default:
		text := in.err
		if text == "" {
			text = "nicht verbunden"
		}
		host, _, _ := hostPort(in.gateway)
		do := whatToDo(in.errKind, in.synced, host)
		if do == "" {
			do = "Gateway-Adresse in der Verwaltung und VPN-Richtlinie zum Gateway prüfen"
		}
		steps = append(steps, Step{ID: "gateway", Name: "Gateway", State: StepFailed, Text: text, Detail: in.gateway, Do: do})
	}

	// Close the chain after the first failure.
	for i, st := range steps {
		if st.State != StepFailed {
			continue
		}
		for j := i + 1; j < len(steps); j++ {
			steps[j] = Step{ID: steps[j].ID, Name: steps[j].Name, State: StepOpen, Text: "nicht geprüft"}
		}
		break
	}
	c := Chain{Steps: steps}
	if !in.probes.At.IsZero() {
		c.ProbedAt = in.probes.At.UTC().Format(time.RFC3339)
	}
	return c
}

func (sys System) vpnSteps(v *VPNStatus) []Step {
	enrol := Step{ID: "vpnanmeldung", Name: "VPN-Anmeldung"}
	link := Step{ID: "vpnverbindung", Name: "VPN-Verbindung"}
	if v == nil {
		v = &VPNStatus{State: VPNUnknown, Text: "Zustand nicht abfragbar"}
	}
	switch v.State {
	case VPNServiceDown:
		enrol.State, enrol.Text, enrol.Do = StepFailed, v.Text, "VPN-Dienst im Image prüfen (os-image/README, „VPN-Client“)"
	case VPNUnknown:
		enrol.State, enrol.Text = StepWarning, v.Text
	case VPNEnrolFailed:
		enrol.State, enrol.Text = StepFailed, v.Text
		enrol.Do = "Anmeldedaten und Server-Adresse im Anmeldeskript prüfen, Image neu bauen"
	case VPNEnrolling:
		enrol.State, enrol.Text = StepWarning, v.Text
	default:
		enrol.State, enrol.Text = StepOK, "angemeldet"
	}
	steps := []Step{enrol}
	if sys.VPNConf.Interface == "" {
		return steps
	}
	switch v.State {
	case VPNConnected:
		link.State, link.Text, link.Detail = StepOK, v.Text, v.Address
	case VPNNoLink:
		link.State, link.Text = StepFailed, v.Text
		link.Do = "Gerät in der VPN-Verwaltung prüfen (freigegeben, Gruppe, Richtlinien)"
	default:
		link.State, link.Text = StepOpen, "nicht geprüft"
	}
	return append(steps, link)
}

// firstProblem names the first failed step, for the history.
func firstProblem(c Chain) string {
	for _, st := range c.Steps {
		if st.State == StepFailed {
			return st.Name + ": " + st.Text
		}
	}
	return ""
}
