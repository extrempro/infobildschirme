// Package agentpaket updates the agent and the player UI without the operating system (spec
// 6.6). A package is one signed archive. The root part (Ablage) belongs to the image: it checks
// the package when it is installed and again at every start, unpacks it to /run and goes back
// to the last good version, at last to the agent of the image.
package agentpaket

import (
	"crypto/x509"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/extrempro/infobildschirme/agent/internal/manifest"
	"github.com/extrempro/infobildschirme/agent/internal/update"
)

// File names in the package folder; fixed, so the signed content cannot point elsewhere.
const (
	EnvelopeFile = "agent-update.json"
	PaketFile    = "agent.tar.gz"
)

// Kennung marks the signed content as an agent package.
const Kennung = "infobildschirme-agent-update"

const maxPaket = 256 << 20

// Inhalt is the signed content. Basis is the interface number of the image it needs at least
// (os-image/dateien/usr/lib/infobildschirme/basis).
type Inhalt struct {
	Art     string       `json:"art"`
	Version string       `json:"version"`
	Basis   int          `json:"basis"`
	Paket   update.Datei `json:"paket"`
}

var shaRe = regexp.MustCompile(`^[0-9a-f]{64}$`)

// Parse checks signature and content of the envelope.
func Parse(env *manifest.Envelope, roots *x509.CertPool, now time.Time) (*Inhalt, error) {
	if err := manifest.VerifySignature(env, roots, now); err != nil {
		return nil, fmt.Errorf("Agent-Update: %w", err)
	}
	dec := json.NewDecoder(strings.NewReader(env.Inhalt))
	dec.DisallowUnknownFields()
	var in Inhalt
	if err := dec.Decode(&in); err != nil {
		return nil, fmt.Errorf("Agent-Update: Inhalt nicht lesbar: %w", err)
	}
	switch {
	case in.Art != Kennung:
		return nil, errors.New("Agent-Update: kein Agent-Paket")
	case !update.ValidVersion(in.Version) || strings.Trim(in.Version, ".") == "":
		// the version names a folder: never „.“ or „..“
		return nil, errors.New("Agent-Update: ungültige Version")
	case in.Basis < 1:
		return nil, errors.New("Agent-Update: Mindeststand des Images fehlt")
	case in.Paket.Datei != PaketFile:
		return nil, errors.New("Agent-Update: unerwarteter Dateiname")
	case !shaRe.MatchString(in.Paket.SHA256):
		return nil, errors.New("Agent-Update: ungültige Prüfsumme")
	case in.Paket.Groesse <= 0 || in.Paket.Groesse > maxPaket:
		return nil, errors.New("Agent-Update: ungültige Größe")
	}
	return &in, nil
}

// Basis reads the interface number of the image; 0 when it has none.
func Basis(path string) int {
	raw, err := os.ReadFile(path)
	if err != nil {
		return 0
	}
	n, err := strconv.Atoi(strings.TrimSpace(string(raw)))
	if err != nil || n < 0 {
		return 0
	}
	return n
}

func basisFehlt(in *Inhalt, basis int) error {
	if in.Basis > basis {
		return fmt.Errorf("Agent-Update %s braucht ein neueres Image (Basis %d, vorhanden %d)", in.Version, in.Basis, basis)
	}
	return nil
}

// Paketart lets update.Updater load agent packages on an image with this interface number.
func Paketart(basis int) *update.Paketart {
	return &update.Paketart{
		Name: "Agent-Update", Envelope: EnvelopeFile, Files: []string{PaketFile},
		Unit: "infobildschirme-agent-einspielen", Danach: "danach lädt die Anzeige kurz neu",
		Parse: func(env *manifest.Envelope, roots *x509.CertPool, now time.Time) (*update.Paket, error) {
			in, err := Parse(env, roots, now)
			if err != nil {
				return nil, err
			}
			if err := basisFehlt(in, basis); err != nil {
				return nil, err
			}
			return &update.Paket{Version: in.Version, Dateien: []update.Datei{in.Paket}}, nil
		},
		Load: func(dir string, roots *x509.CertPool, now time.Time) error {
			env, err := update.ReadEnvelope(dir, EnvelopeFile)
			if err != nil {
				return err
			}
			in, err := Parse(env, roots, now)
			if err != nil {
				return err
			}
			return update.CheckFile(dir, in.Paket)
		},
	}
}
