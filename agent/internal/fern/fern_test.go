package fern

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"image"
	"image/jpeg"
	"image/png"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

type empfangen struct {
	pfad, befehl, typ string
	body              []byte
}

func server(t *testing.T, status int) (*httptest.Server, *empfangen) {
	t.Helper()
	e := &empfangen{}
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		e.pfad, e.befehl, e.typ = r.URL.Path, r.Header.Get("X-Befehl"), r.Header.Get("Content-Type")
		e.body, _ = io.ReadAll(r.Body)
		w.WriteHeader(status)
	}))
	t.Cleanup(s.Close)
	return s, e
}

func TestScreenshot(t *testing.T) {
	s, e := server(t, http.StatusNoContent)
	datei := filepath.Join(t.TempDir(), "screenshot.jpg")
	jpeg := []byte{0xFF, 0xD8, 0xFF, 0xE0, 1, 2, 3}
	var aufrufe []string
	d := &Diagnose{
		HTTP: s.Client(), BaseURL: s.URL, File: datei, ReadFile: os.ReadFile, Stat: os.Stat,
		Run: func(_ context.Context, name string, args ...string) ([]byte, error) {
			aufrufe = append(aufrufe, name+" "+strings.Join(args, " "))
			return nil, os.WriteFile(datei, jpeg, 0o644)
		},
	}
	if err := d.Screenshot(context.Background(), "b-1"); err != nil {
		t.Fatal(err)
	}
	if aufrufe[0] != "systemctl start infobildschirme-screenshot.service" {
		t.Fatalf("Aufruf: %v", aufrufe)
	}
	if e.pfad != "/v1/screenshot" || e.befehl != "b-1" || e.typ != "image/jpeg" || string(e.body) != string(jpeg) {
		t.Fatalf("%+v", e)
	}
}

// grim in Debian 13 writes no JPEG (0.133.1): the service writes PNG, the agent uploads JPEG.
func TestScreenshotAusPNG(t *testing.T) {
	s, e := server(t, http.StatusNoContent)
	datei := filepath.Join(t.TempDir(), "screenshot.png")
	img := image.NewRGBA(image.Rect(0, 0, 64, 36))
	for i := range img.Pix {
		img.Pix[i] = byte(i % 251)
	}
	var roh bytes.Buffer
	if err := png.Encode(&roh, img); err != nil {
		t.Fatal(err)
	}
	d := &Diagnose{
		HTTP: s.Client(), BaseURL: s.URL, File: datei, ReadFile: os.ReadFile, Stat: os.Stat,
		Run: func(context.Context, string, ...string) ([]byte, error) {
			return nil, os.WriteFile(datei, roh.Bytes(), 0o644)
		},
	}
	if err := d.Screenshot(context.Background(), "b-2"); err != nil {
		t.Fatal(err)
	}
	if e.typ != "image/jpeg" || len(e.body) < 3 || e.body[0] != 0xFF || e.body[1] != 0xD8 {
		t.Fatalf("kein JPEG hochgeladen: %q %x", e.typ, e.body[:min(4, len(e.body))])
	}
	bild, err := jpeg.Decode(bytes.NewReader(e.body))
	if err != nil || bild.Bounds().Dx() != 64 || bild.Bounds().Dy() != 36 {
		t.Fatalf("JPEG: %v %v", err, bild)
	}
	if ScreenshotFile != "/run/infobildschirme-bild/screenshot.png" {
		t.Fatal(ScreenshotFile)
	}
}

