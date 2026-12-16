package manifest

import (
	"crypto/x509"
	"encoding/json"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/extrempro/infobildschirme/agent/internal/testca"
)

const shaA = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"

func content(extra string) string {
	return fmt.Sprintf(`{"schema":1,"bildschirm":{"id":"00000000-0000-4000-8000-000000000001","kuerzel":"S-01","name":"Foyer"},`+
		`"playlists":[{"folien":[{"datei":"%s"}]}],"dateien":[{"sha256":"%s","groesse":12,"mime":"image/webp"}]%s}`, shaA, shaA, extra)
}

func envelope(s *testca.Signer, inhalt string) *Envelope {
	version, sig := s.Sign(inhalt)
	return &Envelope{Version: version, ErstelltAm: "2027-01-13T10:00:00.000Z", Inhalt: inhalt, Signatur: sig, Zertifikat: s.Chain}
}

func TestVerify(t *testing.T) {
	ca := testca.New("Test")
	signer := ca.ManifestSigner(x509.ExtKeyUsageCodeSigning)
	now := time.Now()

	c, err := Verify(envelope(signer, content("")), ca.RootPool(), now)
	if err != nil {
		t.Fatal(err)
	}
	if c.Bildschirm.Kuerzel != "S-01" || len(c.Dateien) != 1 || c.Dateien[0].Groesse != 12 {
		t.Fatalf("Inhalt: %+v", c)
	}

	// Fonts of the look are files like media.
	if _, err := Verify(envelope(signer, strings.Replace(content(""), "image/webp", "font/woff2", 1)), ca.RootPool(), now); err != nil {
		t.Fatalf("Schrift abgelehnt: %v", err)
	}

	cases := map[string]func(e *Envelope) (*Envelope, *x509.CertPool, time.Time){
		"veränderter Inhalt": func(e *Envelope) (*Envelope, *x509.CertPool, time.Time) {
			e.Inhalt = strings.Replace(e.Inhalt, "Foyer", "Fremd", 1)
			return e, ca.RootPool(), now
		},
		"fremde Wurzel": func(e *Envelope) (*Envelope, *x509.CertPool, time.Time) {
			return e, testca.New("Fremd").RootPool(), now
		},
		"abgelaufenes Zertifikat": func(e *Envelope) (*Envelope, *x509.CertPool, time.Time) {
			return e, ca.RootPool(), now.Add(40 * 24 * time.Hour)
		},
		"falsche Version": func(e *Envelope) (*Envelope, *x509.CertPool, time.Time) {
			e.Version = strings.Repeat("0", 32)
			return e, ca.RootPool(), now
		},
		"Zertifikat ohne codeSigning": func(*Envelope) (*Envelope, *x509.CertPool, time.Time) {
			return envelope(ca.ManifestSigner(x509.ExtKeyUsageClientAuth), content("")), ca.RootPool(), now
		},
		"ohne Zwischen-CA": func(e *Envelope) (*Envelope, *x509.CertPool, time.Time) {
			e.Zertifikat = e.Zertifikat[:strings.Index(e.Zertifikat, "-----END CERTIFICATE-----")+len("-----END CERTIFICATE-----\n")]
			return e, ca.RootPool(), now
		},
		"unbekanntes Schema": func(*Envelope) (*Envelope, *x509.CertPool, time.Time) {
			return envelope(signer, strings.Replace(content(""), `"schema":1`, `"schema":2`, 1)), ca.RootPool(), now
		},
		"Folie ohne Datei": func(*Envelope) (*Envelope, *x509.CertPool, time.Time) {
			return envelope(signer, strings.Replace(content(""), `{"datei":"a`, `{"datei":"b`, 1)), ca.RootPool(), now
		},
		"fremder Dateityp": func(*Envelope) (*Envelope, *x509.CertPool, time.Time) {
			return envelope(signer, strings.Replace(content(""), "image/webp", "text/html", 1)), ca.RootPool(), now
		},
		"ungültige Drehung": func(*Envelope) (*Envelope, *x509.CertPool, time.Time) {
			return envelope(signer, strings.Replace(content(""), `"name":"Foyer"`, `"name":"Foyer","drehung":45`, 1)), ca.RootPool(), now
		},
		"Pfad statt Prüfsumme": func(*Envelope) (*Envelope, *x509.CertPool, time.Time) {
			return envelope(signer, strings.ReplaceAll(content(""), shaA, "../../etc/passwd")), ca.RootPool(), now
		},
	}
	for name, mutate := range cases {
		t.Run(name, func(t *testing.T) {
			e, roots, at := mutate(envelope(signer, content("")))
			if _, err := Verify(e, roots, at); err == nil {
				t.Fatal("angenommen")
			}
		})
	}
}

func TestVerifyIgnoresUnknownFields(t *testing.T) {
	ca := testca.New("Test")
	signer := ca.ManifestSigner(x509.ExtKeyUsageCodeSigning)
	// Fields the agent does not use (schedule, layout …) pass through to the player UI.
	if _, err := Verify(envelope(signer, content(`,"zeitplan":[],"abschaltzeit":null`)), ca.RootPool(), time.Now()); err != nil {
		t.Fatal(err)
	}
}

