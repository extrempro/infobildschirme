// Package manifest checks the signed manifest envelope from the gateway (spec 6.7) and
// reads the parts the agent needs. The player UI validates the full schema itself
// (packages/manifest). Steps: docs/gateway-protokoll.md, section 3.
package manifest

import (
	"crypto/ecdsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"regexp"
	"time"
)

// Envelope is the signed manifest as delivered by the gateway.
type Envelope struct {
	Version    string `json:"version"`
	ErstelltAm string `json:"erstellt_am"`
	// Inhalt is the manifest as JSON text; the signature covers exactly these bytes.
	Inhalt     string `json:"inhalt"`
	Signatur   string `json:"signatur"`
	Zertifikat string `json:"zertifikat"`
}

// File is one media file of the manifest.
type File struct {
	SHA256  string `json:"sha256"`
	Groesse int64  `json:"groesse"`
	MIME    string `json:"mime"`
}

// Content holds the fields of the manifest the agent uses.
type Content struct {
	Schema     int `json:"schema"`
	Bildschirm struct {
		ID      string `json:"id"`
		Kuerzel string `json:"kuerzel"`
		Name    string `json:"name"`
		// Drehung is the rotation of the picture in degrees (0, 90, 180, 270), applied by
		// the kiosk; missing = 0.
		Drehung int `json:"drehung"`
		// DisplayEingang is the input the display should show ("HDMI 1"); empty = do not
		// correct (0.110.0, only over RS232).
		DisplayEingang string `json:"display_eingang"`
	} `json:"bildschirm"`
	Playlists []struct {
		Folien []struct {
			Art string `json:"art"`
			// Datei is empty for template slides (art "vorlage"); they draw on Spielplan.
			Datei string `json:"datei"`
			// Kampagne names the campaign of a campaign slide (art "kampagne").
			Kampagne string `json:"kampagne"`
			// Vorlage and Quelle: a Zabbix slide names its data source (0.113.0); its figures
			// come live (package live).
			Vorlage string `json:"vorlage"`
			Quelle  string `json:"quelle"`
		} `json:"folien"`
	} `json:"playlists"`
	// Kampagnen are the campaigns with places in the playlists (spec 7.5); the
	// agent only checks their file references, the player UI decides when they play.
	Kampagnen []struct {
		ID     string `json:"id"`
		Inhalt struct {
			Art   string `json:"art"`
			Datei string `json:"datei"`
		} `json:"inhalt"`
	} `json:"kampagnen"`
	Dateien []File `json:"dateien"`
	// Spielplan is the snapshot for template slides (optional); the agent only checks the
	// image references, the player UI reads the rest.
	Spielplan *struct {
		Produktionen []struct {
			Bild *struct {
				Datei string `json:"datei"`
			} `json:"bild"`
		} `json:"produktionen"`
	} `json:"spielplan"`
	// Update is the signed envelope of the image update for this screen (spec 6.6), checked
	// by package update against the root CA in the image; nil without.
	Update *Envelope `json:"update"`
	// AgentUpdate is the signed envelope of an agent package (agent and player UI without the
	// operating system), checked by package agentpaket like Update; nil without.
	AgentUpdate *Envelope `json:"agent_update"`
}

var eingangRe = regexp.MustCompile(`^[A-Za-z0-9 ]{1,20}$`)

var (
	shaRe     = regexp.MustCompile(`^[0-9a-f]{64}$`)
	versionRe = regexp.MustCompile(`^[0-9a-f]{32}$`)
)

// MaxFileSize guards against absurd sizes in a manifest (16 GiB).
const MaxFileSize = 16 << 30

// SchemaVersion is the manifest schema this agent understands.
const SchemaVersion = 1

// ValidRotation says whether the kiosk can rotate the picture by d degrees.
func ValidRotation(d int) bool { return d == 0 || d == 90 || d == 180 || d == 270 }

// ParseRoot reads the root certificate from the pairing into a pool.
func ParseRoot(rootPEM string) (*x509.CertPool, error) {
	pool := x509.NewCertPool()
	if !pool.AppendCertsFromPEM([]byte(rootPEM)) {
		return nil, errors.New("Wurzel-Zertifikat ist nicht lesbar")
	}
	return pool, nil
}

func parseChain(chainPEM string) ([]*x509.Certificate, error) {
	var certs []*x509.Certificate
	rest := []byte(chainPEM)
	for {
		var block *pem.Block
		block, rest = pem.Decode(rest)
		if block == nil {
			break
		}
		if block.Type != "CERTIFICATE" {
			continue
		}
		cert, err := x509.ParseCertificate(block.Bytes)
		if err != nil {
			return nil, err
		}
		certs = append(certs, cert)
	}
	if len(certs) == 0 {
		return nil, errors.New("ohne Zertifikat")
	}
	return certs, nil
}

