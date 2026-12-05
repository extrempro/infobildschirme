// Package keystore holds the device key of the player. The key never leaves the store;
// callers only get a crypto.Signer. The file store is the software implementation; a
// TPM-backed store implements the same interface (pilot hardware, spec 3.3).
package keystore

import (
	"crypto"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/hex"
	"encoding/pem"
	"errors"
	"fmt"
	"os"
	"path/filepath"
)

// Store gives access to the device key.
type Store interface {
	// Signer signs with the device key (EC P-256).
	Signer() crypto.Signer
	// DeviceID is a stable identifier of the device, 64 hex characters. With a TPM it
	// is the SHA-256 of the endorsement key, here of the public device key.
	DeviceID() string
}

type fileStore struct {
	key *ecdsa.PrivateKey
	id  string
}

func (s *fileStore) Signer() crypto.Signer { return s.key }
func (s *fileStore) DeviceID() string      { return s.id }

// OpenFile loads the device key from dir or creates it (file mode 0600).
func OpenFile(dir string) (Store, error) {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	path := filepath.Join(dir, "device.key.pem")
	raw, err := os.ReadFile(path)
	switch {
	case err == nil:
		block, _ := pem.Decode(raw)
		if block == nil {
			return nil, fmt.Errorf("%s: kein PEM", path)
		}
		parsed, err := x509.ParsePKCS8PrivateKey(block.Bytes)
		if err != nil {
			return nil, fmt.Errorf("%s: %w", path, err)
		}
		key, ok := parsed.(*ecdsa.PrivateKey)
		if !ok || key.Curve != elliptic.P256() {
			return nil, fmt.Errorf("%s: Schlüssel ist nicht EC P-256", path)
		}
		return newFileStore(key)
	case errors.Is(err, os.ErrNotExist):
		key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
		if err != nil {
			return nil, err
		}
		der, err := x509.MarshalPKCS8PrivateKey(key)
		if err != nil {
			return nil, err
		}
		data := pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der})
		if err := writeNew(path, data); err != nil {
			return nil, err
		}
		return newFileStore(key)
	default:
		return nil, err
	}
}

func newFileStore(key *ecdsa.PrivateKey) (Store, error) {
	pub, err := x509.MarshalPKIXPublicKey(&key.PublicKey)
	if err != nil {
		return nil, err
	}
	sum := sha256.Sum256(pub)
	return &fileStore{key: key, id: hex.EncodeToString(sum[:])}, nil
}

// writeNew creates the file exclusively, so an existing key is never overwritten.
func writeNew(path string, data []byte) error {
	f, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		return err
	}
	if _, err := f.Write(data); err != nil {
		f.Close()
		return err
	}
	if err := f.Sync(); err != nil {
		f.Close()
		return err
	}
	return f.Close()
}

// CSR creates a certificate request for the device key. The server sets the subject
// itself; the name here is only a placeholder.
func CSR(s Store) (string, error) {
	der, err := x509.CreateCertificateRequest(rand.Reader, &x509.CertificateRequest{
		Subject:            pkix.Name{CommonName: "player"},
		SignatureAlgorithm: x509.ECDSAWithSHA256,
	}, s.Signer())
	if err != nil {
		return "", err
	}
	return string(pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE REQUEST", Bytes: der})), nil
}
