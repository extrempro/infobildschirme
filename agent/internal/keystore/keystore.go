// Package keystore holds the device key of the player. The key never leaves the store;
// callers only get a crypto.Signer. The file store is the software implementation; a
// TPM-backed store implements the same interface (pilot hardware, spec 3.3).
package keystore

import (
	"bytes"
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

const (
	keyFile     = "device.key.pem"
	pendingFile = "device.key.neu.pem"
	idFile      = "device.id"
)

// OpenFile loads the device key from dir or creates it (file mode 0600). The device ID is
// fixed at the first start (hash of the first public key) and kept in device.id, so a
// renewal with a new key keeps the ID – as the endorsement key of a TPM would.
func OpenFile(dir string) (Store, error) {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	path := filepath.Join(dir, keyFile)
	key, err := readKey(path)
	if errors.Is(err, os.ErrNotExist) {
		key, err = ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
		if err == nil {
			err = writeKey(path, key)
		}
	}
	if err != nil {
		return nil, err
	}
	id, err := deviceID(dir, key)
	if err != nil {
		return nil, err
	}
	return &fileStore{key: key, id: id}, nil
}

func readKey(path string) (*ecdsa.PrivateKey, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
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
	return key, nil
}

func writeKey(path string, key *ecdsa.PrivateKey) error {
	der, err := x509.MarshalPKCS8PrivateKey(key)
	if err != nil {
		return err
	}
	return writeNew(path, pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der}))
}

// deviceID reads device.id or, on the first start (also of devices paired before the file
// existed), derives it from the current key and stores it.
func deviceID(dir string, key *ecdsa.PrivateKey) (string, error) {
	path := filepath.Join(dir, idFile)
	raw, err := os.ReadFile(path)
	if err == nil {
		id := string(bytes.TrimSpace(raw))
		if len(id) != 64 {
			return "", fmt.Errorf("%s: ungültig", path)
		}
		if _, err := hex.DecodeString(id); err != nil {
			return "", fmt.Errorf("%s: ungültig", path)
		}
		return id, nil
	}
	if !errors.Is(err, os.ErrNotExist) {
		return "", err
	}
	pub, err := x509.MarshalPKIXPublicKey(&key.PublicKey)
	if err != nil {
		return "", err
	}
	sum := sha256.Sum256(pub)
	id := hex.EncodeToString(sum[:])
	if err := writeNew(path, []byte(id+"\n")); err != nil {
		return "", err
	}
	return id, nil
}

// Pending is a new key for the renewal of the certificate (spec 6.1). It replaces the
// device key only with Commit, after the new certificate works.
type Pending struct {
	dir string
	key *ecdsa.PrivateKey
}

// NewPending creates (or, after an interrupted renewal, loads) the pending key.
func NewPending(dir string) (*Pending, error) {
	path := filepath.Join(dir, pendingFile)
	key, err := readKey(path)
	if errors.Is(err, os.ErrNotExist) {
		key, err = ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
		if err == nil {
			err = writeKey(path, key)
		}
	}
	if err != nil {
		return nil, err
	}
	return &Pending{dir: dir, key: key}, nil
}

// LoadPending returns the pending key if one exists (nil otherwise).
func LoadPending(dir string) (*Pending, error) {
	key, err := readKey(filepath.Join(dir, pendingFile))
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &Pending{dir: dir, key: key}, nil
}

// Signer of the pending key.
func (p *Pending) Signer() crypto.Signer { return p.key }

// Commit makes the pending key the device key (atomic rename).
func (p *Pending) Commit() error {
	return os.Rename(filepath.Join(p.dir, pendingFile), filepath.Join(p.dir, keyFile))
}

// Discard removes the pending key (renewal refused for good).
func (p *Pending) Discard() error {
	err := os.Remove(filepath.Join(p.dir, pendingFile))
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	return err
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
	return CSRFor(s.Signer())
}

// CSRFor creates a certificate request for any key (also the pending one).
func CSRFor(key crypto.Signer) (string, error) {
	der, err := x509.CreateCertificateRequest(rand.Reader, &x509.CertificateRequest{
		Subject:            pkix.Name{CommonName: "player"},
		SignatureAlgorithm: x509.ECDSAWithSHA256,
	}, key)
	if err != nil {
		return "", err
	}
	return string(pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE REQUEST", Bytes: der})), nil
}
