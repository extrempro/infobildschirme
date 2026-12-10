package erneuerung

import (
	"context"
	"crypto"
	"crypto/ecdsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/extrempro/infobildschirme/agent/internal/keystore"
	"github.com/extrempro/infobildschirme/agent/internal/store"
	"github.com/extrempro/infobildschirme/agent/internal/testca"
)

// fakeServer checks the request like the admin server and signs the new key.
func fakeServer(t *testing.T, ca *testca.CA, status int) (*httptest.Server, *int) {
	t.Helper()
	calls := 0
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if r.URL.Path != "/api/player/v1/zertifikat" {
			http.NotFound(w, r)
			return
		}
		var in map[string]string
		if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
			t.Fatal(err)
		}
		if status != http.StatusOK {
			w.WriteHeader(status)
			_, _ = w.Write([]byte(`{"fehler":"abgelehnt"}`))
			return
		}
		leaf, err := Leaf(in["zertifikat"])
		if err != nil {
			t.Fatal(err)
		}
		sig, _ := base64.StdEncoding.DecodeString(in["signatur"])
		sum := sha256.Sum256([]byte(Text(in["zeit"], in["csr"])))
		if !ecdsa.VerifyASN1(leaf.PublicKey.(*ecdsa.PublicKey), sum[:], sig) {
			t.Fatal("Signatur mit dem alten Schlüssel stimmt nicht")
		}
		b, _ := pem.Decode([]byte(in["csr"]))
		csr, err := x509.ParseCertificateRequest(b.Bytes)
		if err != nil || csr.CheckSignature() != nil {
			t.Fatal("CSR ungültig")
		}
		if csr.PublicKey.(*ecdsa.PublicKey).Equal(leaf.PublicKey) {
			t.Fatal("kein neuer Schlüssel")
		}
		_ = json.NewEncoder(w).Encode(map[string]string{"zertifikat": ca.Device(csr.PublicKey.(*ecdsa.PublicKey))})
	})), &calls
}

func setup(t *testing.T) (string, keystore.Store, *store.Pairing, *testca.CA) {
	t.Helper()
	dir := t.TempDir()
	keys, err := keystore.OpenFile(dir)
	if err != nil {
		t.Fatal(err)
	}
	ca := testca.New("Test")
	pub := keys.Signer().Public().(*ecdsa.PublicKey)
	return dir, keys, &store.Pairing{Zertifikat: ca.Device(pub), Wurzel: ca.RootPEM(), Gateway: "wss://gw.example.com/v1/verbinden"}, ca
}

func TestRenew(t *testing.T) {
	dir, keys, p, ca := setup(t)
	srv, _ := fakeServer(t, ca, http.StatusOK)
	defer srv.Close()
	getestet := false
	r := &Renewer{ServerURL: srv.URL, HTTP: srv.Client(), KeyDir: dir, Keys: keys, Roots: ca.RootPool(),
		Test: func(_ context.Context, chain string, key crypto.Signer) error {
			getestet = true
			return nil
		}}
	due, _, err := Due(p.Zertifikat, time.Now().Add(time.Hour))
	if err != nil || !due {
		t.Fatalf("fällig = %v, %v", due, err)
	}
	if due, _, _ := Due(p.Zertifikat, time.Now().Add(-10*24*time.Hour)); due {
		t.Fatal("zu früh fällig")
	}
	np, pending, err := r.Renew(context.Background(), p)
	if err != nil {
		t.Fatal(err)
	}
	if !getestet || np.Zertifikat == p.Zertifikat || np.Gateway != p.Gateway {
		t.Fatal("neue Kopplung unvollständig")
	}
	// Interruption after saving the pairing: Reconcile commits the key.
	ok, err := Reconcile(dir, np)
	if err != nil || !ok {
		t.Fatalf("Reconcile = %v, %v", ok, err)
	}
	neu, err := keystore.OpenFile(dir)
	if err != nil {
		t.Fatal(err)
	}
	if neu.DeviceID() != keys.DeviceID() {
		t.Fatal("Gerätekennung geändert")
	}
	if !neu.Signer().Public().(*ecdsa.PublicKey).Equal(pending.Signer().Public()) {
		t.Fatal("neuer Schlüssel nicht aktiv")
	}
	// Nothing pending any more.
	if ok, _ := Reconcile(dir, np); ok {
		t.Fatal("zweimal übernommen")
	}
}

func TestRenewRefusedAndGatewayFails(t *testing.T) {
	dir, keys, p, ca := setup(t)
	srv, _ := fakeServer(t, ca, http.StatusForbidden)
	r := &Renewer{ServerURL: srv.URL, HTTP: srv.Client(), KeyDir: dir, Keys: keys, Roots: ca.RootPool()}
	if _, _, err := r.Renew(context.Background(), p); !errors.Is(err, ErrRefused) {
		t.Fatalf("err = %v", err)
	}
	srv.Close()

	srv2, _ := fakeServer(t, ca, http.StatusOK)
	defer srv2.Close()
	r = &Renewer{ServerURL: srv2.URL, HTTP: srv2.Client(), KeyDir: dir, Keys: keys, Roots: ca.RootPool(),
		Test: func(context.Context, string, crypto.Signer) error { return errors.New("TLS") }}
	if _, _, err := r.Renew(context.Background(), p); err == nil {
		t.Fatal("ohne funktionierendes Gateway umgeschaltet")
	}
	// The device key stays as it was.
	still, _ := keystore.OpenFile(dir)
	if !still.Signer().Public().(*ecdsa.PublicKey).Equal(keys.Signer().Public()) {
		t.Fatal("Schlüssel ohne Erfolg getauscht")
	}
	// An unrelated CA: the answer is rejected.
	fremd := testca.New("Fremd")
	srv3, _ := fakeServer(t, fremd, http.StatusOK)
	defer srv3.Close()
	r = &Renewer{ServerURL: srv3.URL, HTTP: srv3.Client(), KeyDir: dir, Keys: keys, Roots: ca.RootPool()}
	if _, _, err := r.Renew(context.Background(), p); err == nil {
		t.Fatal("Zertifikat einer fremden CA angenommen")
	}
}
