// Command agent is the service on the player (spec 3.3). Phase 1 only provides the
// skeleton; pairing, sync, local server and display control follow in phase 5.
package main

import (
	"flag"
	"fmt"
	"os"

	"github.com/extrempro/infobildschirme/agent/internal/version"
)

func main() {
	showVersion := flag.Bool("version", false, "Version ausgeben und beenden")
	flag.Parse()
	if *showVersion {
		fmt.Println(version.String())
		return
	}
	fmt.Fprintln(os.Stderr, "Agent: noch keine Funktionen (folgt in Phase 5)")
	os.Exit(2)
}
