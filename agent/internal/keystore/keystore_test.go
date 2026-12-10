package keystore

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/x509"
	"encoding/pem"
	"os"
	"path/filepath"
	"regexp"
	"testing"
)

func TestOpenFileCreatesAndReloads(t *testing.T) {
	dir := t.TempDir()
	a, err := OpenFile(dir)
	if err != nil {
		t.Fatal(err)
	}
	if !regexp.MustCompile(`^[0-9a-f]{64}$`).MatchString(a.DeviceID()) {
		t.Fatalf("DeviceID = %q", a.DeviceID())
	}
	info, err := os.Stat(filepath.Join(dir, "device.key.pem"))
	if err != nil {
		t.Fatal(err)
	}
	if info.Mode().Perm() != 0o600 {
		t.Fatalf("Modus = %v, erwartet 0600", info.Mode().Perm())
	}
	b, err := OpenFile(dir)
	if err != nil {
		t.Fatal(err)
	}
	if a.DeviceID() != b.DeviceID() {
		t.Fatal("Schlüssel wurde nicht wieder geladen")
	}
}

func TestOpenFileRejectsGarbage(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "device.key.pem"), []byte("kaputt"), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := OpenFile(dir); err == nil {
		t.Fatal("kaputte Schlüsseldatei angenommen")
	}
}

func TestCSR(t *testing.T) {
	s, err := OpenFile(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	text, err := CSR(s)
	if err != nil {
		t.Fatal(err)
	}
	block, _ := pem.Decode([]byte(text))
	if block == nil || block.Type != "CERTIFICATE REQUEST" {
		t.Fatalf("kein CSR: %q", text)
	}
	csr, err := x509.ParseCertificateRequest(block.Bytes)
	if err != nil {
		t.Fatal(err)
	}
	if err := csr.CheckSignature(); err != nil {
		t.Fatal(err)
	}
	pub, ok := csr.PublicKey.(*ecdsa.PublicKey)
	if !ok || pub.Curve != elliptic.P256() {
		t.Fatal("CSR nicht EC P-256")
	}
}

func TestPendingKeepsDeviceID(t *testing.T) {
	dir := t.TempDir()
	a, err := OpenFile(dir)
	if err != nil {
		t.Fatal(err)
	}
	p, err := NewPending(dir)
	if err != nil {
		t.Fatal(err)
	}
	// Interrupted renewal: the same pending key comes back.
	p2, err := NewPending(dir)
	if err != nil {
		t.Fatal(err)
	}
	if !p.key.Equal(p2.key) {
		t.Fatal("wartender Schlüssel nicht wieder geladen")
	}
	if err := p.Commit(); err != nil {
		t.Fatal(err)
	}
	b, err := OpenFile(dir)
	if err != nil {
		t.Fatal(err)
	}
	if b.DeviceID() != a.DeviceID() {
		t.Fatal("Gerätekennung hat sich mit dem neuen Schlüssel geändert")
	}
	if !b.Signer().(*ecdsa.PrivateKey).Equal(p.key) {
		t.Fatal("neuer Schlüssel nicht übernommen")
	}
	if _, err := os.Stat(filepath.Join(dir, "device.key.neu.pem")); !os.IsNotExist(err) {
		t.Fatal("wartender Schlüssel nicht aufgeräumt")
	}
	q, err := NewPending(dir)
	if err != nil {
		t.Fatal(err)
	}
	if err := q.Discard(); err != nil {
		t.Fatal(err)
	}
}