func TestScreenshotFehler(t *testing.T) {
	s, _ := server(t, http.StatusNoContent)
	datei := filepath.Join(t.TempDir(), "screenshot.jpg")
	basis := func() *Diagnose {
		return &Diagnose{HTTP: s.Client(), BaseURL: s.URL, File: datei, ReadFile: os.ReadFile, Stat: os.Stat,
			Run: func(context.Context, string, ...string) ([]byte, error) { return nil, nil }}
	}
	// Service fails
	d := basis()
	d.Run = func(context.Context, string, ...string) ([]byte, error) { return nil, errors.New("x") }
	if err := d.Screenshot(context.Background(), "b"); err == nil || !strings.Contains(err.Error(), "Dienst") {
		t.Fatal(err)
	}
	// Old picture from before the request
	if err := os.WriteFile(datei, []byte{0xFF, 0xD8, 0xFF}, 0o644); err != nil {
		t.Fatal(err)
	}
	d = basis()
	d.Now = func() time.Time { return time.Now().Add(time.Hour) }
	if err := d.Screenshot(context.Background(), "b"); err == nil || !strings.Contains(err.Error(), "kein neues Bild") {
		t.Fatal(err)
	}
	// Neither PNG nor JPEG
	if err := os.WriteFile(datei, []byte("GIF89a-oder-sonstwas"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := basis().Screenshot(context.Background(), "b"); err == nil || !strings.Contains(err.Error(), "weder PNG noch JPEG") {
		t.Fatal(err)
	}
	// A broken PNG
	if err := os.WriteFile(datei, []byte("\x89PNG\r\n\x1a\nkaputt"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := basis().Screenshot(context.Background(), "b"); err == nil || !strings.Contains(err.Error(), "PNG") {
		t.Fatal(err)
	}
	// Gateway refuses
	if err := os.WriteFile(datei, []byte{0xFF, 0xD8, 0xFF}, 0o644); err != nil {
		t.Fatal(err)
	}
	s2, _ := server(t, http.StatusConflict)
	d = basis()
	d.BaseURL, d.HTTP = s2.URL, s2.Client()
	if err := d.Screenshot(context.Background(), "b"); err == nil || !strings.Contains(err.Error(), "409") {
		t.Fatal(err)
	}
}

func TestLogs(t *testing.T) {
	s, e := server(t, http.StatusNoContent)
	eigen := `{"__REALTIME_TIMESTAMP":"1800000000000000","PRIORITY":"6","_SYSTEMD_UNIT":"infobildschirme-agent.service","MESSAGE":"Mit dem Gateway verbunden"}
{"__REALTIME_TIMESTAMP":"1800000002000000","PRIORITY":"3","SYSLOG_IDENTIFIER":"iwd","MESSAGE":[1,2,3]}
kaputt
{"__REALTIME_TIMESTAMP":"x","MESSAGE":"ohne Zeit"}
`
	kernel := `{"__REALTIME_TIMESTAMP":"1800000001000000","PRIORITY":"4","MESSAGE":"firmware: failed to load\u0007 mt7610u.bin"}`
	var args [][]string
	d := &Diagnose{HTTP: s.Client(), BaseURL: s.URL, VPNUnits: []string{"vpn-client.service", "böse;rm"},
		Run: func(_ context.Context, name string, a ...string) ([]byte, error) {
			args = append(args, a)
			if slices.Contains(a, "-k") {
				return []byte(kernel), nil
			}
			return []byte(eigen), nil
		}}
	if err := d.Logs(context.Background(), "b-2"); err != nil {
		t.Fatal(err)
	}
	erste := strings.Join(args[0], " ")
	if !strings.Contains(erste, "-u infobildschirme-agent.service") || !strings.Contains(erste, "-u vpn-client.service") ||
		strings.Contains(erste, "böse") || !strings.Contains(erste, "--since -1h") {
		t.Fatalf("Argumente: %s", erste)
	}
	if e.pfad != "/v1/logs" || e.befehl != "b-2" || e.typ != "application/json" {
		t.Fatalf("%+v", e)
	}
	var body struct{ Zeilen []Zeile }
	if err := json.Unmarshal(e.body, &body); err != nil {
		t.Fatal(err)
	}
	if len(body.Zeilen) != 3 {
		t.Fatalf("%+v", body.Zeilen)
	}
	z := body.Zeilen
	if z[0].Q != "infobildschirme-agent.service" || z[0].P != 6 ||
		z[1].Q != "kernel" || z[1].M != "firmware: failed to load mt7610u.bin" ||
		z[2].Q != "iwd" || z[2].M != "[keine Textmeldung]" || z[2].P != 3 {
		t.Fatalf("%+v", z)
	}
	if !strings.HasPrefix(z[0].T, "2027-01-15T") {
		t.Fatalf("Zeit: %s", z[0].T)
	}
}

func TestLogsGekuerzt(t *testing.T) {
	lang := strings.Repeat("ä", MaxText+10)
	z := Parse([]byte(`{"__REALTIME_TIMESTAMP":"1","PRIORITY":"9","MESSAGE":"`+lang+`"}`), "")
	if len(z) != 1 || len([]rune(z[0].M)) != MaxText || !strings.HasSuffix(z[0].M, "…") || z[0].P != 6 {
		t.Fatalf("%+v", z)
	}
}

func TestLogsOhneJournal(t *testing.T) {
	d := &Diagnose{Run: func(context.Context, string, ...string) ([]byte, error) { return nil, errors.New("x") }}
	if err := d.Logs(context.Background(), "b"); err == nil || !strings.Contains(err.Error(), "journalctl") {
		t.Fatal(err)
	}
}

func TestRunNurFesteProgramme(t *testing.T) {
	if _, err := Run(context.Background(), "sh", "-c", "true"); err == nil {
		t.Fatal("fremdes Programm ausgeführt")
	}
}

func TestLogsMitKiosk(t *testing.T) {
	s, e := server(t, http.StatusNoContent)
	kiosk := `{"__REALTIME_TIMESTAMP":"1800000003000000","PRIORITY":"3","_SYSTEMD_UNIT":"session-2.scope","SYSLOG_IDENTIFIER":"cage","MESSAGE":"Failed to open device"}`
	var args [][]string
	run := func(_ context.Context, _ string, a ...string) ([]byte, error) {
		args = append(args, a)
		if slices.Contains(a, "_UID=985") {
			return []byte(kiosk), nil
		}
		return nil, nil
	}
	d := &Diagnose{HTTP: s.Client(), BaseURL: s.URL, KioskUID: "985", Run: run}
	if err := d.Logs(context.Background(), "b-3"); err != nil {
		t.Fatal(err)
	}
	if len(args) != 3 || !slices.Contains(args[2], "_UID=985") || !slices.Contains(args[2], "-1h") {
		t.Fatalf("Aufrufe: %v", args)
	}
	var body struct{ Zeilen []Zeile }
	if err := json.Unmarshal(e.body, &body); err != nil {
		t.Fatal(err)
	}
	if len(body.Zeilen) != 1 || body.Zeilen[0].Q != "cage" || body.Zeilen[0].P != 3 {
		t.Fatalf("%+v", body.Zeilen)
	}
	// a strange account id is not passed on
	args = nil
	d.KioskUID = "985 --all"
	if err := d.Logs(context.Background(), "b-4"); err != nil {
		t.Fatal(err)
	}
	if len(args) != 2 {
		t.Fatalf("Aufrufe mit ungültiger Kennung: %v", args)
	}
}
