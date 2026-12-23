package agentpaket

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"crypto/x509"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/extrempro/infobildschirme/agent/internal/control"
	"github.com/extrempro/infobildschirme/agent/internal/manifest"
	"github.com/extrempro/infobildschirme/agent/internal/testca"
	"github.com/extrempro/infobildschirme/agent/internal/update"
)

func must(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}

type eintrag struct {
	name, inhalt string
	typ          byte
}

func archiv(t *testing.T, eintraege ...eintrag) []byte {
	t.Helper()
	var b bytes.Buffer
	gz := gzip.NewWriter(&b)
	tw := tar.NewWriter(gz)
	for _, e := range eintraege {
		h := &tar.Header{Name: e.name, Typeflag: e.typ, Mode: 0o600, Size: int64(len(e.inhalt))}
		if e.typ == tar.TypeSymlink {
			h.Linkname, h.Size = e.inhalt, 0
		}
		must(t, tw.WriteHeader(h))
		if h.Size > 0 {
			_, err := tw.Write([]byte(e.inhalt))
			must(t, err)
		}
	}
	must(t, tw.Close())
	must(t, gz.Close())
	return b.Bytes()
}

func gut(t *testing.T, version string) []byte {
	return archiv(t, eintrag{"infobildschirme-agent", "programm " + version, tar.TypeReg},
		eintrag{"player/", "", tar.TypeDir}, eintrag{"player/index.html", "seite " + version, tar.TypeReg},
		eintrag{"player/assets/a.js", "js", tar.TypeReg})
}

type fall struct {
	a      *Ablage
	signer *testca.Signer
	gesund string
}

func neu(t *testing.T) *fall {
	t.Helper()
	ca := testca.New("Test")
	tmp := t.TempDir()
	return &fall{
		a: &Ablage{Dir: filepath.Join(tmp, "ablage"), Lauf: filepath.Join(tmp, "lauf"), Image: "0.10.0", Basis: 2,
			Roots: ca.RootPool(), Log: t.Logf},
		signer: ca.ManifestSigner(x509.ExtKeyUsageCodeSigning), gesund: filepath.Join(tmp, "gesund"),
	}
}

// paket writes a signed package folder like the download of the agent.
func (f *fall) paket(t *testing.T, version string, daten []byte, aendern func(*Inhalt)) string {
	t.Helper()
	dir := t.TempDir()
	sum := sha256.Sum256(daten)
	in := Inhalt{Art: Kennung, Version: version, Basis: 1,
		Paket: update.Datei{Datei: PaketFile, SHA256: hex.EncodeToString(sum[:]), Groesse: int64(len(daten))}}
	if aendern != nil {
		aendern(&in)
	}
	text, _ := json.Marshal(in)
	v, sig := f.signer.Sign(string(text))
	env, _ := json.Marshal(manifest.Envelope{Version: v, Inhalt: string(text), Signatur: sig, Zertifikat: f.signer.Chain})
	must(t, os.WriteFile(filepath.Join(dir, EnvelopeFile), env, 0o600))
	must(t, os.WriteFile(filepath.Join(dir, PaketFile), daten, 0o600))
	return dir
}

func (f *fall) waehlen(t *testing.T, erwartet string) {
	t.Helper()
	v, err := f.a.Waehlen()
	must(t, err)
	if v != erwartet {
		t.Fatalf("gewählt %q, erwartet %q", v, erwartet)
	}
	aktiv, programm, web, ok := Aktiv(f.a.Lauf)
	if ok != (erwartet != "") || aktiv != erwartet {
		t.Fatalf("aktiv %q %v", aktiv, ok)
	}
	if !ok {
		return
	}
	b, err := os.ReadFile(programm)
	must(t, err)
	if string(b) != "programm "+erwartet {
		t.Fatalf("falsches Programm: %s", b)
	}
	if info, _ := os.Stat(programm); info.Mode().Perm()&0o111 == 0 {
		t.Fatal("Programm nicht ausführbar")
	}
	if _, err := os.Stat(filepath.Join(web, "index.html")); err != nil {
		t.Fatal(err)
	}
}

func (f *fall) einspielen(t *testing.T, version string) {
	t.Helper()
	v, err := f.a.Uebernehmen(f.paket(t, version, gut(t, version), nil), time.Now())
	must(t, err)
	if v != version {
		t.Fatal(v)
	}
}

