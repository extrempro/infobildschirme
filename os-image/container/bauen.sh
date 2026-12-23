#!/bin/sh
# Läuft im Container: baut den eingecheckten Stand aus /src (nur lesend eingebunden) plus
# die lokalen Einstellungen aus os-image/lokal/ und legt das Image in /ausgabe ab.
set -eu
version="dev"
frisch=0
agent=0
image=0
weiter=""
for arg in "$@"; do
  case "$arg" in
    --frisch) frisch=1; continue ;;
    --agent) agent=1 ;;
    --installer | --update) image=1 ;;
    -*) ;;
    *) version="$arg" ;;
  esac
  weiter="$weiter $arg"
done
# shellcheck disable=SC2086 # Argumente ohne Leerzeichen (Version, Optionen), siehe build.sh
set -- $weiter

# Zwischenspeicher (Volume /cache): Pakete und – ab der zweiten Runde – der Stand von Player
# und Stick direkt nach der Paketinstallation (mkosi Incremental). Eigene Dateien, Agent,
# Oberfläche und Skripte kommen bei jedem Bau neu dazu. Pakete aus dem Zwischenspeicher
# veralten aber, vor allem der Kernel (kommt nur mit Images): Nach höchstens sieben Tagen
# oder mit --frisch wird er neu aufgebaut.
stand=/cache/mkosi/.angelegt
if [ "$agent" = 1 ] && [ "$image" = 0 ]; then
  echo "Nur Agent-Paket: ohne Image und Paket-Zwischenspeicher."
elif [ "$frisch" = 1 ] || [ ! -f "$stand" ] || [ -n "$(find "$stand" -mtime +6 2> /dev/null)" ]; then
  # Mit dem Zwischenspeicher auch die heruntergeladenen Pakete leeren, sonst sammeln sich
  # alte Paketstände ohne Ende an.
  rm -rf /cache/mkosi /cache/pakete
  mkdir -p /cache/mkosi
  touch "$stand"
  echo "Zwischenspeicher wird neu aufgebaut (Pakete auf aktuellem Stand)."
else
  echo "Zwischenspeicher vom $(date -r "$stand" '+%d.%m.%Y') (spätestens nach 7 Tagen neu; sofort: --frisch)."
fi
mkdir -p /cache/pakete

rm -rf /work
if [ -d /src/.git ]; then
  git clone --quiet /src /work
else
  # Bau-Dienst: Quellstand ohne Git im Image, Bauzeit aus SOURCE_DATE_EPOCH.
  cp -a /src /work
fi
# Lokale Einstellungen: im Bau-Dienst aus dem eingebundenen Ordner LOKAL (nur lesend).
lokal="${LOKAL:-/src/os-image/lokal}"
if [ -d "$lokal" ]; then
  rm -rf /work/os-image/lokal
  cp -a "$lokal" /work/os-image/lokal
fi

cd /work
# Werkzeuge baut mkosi in einem eigenen Baum; so hängt der Bau nicht von diesem Container ab.
# Der Baum kommt aus Debian stable (trixie), nicht aus testing (Vorgabe von mkosi): In testing
# fallen immer wieder Pakete weg, die mkosi für den Baum verlangt (12/2026: dnf).
status=0
MKOSI_ARGS="--tools-tree=default --tools-tree-release=trixie --cache-directory=/cache/mkosi --incremental=yes --package-cache-dir=/cache/pakete" \
  sh os-image/build.sh "$@" || status=$?
if [ "$status" -ne 0 ]; then
  # Zur Fehlersuche das Image trotzdem ablegen, deutlich als fehlerhaft benannt.
  for art in player installer; do
    datei="infobildschirme-${art}_${version}.raw"
    [ -f "os-image/$datei" ] || continue
    cp "os-image/$datei" "/ausgabe/${datei%.raw}_fehlerhaft.raw"
    if [ -n "${HOST_UID:-}" ]; then
      chown "${HOST_UID}:${HOST_GID:-$HOST_UID}" "/ausgabe/${datei%.raw}_fehlerhaft.raw"
    fi
    echo "Nur zur Fehlersuche, nicht aufspielen: os-image/ausgabe/${datei%.raw}_fehlerhaft.raw" >&2
  done
  exit "$status"
fi

for art in player installer; do
  datei="infobildschirme-${art}_${version}.raw"
  [ -f "os-image/$datei" ] || continue
  cp "os-image/$datei" /ausgabe/
  if [ -n "${HOST_UID:-}" ]; then
    chown "${HOST_UID}:${HOST_GID:-$HOST_UID}" "/ausgabe/$datei"
  fi
  echo "Fertig: os-image/ausgabe/$datei"
done
for art in update agent; do
  paket="infobildschirme-${art}_${version}"
  [ -d "os-image/$paket" ] || continue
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
done
