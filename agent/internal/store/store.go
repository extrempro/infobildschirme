// Package store keeps the agent's state on disk: the result of the pairing and the
// active manifest. All writes are atomic (temporary file, fsync, rename).
package store

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
)

// Pairing is what the server hands out once after the IT confirmed the device.
type Pairing struct {
	// Zertifikat is the device certificate followed by the intermediate CA, PEM.
	Zertifikat string `json:"zertifikat"`
	// Wurzel is the root certificate, the only trust anchor for gateway and manifests.
	Wurzel string `json:"wurzel"`
	// Gateway is the WebSocket address, e.g. wss://gateway.signage.example.com:8443/v1/verbinden.
	Gateway string `json:"gateway"`
}

// Dir is the data directory of the agent.
type Dir string

func (d Dir) path(name ...string) string {
	return filepath.Join(append([]string{string(d)}, name...)...)
}

// Files is the folder with downloaded media, named by SHA-256.
func (d Dir) Files() string { return d.path("dateien") }

// Keys is the folder of the software key store.
func (d Dir) Keys() string { return d.path("schluessel") }

// ManifestPath is the active manifest (signed envelope as received).
func (d Dir) ManifestPath() string { return d.path("manifest.json") }

// UnusedPath records since when files are no longer referenced.
func (d Dir) UnusedPath() string { return d.path("unbenutzt.json") }

func (d Dir) pairingPath() string { return d.path("kopplung.json") }

// LoadPairing returns nil when the device is not paired yet.
func (d Dir) LoadPairing() (*Pairing, error) {
	var p Pairing
	ok, err := ReadJSON(d.pairingPath(), &p)
	if err != nil || !ok {
		return nil, err
	}
	if p.Zertifikat == "" || p.Wurzel == "" || p.Gateway == "" {
		return nil, errors.New("kopplung.json ist unvollständig")
	}
	return &p, nil
}

// SavePairing stores the pairing result (mode 0600).
func (d Dir) SavePairing(p *Pairing) error {
	return WriteJSON(d.pairingPath(), p)
}

// ReadJSON reads a JSON file; ok is false when it does not exist.
func ReadJSON(path string, v any) (ok bool, err error) {
	raw, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return true, json.Unmarshal(raw, v)
}

// WriteJSON writes v atomically with mode 0600.
func WriteJSON(path string, v any) error {
	raw, err := json.Marshal(v)
	if err != nil {
		return err
	}
	return WriteAtomic(path, raw)
}

// WriteAtomic replaces the file in one step, so a power cut never leaves half a file.
func WriteAtomic(path string, data []byte) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Dir(path), ".tmp-*")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	if err := tmp.Chmod(0o600); err != nil {
		tmp.Close()
		return err
	}
	if _, err := tmp.Write(data); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Sync(); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), path)
}
