package main

import (
	"bytes"
	"crypto/sha256"
	"crypto/x509"
	"encoding/hex"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/extrempro/infobildschirme/agent/internal/manifest"
	"github.com/extrempro/infobildschirme/agent/internal/testca"
	"github.com/extrempro/infobildschirme/agent/internal/update"
)

func TestUpdatePruefen(t *testing.T) {
	ca := testca.New("Test")
	signer := ca.ManifestSigner(x509.ExtKeyUsageCodeSigning)
	dir := t.TempDir()
	files := map[string][]byte{update.SystemFile: []byte("system"), update.KernelFile: []byte("kernel")}
	hash := func(b []byte) string { s := sha256.Sum256(b); return hex.EncodeToString(s[:]) }
	for name, data := range files {
		if err := os.WriteFile(filepath.Join(dir, name), data, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	in := update.Inhalt{Art: update.Art, Version: "0.11.0",
		System: update.System{
			Datei:          update.Datei{Datei: update.SystemFile, SHA256: hash(files[update.SystemFile]), Groesse: 6},
			EntpacktSHA256: hash([]byte("x")), EntpacktGroesse: 1,
		},
		Kernel: update.Datei{Datei: update.KernelFile, SHA256: hash(files[update.KernelFile]), Groesse: 6},
	}
	text, _ := json.Marshal(in)
	version, sig := signer.Sign(string(text))
	env, _ := json.Marshal(manifest.Envelope{Version: version, Inhalt: string(text), Signatur: sig, Zertifikat: signer.Chain})
	if err := os.WriteFile(filepath.Join(dir, update.EnvelopeFile), env, 0o644); err != nil {
		t.Fatal(err)
	}
	root := filepath.Join(t.TempDir(), "wurzel.pem")
	if err := os.WriteFile(root, []byte(ca.RootPEM()), 0o644); err != nil {
		t.Fatal(err)
	}

	var out, errOut bytes.Buffer
	if code := updateCommand("update-pruefen", []string{"-wurzel", root, dir}, &out, &errOut); code != 0 {
		t.Fatalf("Ende %d: %s", code, errOut.String())
	}
	if !strings.Contains(out.String(), "Update 0.11.0: Signatur und Prüfsummen in Ordnung") {
		t.Fatal(out.String())
	}

	other := filepath.Join(t.TempDir(), "fremd.pem")
	if err := os.WriteFile(other, []byte(testca.New("Fremd").RootPEM()), 0o644); err != nil {
		t.Fatal(err)
	}
	errOut.Reset()
	if code := updateCommand("update-pruefen", []string{"-wurzel", other, dir}, &out, &errOut); code != 1 {
		t.Fatalf("fremde Wurzel: Ende %d", code)
	}
	if !strings.Contains(errOut.String(), "nicht vertrauenswürdig") {
		t.Fatal(errOut.String())
	}
}
