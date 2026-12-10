// Package erneuerung renews the device certificate before it expires (spec 6.1): from 30
// days before expiry the agent creates a new key, has the server sign it – proving with
// its current key that it holds the certificate – and switches only after the gateway
// accepts the new certificate. The old one stays valid until it expires.
package erneuerung

import (
	"bytes"
	"context"
	"crypto"
	"crypto/rand"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/extrempro/infobildschirme/agent/internal/keystore"
	"github.com/extrempro/infobildschirme/agent/internal/store"
)

// Ab is how long before expiry the renewal starts.
const Ab = 30 * 24 * time.Hour

// ErrRefused: the server refuses for good (expired, locked, replaced) – pair again.
var ErrRefused = errors.New("Erneuerung abgelehnt")

// Leaf returns the device certificate (first in the chain).
func Leaf(chainPEM string) (*x509.Certificate, error) {
	block, _ := pem.Decode([]byte(chainPEM))
	if block == nil || block.Type != "CERTIFICATE" {
		return nil, errors.New("Gerätezertifikat ist nicht lesbar")
	}
	return x509.ParseCertificate(block.Bytes)
}

// Due tells whether the certificate is to be renewed now (and when it expires).
func Due(chainPEM string, now time.Time) (bool, time.Time, error) {
	leaf, err := Leaf(chainPEM)
	if err != nil {
		return false, time.Time{}, err
	}
	return now.After(leaf.NotAfter.Add(-Ab)), leaf.NotAfter, nil
}

// Text is what the current key signs: purpose, time and the new request (as on the server).
func Text(zeit, csr string) string {
	return "infobildschirme-erneuerung\n" + zeit + "\n" + csr
}

// Renewer carries out one renewal.
type Renewer struct {
	// ServerURL of the admin server (as for the pairing).
	ServerURL string
	HTTP      *http.Client
	// KeyDir holds the device key and the pending key.
	KeyDir string
	Keys   keystore.Store
	Roots  *x509.CertPool
	// Test tries the gateway with the new certificate and key.
	Test func(ctx context.Context, chainPEM string, key crypto.Signer) error
	Now  func() time.Time
}

// Renew returns the new pairing and the pending key; the caller saves the pairing, then
// commits the key (Reconcile repairs an interruption between the two).
func (r *Renewer) Renew(ctx context.Context, p *store.Pairing) (*store.Pairing, *keystore.Pending, error) {
	now := time.Now
	if r.Now != nil {
		now = r.Now
	}
	pending, err := keystore.NewPending(r.KeyDir)
	if err != nil {
		return nil, nil, err
	}
	csr, err := keystore.CSRFor(pending.Signer())
	if err != nil {
		return nil, nil, err
	}
	leaf, err := Leaf(p.Zertifikat)
	if err != nil {
		return nil, nil, err
	}
	zeit := now().UTC().Format(time.RFC3339)
	sum := sha256.Sum256([]byte(Text(zeit, csr)))
	sig, err := r.Keys.Signer().Sign(rand.Reader, sum[:], crypto.SHA256)
	if err != nil {
		return nil, nil, err
	}
	body, _ := json.Marshal(map[string]string{
		"zertifikat":     string(pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: leaf.Raw})),
		"csr":            csr,
		"geraetekennung": r.Keys.DeviceID(),
		"zeit":           zeit,
		"signatur":       base64.StdEncoding.EncodeToString(sig),
	})
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost,
		strings.TrimRight(r.ServerURL, "/")+"/api/player/v1/zertifikat", bytes.NewReader(body))
	if err != nil {
		return nil, nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	res, err := r.HTTP.Do(req)
	if err != nil {
		return nil, nil, err
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(res.Body, 64*1024))
	var out struct {
		Zertifikat string `json:"zertifikat"`
		Fehler     string `json:"fehler"`
	}
	_ = json.Unmarshal(raw, &out)
	switch {
	case res.StatusCode == http.StatusForbidden:
		_ = pending.Discard()
		return nil, nil, fmt.Errorf("%w: %s", ErrRefused, out.Fehler)
	case res.StatusCode != http.StatusOK:
		return nil, nil, fmt.Errorf("Server antwortet mit %d: %s", res.StatusCode, out.Fehler)
	}
	neu, err := Leaf(out.Zertifikat)
	if err != nil {
		return nil, nil, err
	}
	if !samePublicKey(neu, pending.Signer().Public()) {
		return nil, nil, errors.New("neues Zertifikat passt nicht zum neuen Schlüssel")
	}
	if err := verify(out.Zertifikat, r.Roots, now()); err != nil {
		return nil, nil, err
	}
	if r.Test != nil {
		if err := r.Test(ctx, out.Zertifikat, pending.Signer()); err != nil {
			return nil, nil, fmt.Errorf("Gateway nimmt das neue Zertifikat nicht an: %w", err)
		}
	}
	np := *p
	np.Zertifikat = out.Zertifikat
	return &np, pending, nil
}

func samePublicKey(c *x509.Certificate, pub crypto.PublicKey) bool {
	k, ok := pub.(interface{ Equal(crypto.PublicKey) bool })
	return ok && k.Equal(c.PublicKey)
}

func verify(chainPEM string, roots *x509.CertPool, now time.Time) error {
	inter := x509.NewCertPool()
	var leaf *x509.Certificate
	rest := []byte(chainPEM)
	for {
		var b *pem.Block
		b, rest = pem.Decode(rest)
		if b == nil {
			break
		}
		c, err := x509.ParseCertificate(b.Bytes)
		if err != nil {
			return err
		}
		if leaf == nil {
			leaf = c
		} else {
			inter.AddCert(c)
		}
	}
	if leaf == nil {
		return errors.New("Gerätezertifikat fehlt")
	}
	_, err := leaf.Verify(x509.VerifyOptions{
		Roots: roots, Intermediates: inter, CurrentTime: now,
		KeyUsages: []x509.ExtKeyUsage{x509.ExtKeyUsageClientAuth},
	})
	return err
}

// Reconcile finishes a renewal interrupted between saving the pairing and committing the
// key: when the stored certificate belongs to the pending key, that key becomes the device
// key. Returns true when it committed (reopen the key store then).
func Reconcile(keyDir string, p *store.Pairing) (bool, error) {
	if p == nil {
		return false, nil
	}
	pending, err := keystore.LoadPending(keyDir)
	if err != nil || pending == nil {
		return false, err
	}
	leaf, err := Leaf(p.Zertifikat)
	if err != nil {
		return false, err
	}
	if !samePublicKey(leaf, pending.Signer().Public()) {
		return false, nil
	}
	return true, pending.Commit()
}
