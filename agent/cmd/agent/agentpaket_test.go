package main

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
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/extrempro/infobildschirme/agent/internal/agentpaket"
	"github.com/extrempro/infobildschirme/agent/internal/config"
	"github.com/extrempro/infobildschirme/agent/internal/control"
	"github.com/extrempro/infobildschirme/agent/internal/manifest"
	"github.com/extrempro/infobildschirme/agent/internal/testca"
	"github.com/extrempro/infobildschirme/agent/internal/update"
	"github.com/extrempro/infobildschirme/agent/internal/version"
)

func agentPaketOrdner(t *testing.T, ca *testca.CA, v string) string {
	t.Helper()
	var b bytes.Buffer
	gz := gzip.NewWriter(&b)
	tw := tar.NewWriter(gz)
	for _, name := range []string{"infobildschirme-agent", "player/index.html"} {
		_ = tw.WriteHeader(&tar.Header{Name: name, Typeflag: tar.TypeReg, Mode: 0o644, Size: 1})
		_, _ = tw.Write([]byte("x"))
	}
	_ = tw.Close()
	_ = gz.Close()
	sum := sha256.Sum256(b.Bytes())
	text, _ := json.Marshal(agentpaket.Inhalt{Art: agentpaket.Kennung, Version: v, Basis: 1,
		Paket: update.Datei{Datei: agentpaket.PaketFile, SHA256: hex.EncodeToString(sum[:]), Groesse: int64(b.Len())}})
	signer := ca.ManifestSigner(x509.ExtKeyUsageCodeSigning)
	id, sig := signer.Sign(string(text))
	env, _ := json.Marshal(manifest.Envelope{Version: id, Inhalt: string(text), Signatur: sig, Zertifikat: signer.Chain})
	dir := t.TempDir()
	if err := errors.Join(os.WriteFile(filepath.Join(dir, agentpaket.EnvelopeFile), env, 0o600),
		os.WriteFile(filepath.Join(dir, agentpaket.PaketFile), b.Bytes(), 0o600)); err != nil {
		t.Fatal(err)
	}
	return dir
}

// The whole way with a restart that chooses the version like systemd does (ExecStartPre).
func TestAgentEinspielen(t *testing.T) {
	ca := testca.New("Test")
	tmp := t.TempDir()
	a := &agentpaket.Ablage{Dir: filepath.Join(tmp, "a"), Lauf: filepath.Join(tmp, "l"), Image: "0.10.0", Basis: 1, Roots: ca.RootPool()}
	gesund := filepath.Join(tmp, "gesund")
	meldet := true
	var gestartet []string
	neustart := func() error {
		if err := agentpaketAusfuehren(context.Background(), "agent-waehlen", a, "", gesund, 0, 0, nil, nil, &bytes.Buffer{}); err != nil {
			return err
		}
		v, _, _, _ := agentpaket.Aktiv(a.Lauf)
		gestartet = append(gestartet, v)
		if meldet {
			return os.WriteFile(gesund, []byte(control.GesundText("infobildschirme-agent/"+v)), 0o644)
		}
		return nil
	}
	anzeigen := 0
	anzeige := func() error { anzeigen++; return nil }
	spielen := func(v string) error {
		return agentpaketAusfuehren(context.Background(), "agent-einspielen", a, agentPaketOrdner(t, ca, v), gesund,
			50*time.Millisecond, time.Millisecond, neustart, anzeige, &bytes.Buffer{})
	}
	if err := spielen("0.11.0"); err != nil {
		t.Fatal(err)
	}
	meldet = false
	if err := spielen("0.12.0"); !errors.Is(err, agentpaket.ErrZurueck) {
		t.Fatalf("Fehler: %v", err)
	}
	if !slices.Equal(gestartet, []string{"0.11.0", "0.12.0", "0.11.0"}) {
		t.Fatalf("gestartet: %v", gestartet)
	}
	if anzeigen != 1 {
		t.Fatalf("Anzeige nach dem Zurücksetzen %d-mal neu gestartet", anzeigen)
	}
	// Nothing open: the check after a reboot is done at once.
	if err := agentpaketAusfuehren(context.Background(), "agent-bestaetigen", a, "", gesund, 0, 0, neustart, anzeige, &bytes.Buffer{}); err != nil {
		t.Fatal(err)
	}
}

func TestAgentStarten(t *testing.T) {
	lauf := t.TempDir()
	aufrufe := 0
	var programm string
	var env []string
	ausfuehren := func(p string, _, e []string) error {
		aufrufe++
		programm, env = p, e
		return errors.New("exec format error")
	}
	agentStarten(lauf, nil, ausfuehren)
	if aufrufe != 0 {
		t.Fatal("ohne Paket gestartet")
	}
	if err := os.WriteFile(filepath.Join(lauf, "aktiv"), []byte("0.11.0\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	agentStarten(lauf, []string{"INFOBILDSCHIRME_WEB_DIR=/alt", "PATH=/bin"}, ausfuehren) // returns: the image runs
	if programm != filepath.Join(lauf, "0.11.0", "infobildschirme-agent") {
		t.Fatal(programm)
	}
	want := []string{"PATH=/bin", "INFOBILDSCHIRME_WEB_DIR=" + filepath.Join(lauf, "0.11.0", "player"), "INFOBILDSCHIRME_IMAGE_VERSION=" + version.Version}
	if !slices.Equal(env, want) {
		t.Fatalf("Umgebung: %v", env)
	}
	if err := os.WriteFile(filepath.Join(lauf, "aktiv"), []byte("../x\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	agentStarten(lauf, nil, ausfuehren)
	if aufrufe != 1 {
		t.Fatal("ungültiger Name gestartet")
	}
}

func TestImageVersionGetrennt(t *testing.T) {
	cfg := &config.Config{ImageVersion: "0.10.0"}
	if imageVersion(cfg) != "0.10.0" || laufend(cfg) != version.Version+"@0.10.0" {
		t.Fatal(laufend(cfg))
	}
	if imageVersion(&config.Config{}) != version.Version {
		t.Fatal("ohne Agent-Paket gilt die eigene Version")
	}
}

func TestBeide(t *testing.T) {
	ja := func(s string) func() (bool, string) { return func() (bool, string) { return true, s } }
	nein := func(s string) func() (bool, string) { return func() (bool, string) { return false, s } }
	for _, tc := range []struct {
		image, agent bool
		i, a         func() (bool, string)
		ok           bool
		text         string
	}{
		{true, false, nein("i"), nein("a"), false, "i"},
		{false, true, nein("i"), nein("a"), false, "a"},
		{false, true, nein("i"), ja("a"), true, "a"},
		{true, true, nein("i"), ja("a"), true, "a"},
		{true, true, ja("i"), ja("a"), true, "i"},
		{true, true, nein("i"), nein("a"), false, "i"},
	} {
		if ok, text := beide(tc.image, tc.agent, tc.i, tc.a); ok != tc.ok || !strings.EqualFold(text, tc.text) {
			t.Fatalf("%+v: %v %s", tc, ok, text)
		}
	}
}
