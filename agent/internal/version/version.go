// Package version holds the build version of the agent, set at build time via
// -ldflags "-X github.com/extrempro/infobildschirme/agent/internal/version.Version=..."
package version

// Version is the agent version; "dev" for local builds.
var Version = "dev"

// String returns the version in the form used by the hello message.
func String() string {
	return "infobildschirme-agent/" + Version
}
