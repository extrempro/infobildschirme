// Package testca builds a small certificate hierarchy for tests (root, intermediate,
// leaves), shaped like the real CA of the server (apps/server/src/lib/server/ca).
package testca

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/base64"
	"encoding/hex"
	"encoding/pem"
	"math/big"
	"net"
	"time"
)

// CA is a root with one intermediate.
type CA struct {
	Root         *x509.Certificate
	Intermediate *x509.Certificate
	interKey     *ecdsa.PrivateKey
}

func must[T any](v T, err error) T {
	if err != nil {
		panic(err)
	}
	return v
}

func serial() *big.Int {
	return must(rand.Int(rand.Reader, new(big.Int).Lsh(big.NewInt(1), 100)))
}

func sign(tpl, parent *x509.Certificate, pub *ecdsa.PublicKey, key *ecdsa.PrivateKey) *x509.Certificate {
	der := must(x509.CreateCertificate(rand.Reader, tpl, parent, pub, key))
	return must(x509.ParseCertificate(der))
}

// New creates a fresh hierarchy.
func New(name string) *CA {
	now := time.Now()
	rootKey := must(ecdsa.GenerateKey(elliptic.P384(), rand.Reader))
	rootTpl := &x509.Certificate{
		SerialNumber: serial(), Subject: pkix.Name{CommonName: name + " Wurzel"},
		NotBefore: now.Add(-72 * time.Hour), NotAfter: now.Add(90 * 24 * time.Hour),
		IsCA: true, BasicConstraintsValid: true, KeyUsage: x509.KeyUsageCertSign | x509.KeyUsageCRLSign,
	}
	root := sign(rootTpl, rootTpl, &rootKey.PublicKey, rootKey)
	interKey := must(ecdsa.GenerateKey(elliptic.P384(), rand.Reader))
	inter := sign(&x509.Certificate{
		SerialNumber: serial(), Subject: pkix.Name{CommonName: name + " Zwischen"},
		NotBefore: now.Add(-72 * time.Hour), NotAfter: now.Add(60 * 24 * time.Hour),
		IsCA: true, BasicConstraintsValid: true, MaxPathLenZero: true,
		KeyUsage: x509.KeyUsageCertSign | x509.KeyUsageCRLSign,
	}, root, &interKey.PublicKey, rootKey)
	return &CA{Root: root, Intermediate: inter, interKey: interKey}
}

// PEM encodes certificates.
func PEM(certs ...*x509.Certificate) string {
	var out []byte
	for _, c := range certs {
		out = append(out, pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: c.Raw})...)
	}
	return string(out)
}

// RootPEM is the trust anchor as handed out by the pairing.
func (ca *CA) RootPEM() string { return PEM(ca.Root) }

// RootPool contains only the root.
func (ca *CA) RootPool() *x509.CertPool {
	pool := x509.NewCertPool()
	pool.AddCert(ca.Root)
	return pool
}

func (ca *CA) leaf(cn string, usage x509.ExtKeyUsage, pub *ecdsa.PublicKey, hosts []string) *x509.Certificate {
	now := time.Now()
	tpl := &x509.Certificate{
		SerialNumber: serial(), Subject: pkix.Name{CommonName: cn},
		NotBefore: now.Add(-72 * time.Hour), NotAfter: now.Add(30 * 24 * time.Hour),
		KeyUsage: x509.KeyUsageDigitalSignature, ExtKeyUsage: []x509.ExtKeyUsage{usage},
		BasicConstraintsValid: true,
	}
	for _, h := range hosts {
		if ip := net.ParseIP(h); ip != nil {
			tpl.IPAddresses = append(tpl.IPAddresses, ip)
		} else {
			tpl.DNSNames = append(tpl.DNSNames, h)
		}
	}
	return sign(tpl, ca.Intermediate, pub, ca.interKey)
}

// Server returns a TLS certificate for the gateway side.
func (ca *CA) Server(hosts ...string) tls.Certificate {
	key := must(ecdsa.GenerateKey(elliptic.P256(), rand.Reader))
	cert := ca.leaf(hosts[0], x509.ExtKeyUsageServerAuth, &key.PublicKey, hosts)
	return tls.Certificate{Certificate: [][]byte{cert.Raw, ca.Intermediate.Raw}, PrivateKey: key}
}

// Device signs a device certificate (clientAuth) for a public key and returns the
// chain as PEM, as the pairing hands it out.
func (ca *CA) Device(pub *ecdsa.PublicKey) string {
	return PEM(ca.leaf("player", x509.ExtKeyUsageClientAuth, pub, nil), ca.Intermediate)
}

// Signer signs manifests.
type Signer struct {
	key   *ecdsa.PrivateKey
	Chain string
}

// ManifestSigner returns a signer with the usage codeSigning (or another usage, to
// test the rejection).
func (ca *CA) ManifestSigner(usage x509.ExtKeyUsage) *Signer {
	key := must(ecdsa.GenerateKey(elliptic.P256(), rand.Reader))
	return &Signer{key: key, Chain: PEM(ca.leaf("Manifest-Signatur", usage, &key.PublicKey, nil), ca.Intermediate)}
}

// Sign returns version and signature for a manifest text.
func (s *Signer) Sign(inhalt string) (version, signatur string) {
	sum := sha256.Sum256([]byte(inhalt))
	sig := must(ecdsa.SignASN1(rand.Reader, s.key, sum[:]))
	return hex.EncodeToString(sum[:])[:32], base64.StdEncoding.EncodeToString(sig)
}