func (f *fall) bestaetigen(t *testing.T, version string) {
	t.Helper()
	must(t, os.WriteFile(f.gesund, []byte(control.GesundText("infobildschirme-agent/"+version)), 0o644))
	must(t, f.a.Beaufsichtigen(context.Background(), version, f.gesund, time.Second, time.Millisecond))
}

func TestOhnePaketLaeuftDasImage(t *testing.T) {
	f := neu(t)
	f.waehlen(t, "")
	if f.a.Offen() != "" {
		t.Fatal("offenes Update ohne Paket")
	}
}

func TestGesundWirdBestaetigt(t *testing.T) {
	f := neu(t)
	f.einspielen(t, "0.11.0")
	f.waehlen(t, "0.11.0")
	// A second package has to wait until this one is confirmed.
	if _, err := f.a.Uebernehmen(f.paket(t, "0.12.0", gut(t, "0.12.0"), nil), time.Now()); err == nil {
		t.Fatal("unbestätigte Version ersetzt")
	}
	f.bestaetigen(t, "0.11.0")
	for range Versuche + 2 {
		f.waehlen(t, "0.11.0")
	}
}

func TestNichtGesundGehtAufVorigeZurueck(t *testing.T) {
	f := neu(t)
	f.einspielen(t, "0.11.0")
	f.waehlen(t, "0.11.0")
	f.bestaetigen(t, "0.11.0")
	f.einspielen(t, "0.12.0")
	f.waehlen(t, "0.12.0")
	// The health file still names the previous agent: does not count.
	err := f.a.Beaufsichtigen(context.Background(), "0.12.0", f.gesund, 20*time.Millisecond, time.Millisecond)
	if !errors.Is(err, ErrZurueck) {
		t.Fatalf("Fehler: %v", err)
	}
	f.waehlen(t, "0.11.0")
}

func TestUngesundGehtSofortZurueck(t *testing.T) {
	f := neu(t)
	f.einspielen(t, "0.11.0")
	f.waehlen(t, "0.11.0")
	f.bestaetigen(t, "0.11.0")
	f.einspielen(t, "0.12.0")
	f.waehlen(t, "0.12.0")
	datei := filepath.Join(filepath.Dir(f.gesund), control.UngesundFile)
	must(t, os.WriteFile(datei, []byte(control.UngesundText("infobildschirme-agent/0.12.0")), 0o644))
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := f.a.Beaufsichtigen(ctx, "0.12.0", f.gesund, time.Hour, time.Millisecond); !errors.Is(err, ErrZurueck) {
		t.Fatalf("Fehler: %v", err)
	}
	f.waehlen(t, "0.11.0")
}

func TestAbstuerzeOhneAufsicht(t *testing.T) {
	f := neu(t)
	f.einspielen(t, "0.11.0")
	for range Versuche {
		f.waehlen(t, "0.11.0")
	}
	f.waehlen(t, "") // no previous package: agent of the image
	if err := f.a.Beaufsichtigen(context.Background(), "0.11.0", f.gesund, time.Second, time.Millisecond); !errors.Is(err, ErrZurueck) {
		t.Fatalf("Fehler: %v", err)
	}
}

func TestNeueresImageGewinnt(t *testing.T) {
	f := neu(t)
	f.einspielen(t, "0.11.0")
	f.waehlen(t, "0.11.0")
	f.bestaetigen(t, "0.11.0")
	f.a.Image = "0.11.0"
	f.waehlen(t, "")
	// The image was rolled back: the confirmed package runs again.
	f.a.Image = "0.10.0"
	f.waehlen(t, "0.11.0")
	// An older image without the needed interface: agent of the image.
	f.a.Basis = 0
	f.waehlen(t, "")
}

func TestBeschaedigtesPaketNachDemEinspielen(t *testing.T) {
	f := neu(t)
	f.einspielen(t, "0.11.0")
	f.waehlen(t, "0.11.0")
	f.bestaetigen(t, "0.11.0")
	must(t, os.WriteFile(filepath.Join(f.a.ordner("0.11.0"), PaketFile), gut(t, "0.66.0"), 0o600))
	f.waehlen(t, "")
}