func TestVerifyRotation(t *testing.T) {
	ca := testca.New("Test")
	signer := ca.ManifestSigner(x509.ExtKeyUsageCodeSigning)
	c, err := Verify(envelope(signer, strings.Replace(content(""), `"name":"Foyer"`, `"name":"Foyer","drehung":270`, 1)), ca.RootPool(), time.Now())
	if err != nil || c.Bildschirm.Drehung != 270 {
		t.Fatalf("%v %+v", err, c)
	}
	c, err = Verify(envelope(signer, content("")), ca.RootPool(), time.Now())
	if err != nil || c.Bildschirm.Drehung != 0 {
		t.Fatalf("ohne Drehung: %v %+v", err, c)
	}
}

func TestVerifyTemplates(t *testing.T) {
	ca := testca.New("Test")
	signer := ca.ManifestSigner(x509.ExtKeyUsageCodeSigning)
	vorlage := `{"art":"vorlage","vorlage":"heute"},`
	mit := func(spielplan string) string {
		return strings.Replace(content(spielplan), `"folien":[`, `"folien":[`+vorlage, 1)
	}
	ok := mit(`,"spielplan":{"produktionen":[{"bild":{"datei":"` + shaA + `"}},{"bild":null}],"termine":[]}`)
	if _, err := Verify(envelope(signer, ok), ca.RootPool(), time.Now()); err != nil {
		t.Fatal(err)
	}
	// Zabbix slides and notes need no programme
	for _, v := range []string{"zabbix", "hinweis"} {
		ohne := strings.Replace(content(""), `"folien":[`, `"folien":[{"art":"vorlage","vorlage":"`+v+`"},`, 1)
		if _, err := Verify(envelope(signer, ohne), ca.RootPool(), time.Now()); err != nil {
			t.Fatalf("%s ohne Spielplan: %v", v, err)
		}
	}
	for name, inhalt := range map[string]string{
		"Vorlage ohne Spielplan":    mit(""),
		"Bild ohne Datei":           mit(`,"spielplan":{"produktionen":[{"bild":{"datei":"` + strings.Repeat("b", 64) + `"}}]}`),
		"Vorlage mit fremder Datei": strings.Replace(ok, `{"art":"vorlage",`, `{"art":"vorlage","datei":"x",`, 1),
	} {
		t.Run(name, func(t *testing.T) {
			if _, err := Verify(envelope(signer, inhalt), ca.RootPool(), time.Now()); err == nil {
				t.Fatal("angenommen")
			}
		})
	}
}

func TestVerifyCampaigns(t *testing.T) {
	ca := testca.New("Test")
	signer := ca.ManifestSigner(x509.ExtKeyUsageCodeSigning)
	kid := "00000000-0000-4000-8000-000000000009"
	folie := `{"art":"kampagne","kampagne":"` + kid + `","dauer_ms":10000},`
	mit := func(kampagnen string) string {
		return strings.Replace(content(kampagnen), `"folien":[`, `"folien":[`+folie, 1)
	}
	ok := mit(`,"kampagnen":[{"id":"` + kid + `","inhalt":{"art":"bild","datei":"` + shaA + `"}}]`)
	c, err := Verify(envelope(signer, ok), ca.RootPool(), time.Now())
	if err != nil {
		t.Fatal(err)
	}
	if len(c.Kampagnen) != 1 {
		t.Fatalf("Kampagnen: %+v", c.Kampagnen)
	}
	fokus := mit(`,"kampagnen":[{"id":"` + kid + `","inhalt":{"art":"fokus"}}],"spielplan":{"produktionen":[]}`)
	if _, err := Verify(envelope(signer, fokus), ca.RootPool(), time.Now()); err != nil {
		t.Fatal(err)
	}
	for name, inhalt := range map[string]string{
		"Folie ohne Kampagne":    mit(""),
		"Datei unbekannt":        mit(`,"kampagnen":[{"id":"` + kid + `","inhalt":{"art":"video","datei":"` + strings.Repeat("b", 64) + `"}}]`),
		"Vorlage ohne Spielplan": mit(`,"kampagnen":[{"id":"` + kid + `","inhalt":{"art":"fokus"}}]`),
		"unbekannter Inhalt":     mit(`,"kampagnen":[{"id":"` + kid + `","inhalt":{"art":"ton"}}]`),
	} {
		t.Run(name, func(t *testing.T) {
			if _, err := Verify(envelope(signer, inhalt), ca.RootPool(), time.Now()); err == nil {
				t.Fatal("angenommen")
			}
		})
	}
}

func TestParseRoot(t *testing.T) {
	if _, err := ParseRoot("kein PEM"); err == nil {
		t.Fatal("kaputte Wurzel angenommen")
	}
	if _, err := ParseRoot(testca.New("Test").RootPEM()); err != nil {
		t.Fatal(err)
	}
}

func TestHatLive(t *testing.T) {
	var c Content
	if err := json.Unmarshal([]byte(`{"playlists":[{"folien":[{"art":"vorlage","vorlage":"fokus"}]}]}`), &c); err != nil {
		t.Fatal(err)
	}
	if c.HatLive() {
		t.Fatal("Fokus hat keine Live-Daten")
	}
	if err := json.Unmarshal([]byte(`{"playlists":[{"folien":[{"art":"vorlage","vorlage":"zabbix","quelle":"11111111-1111-4111-8111-111111111111"}]}]}`), &c); err != nil {
		t.Fatal(err)
	}
	if !c.HatLive() {
		t.Fatal("Zabbix-Folie nicht erkannt")
	}
}
