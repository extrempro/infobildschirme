#!/bin/sh
# Läuft im Container: baut den eingecheckten Stand aus /src (nur lesend eingebunden) plus
# die lokalen Einstellungen aus os-image/lokal/ und legt das Image in /ausgabe ab.
set -eu
version="dev"
for arg in "$@"; do
  case "$arg" in
    -*) ;;
    *) version="$arg" ;;
  esac
done

rm -rf /work
git clone --quiet /src /work
if [ -d /src/os-image/lokal ]; then
  cp -a /src/os-image/lokal /work/os-image/lokal
fi

cd /work
# Werkzeuge baut mkosi in einem eigenen Baum; so hängt der Bau nicht von diesem Container ab.
# Der Baum kommt aus Debian stable (trixie), nicht aus testing (Vorgabe von mkosi): In testing
# fallen immer wieder Pakete weg, die mkosi für den Baum verlangt (12/2026: dnf).
MKOSI_ARGS="--tools-tree=default --tools-tree-release=trixie --cache-directory=/cache/mkosi" \
  sh os-image/build.sh "$@"

for art in player installer; do
  datei="infobildschirme-${art}_${version}.raw"
  [ -f "os-image/$datei" ] || continue
  cp "os-image/$datei" /ausgabe/
  if [ -n "${HOST_UID:-}" ]; then
    chown "${HOST_UID}:${HOST_GID:-$HOST_UID}" "/ausgabe/$datei"
  fi
  echo "Fertig: os-image/ausgabe/$datei"
done
paket="infobildschirme-update_${version}"
if [ -d "os-image/$paket" ]; then
  rm -rf "/ausgabe/$paket"
  cp -r "os-image/$paket" /ausgabe/
  if [ -n "${HOST_UID:-}" ]; then
    chown -R "${HOST_UID}:${HOST_GID:-$HOST_UID}" "/ausgabe/$paket"
  fi
  cp "os-image/$paket.tar" /ausgabe/
  if [ -n "${HOST_UID:-}" ]; then
    chown "${HOST_UID}:${HOST_GID:-$HOST_UID}" "/ausgabe/$paket.tar"
  fi
  echo "Fertig: os-image/ausgabe/$paket.tar – in der Verwaltung unter Updates hochladen"
fi