func TestStartOhneGueltigeUhrzeit(t *testing.T) {
	f := neu(t)
	dir := f.paket(t, "0.11.0", gut(t, "0.11.0"), nil)
	// Installing needs a valid certificate …
	if _, err := f.a.Uebernehmen(dir, time.Now().AddDate(2, 0, 0)); err == nil {
		t.Fatal("mit abgelaufenem Zertifikat übernommen")
	}
	// … every later start only the signature.
	_, err := f.a.Uebernehmen(dir, time.Now())
	must(t, err)
	_, _, err = f.a.pruefen(f.a.ordner("0.11.0"), nil)
	must(t, err)
}

func TestUebernehmenLehntAb(t *testing.T) {
	for name, tc := range map[string]struct {
		version string
		aendern func(*Inhalt)
		daten   func(*testing.T) []byte
		text    string
	}{
		"älter als das Image": {version: "0.9.0", text: "Image bringt schon"},
		"gleich dem Image":    {version: "0.10.0", text: "Image bringt schon"},
		"Basis zu hoch":       {version: "0.11.0", aendern: func(in *Inhalt) { in.Basis = 3 }, text: "neueres Image"},
		"ohne Basis":          {version: "0.11.0", aendern: func(in *Inhalt) { in.Basis = 0 }, text: "Mindeststand"},
		"Image-Paket":         {version: "0.11.0", aendern: func(in *Inhalt) { in.Art = update.Art }, text: "kein Agent-Paket"},
		"Punkte als Version":  {version: "..", text: "ungültige Version"},
		"falsche Prüfsumme": {version: "0.11.0", aendern: func(in *Inhalt) { in.Paket.SHA256 = strings.Repeat("0", 64) },
			text: "passt nicht zur Signatur"},
		"fremder Pfad": {version: "0.11.0", text: "unerwarteter Eintrag", daten: func(t *testing.T) []byte {
			return archiv(t, eintrag{"player/../../x", "x", tar.TypeReg})
		}},
		"Verweis": {version: "0.11.0", text: "unerwarteter Eintrag", daten: func(t *testing.T) []byte {
			return archiv(t, eintrag{"player/index.html", "/etc/shadow", tar.TypeSymlink})
		}},
		"ohne Oberfläche": {version: "0.11.0", text: "index.html fehlt", daten: func(t *testing.T) []byte {
			return archiv(t, eintrag{"infobildschirme-agent", "x", tar.TypeReg})
		}},
	} {
		t.Run(name, func(t *testing.T) {
			f := neu(t)
			daten := gut(t, tc.version)
			if tc.daten != nil {
				daten = tc.daten(t)
			}
			_, err := f.a.Uebernehmen(f.paket(t, tc.version, daten, tc.aendern), time.Now())
			if err == nil || !strings.Contains(err.Error(), tc.text) {
				t.Fatalf("Fehler: %v", err)
			}
			f.waehlen(t, "")
		})
	}
	f := neu(t)
	f.a.Roots = testca.New("Fremd").RootPool()
	if _, err := f.a.Uebernehmen(f.paket(t, "0.11.0", gut(t, "0.11.0"), nil), time.Now()); err == nil {
		t.Fatal("fremde Signatur angenommen")
	}
}

func TestPaketart(t *testing.T) {
	f := neu(t)
	dir := f.paket(t, "0.11.0", gut(t, "0.11.0"), func(in *Inhalt) { in.Basis = 2 })
	env, err := update.ReadEnvelope(dir, EnvelopeFile)
	must(t, err)
	p, err := Paketart(2).Parse(env, f.a.Roots, time.Now())
	must(t, err)
	if p.Version != "0.11.0" || len(p.Dateien) != 1 {
		t.Fatalf("%+v", p)
	}
	must(t, Paketart(2).Load(dir, f.a.Roots, time.Now()))
	if _, err := Paketart(1).Parse(env, f.a.Roots, time.Now()); err == nil || !strings.Contains(err.Error(), "neueres Image") {
		t.Fatalf("Fehler: %v", err)
	}
}

func TestBasis(t *testing.T) {
	// The file that goes into the image.
	if n := Basis("../../../os-image/dateien/usr/lib/infobildschirme/basis"); n < 1 {
		t.Fatalf("Basis des Images: %d", n)
	}
	if Basis(filepath.Join(t.TempDir(), "fehlt")) != 0 {
		t.Fatal("Basis ohne Datei")
	}
}
