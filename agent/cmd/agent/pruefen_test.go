package main

import (
	"bytes"
	"encoding/json"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/extrempro/infobildschirme/agent/internal/diagnose"
)

func TestPruefenCommand(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		json.NewEncoder(w).Encode(diagnose.Info{Chain: diagnose.Chain{Steps: []diagnose.Step{
			{Name: "Netzwerk", State: diagnose.StepOK, Text: "Kabel verbunden"},
		}}})
	}))
	defer srv.Close()
	var out, errOut bytes.Buffer
	if code := pruefenCommand(strings.TrimPrefix(srv.URL, "http://"), &out, &errOut); code != 0 {
		t.Fatalf("Code %d: %s", code, errOut.String())
	}
	if !strings.Contains(out.String(), "OK       Netzwerk") {
		t.Errorf("Ausgabe: %s", out.String())
	}

	// nothing listens: a clear hint, exit code 1
	l, _ := net.Listen("tcp", "127.0.0.1:0")
	frei := l.Addr().String()
	l.Close()
	out.Reset()
	errOut.Reset()
	if code := pruefenCommand(frei, &out, &errOut); code != 1 || !strings.Contains(errOut.String(), "Agent antwortet nicht") {
		t.Errorf("ohne Agent: Code %d, %q", code, errOut.String())
	}
}
