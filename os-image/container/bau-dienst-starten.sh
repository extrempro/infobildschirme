#!/bin/sh
# Startet den Bau-Dienst (ab 0.84.0): liest das Token aus dem Docker-Secret in die Umgebung.
set -eu
if [ -n "${BAU_TOKEN_FILE:-}" ]; then
  BAU_TOKEN="$(cat "$BAU_TOKEN_FILE")"
  export BAU_TOKEN
fi
exec node /usr/local/lib/infobildschirme/bau-dienst.mjs