// VerifySignature checks the envelope against the root CA: certificate chain with the
// usage codeSigning, signature over the bytes of Inhalt and version = first 32 hex digits
// of their SHA-256. Manifests and update packages (package update) share this envelope.
func VerifySignature(env *Envelope, roots *x509.CertPool, now time.Time) error {
	if !versionRe.MatchString(env.Version) {
		return errors.New("ungültige Version")
	}
	certs, err := parseChain(env.Zertifikat)
	if err != nil {
		return err
	}
	intermediates := x509.NewCertPool()
	for _, c := range certs[1:] {
		intermediates.AddCert(c)
	}
	leaf := certs[0]
	if _, err := leaf.Verify(x509.VerifyOptions{
		Roots:         roots,
		Intermediates: intermediates,
		CurrentTime:   now,
		KeyUsages:     []x509.ExtKeyUsage{x509.ExtKeyUsageCodeSigning},
	}); err != nil {
		return fmt.Errorf("Zertifikat nicht vertrauenswürdig: %w", err)
	}
	pub, ok := leaf.PublicKey.(*ecdsa.PublicKey)
	if !ok {
		return errors.New("Zertifikat ohne EC-Schlüssel")
	}
	sig, err := base64.StdEncoding.DecodeString(env.Signatur)
	if err != nil {
		return errors.New("Signatur nicht lesbar")
	}
	sum := sha256.Sum256([]byte(env.Inhalt))
	if !ecdsa.VerifyASN1(pub, sum[:], sig) {
		return errors.New("Signatur stimmt nicht")
	}
	if hex.EncodeToString(sum[:])[:32] != env.Version {
		return errors.New("Version passt nicht zum Inhalt")
	}
	return nil
}

// Ausgestellt is the time at which all certificates of the envelope were already valid (the
// latest „not before“). A package accepted once is checked against it at every start, so
// neither an expired signing certificate nor a wrong clock stops the player.
func (env *Envelope) Ausgestellt() (time.Time, error) {
	certs, err := parseChain(env.Zertifikat)
	if err != nil {
		return time.Time{}, err
	}
	var t time.Time
	for _, c := range certs {
		if c.NotBefore.After(t) {
			t = c.NotBefore
		}
	}
	return t, nil
}

// Verify checks the envelope against the root CA from the pairing (VerifySignature) and
// returns the parsed content: known schema and consistent file references.
func Verify(env *Envelope, roots *x509.CertPool, now time.Time) (*Content, error) {
	if err := VerifySignature(env, roots, now); err != nil {
		return nil, fmt.Errorf("Manifest: %w", err)
	}
	var c Content
	if err := json.Unmarshal([]byte(env.Inhalt), &c); err != nil {
		return nil, fmt.Errorf("Manifest: Inhalt nicht lesbar: %w", err)
	}
	if c.Schema != SchemaVersion {
		return nil, fmt.Errorf("Manifest: Schema %d wird nicht unterstützt", c.Schema)
	}
	if !ValidRotation(c.Bildschirm.Drehung) {
		return nil, errors.New("Manifest: ungültige Drehung")
	}
	if c.Bildschirm.DisplayEingang != "" && !eingangRe.MatchString(c.Bildschirm.DisplayEingang) {
		return nil, errors.New("Manifest: ungültiger Eingang des Displays")
	}
	known := make(map[string]bool, len(c.Dateien))
	for _, f := range c.Dateien {
		if !shaRe.MatchString(f.SHA256) || f.Groesse <= 0 || f.Groesse > MaxFileSize {
			return nil, errors.New("Manifest: ungültige Datei")
		}
		if f.MIME != "image/webp" && f.MIME != "video/mp4" && f.MIME != "font/woff2" {
			return nil, fmt.Errorf("Manifest: Dateityp %q wird nicht unterstützt", f.MIME)
		}
		if known[f.SHA256] {
			return nil, errors.New("Manifest: Datei doppelt")
		}
		known[f.SHA256] = true
	}
	kampagnen := make(map[string]bool, len(c.Kampagnen))
	for _, k := range c.Kampagnen {
		switch k.Inhalt.Art {
		case "bild", "video":
			if !known[k.Inhalt.Datei] {
				return nil, errors.New("Manifest: Kampagne verweist auf unbekannte Datei")
			}
		case "fokus":
			if c.Spielplan == nil {
				return nil, errors.New("Manifest: Kampagne mit Vorlage ohne Spielplan")
			}
		default:
			return nil, fmt.Errorf("Manifest: Kampagnen-Inhalt %q wird nicht unterstützt", k.Inhalt.Art)
		}
		kampagnen[k.ID] = true
	}
	for _, p := range c.Playlists {
		for _, f := range p.Folien {
			if f.Art == "kampagne" {
				if f.Datei != "" || !kampagnen[f.Kampagne] {
					return nil, errors.New("Manifest: Kampagnen-Folie ohne Kampagne")
				}
				continue
			}
			if f.Art == "vorlage" {
				if f.Datei != "" {
					return nil, errors.New("Manifest: Vorlagen-Folie mit Datei")
				}
				// Zabbix slides and notes show no programme (0.119.1; before, a screen with only
				// Zabbix slides rejected its manifest and stayed on the fallback screen)
				if c.Spielplan == nil && f.Vorlage != "zabbix" && f.Vorlage != "hinweis" {
					return nil, errors.New("Manifest: Vorlagen-Folie ohne Spielplan")
				}
				continue
			}
			if !known[f.Datei] {
				return nil, errors.New("Manifest: Folie verweist auf unbekannte Datei")
			}
		}
	}
	if c.Spielplan != nil {
		for _, p := range c.Spielplan.Produktionen {
			if p.Bild != nil && !known[p.Bild.Datei] {
				return nil, errors.New("Manifest: Spielplan-Bild verweist auf unbekannte Datei")
			}
		}
	}
	return &c, nil
}

// HatLive reports whether a slide shows live figures of a data source (spec 8.3).
func (c *Content) HatLive() bool {
	for _, p := range c.Playlists {
		for _, f := range p.Folien {
			if f.Art == "vorlage" && f.Vorlage == "zabbix" && f.Quelle != "" {
				return true
			}
		}
	}
	return false
}
