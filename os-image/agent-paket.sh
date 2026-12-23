#!/bin/sh
# Baut das Agent-Paket (Spec 6.6): Agent und Player-Oberfläche ohne Betriebssystem. Es enthält
# nichts aus lokal/. Signiert wird es vom Server, erst dann nimmt der Player es an.
# Aufruf: agent-paket.sh <Agent-Programm> <Ordner der Oberfläche> <Version> <Zielordner>
#         (von build.sh --agent)
# Ergebnis: <Zielordner>/ und <Zielordner>.tar (dasselbe als eine Datei zum Hochladen).
# Braucht GNU tar, gzip, sha256sum. Zeitstempel aus SOURCE_DATE_EPOCH: gleicher Stand, gleiches Paket.
set -eu
if [ $# -ne 4 ]; then
  echo "Aufruf: $0 <Agent-Programm> <Ordner der Oberfläche> <Version> <Zielordner>" >&2
  exit 2
fi
programm="$1"
oberflaeche="$2"
version="$3"
ziel="$4"
hier="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

# Schnittstelle zum Image, die dieser Stand voraussetzt: Ältere Images lehnen das Paket ab.
basis="$(cat "$hier/dateien/usr/lib/infobildschirme/basis")"
case "$basis" in
  '' | *[!0-9]*) echo "Fehler: usr/lib/infobildschirme/basis ist keine Zahl: $basis" >&2; exit 1 ;;
esac
if [ ! -f "$programm" ] || [ ! -f "$oberflaeche/index.html" ]; then
  echo "Fehler: Agent ($programm) oder Oberfläche ($oberflaeche/index.html) fehlt." >&2
  exit 1
fi
cp "$programm" "$tmp/infobildschirme-agent"
cp -r "$oberflaeche" "$tmp/player"
# Der Player nimmt nur Dateien und Ordner an, keine Verweise.
if [ -n "$(find "$tmp" ! -type f ! -type d)" ]; then
  echo "Fehler: Die Oberfläche enthält Verweise oder Sonderdateien." >&2
  exit 1
fi

rm -rf "$ziel" "$ziel.tar"
mkdir -p "$ziel"
packen() { tar --format=ustar --sort=name --mtime="@${SOURCE_DATE_EPOCH:-0}" --owner=0 --group=0 --numeric-owner "$@"; }
packen --mode=u=rwX,go=rX -C "$tmp" -cf "$tmp/agent.tar" infobildschirme-agent player
gzip -9 -n < "$tmp/agent.tar" > "$ziel/agent.tar.gz"
printf '{"art":"infobildschirme-agent-update","version":"%s","basis":%s,"paket":{"datei":"agent.tar.gz","sha256":"%s","groesse":%s}}\n' \
  "$version" "$basis" "$(sha256sum "$ziel/agent.tar.gz" | cut -d' ' -f1)" "$(stat -c %s "$ziel/agent.tar.gz")" \
  > "$ziel/inhalt.json"
packen -C "$ziel" -cf "$ziel.tar" inhalt.json agent.tar.gz
echo "Fertig: Agent-Paket $ziel.tar (zum Hochladen) und Ordner $ziel"
echo "SHA-256 des Pakets: $(sha256sum "$ziel.tar" | cut -d' ' -f1)"
