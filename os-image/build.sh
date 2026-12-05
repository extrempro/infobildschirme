#!/bin/sh
# Baut das Player-Image: Agent (Go) und Player-Oberfläche (Vite) aus diesem Repository,
# danach das Debian-Image mit mkosi. Aufruf aus dem Repository: os-image/build.sh [Version]
# Voraussetzungen: go, pnpm, mkosi (>= 25), Root-Rechte für mkosi.
set -eu
cd "$(dirname "$0")"
version="${1:-dev}"
staging="$PWD/build/extra"
rm -rf "$staging"
mkdir -p "$staging/usr/local/bin" "$staging/usr/share/infobildschirme" "$staging/etc/infobildschirme"

# Reproduzierbar: feste Zeitstempel, keine Pfade des Bau-Rechners im Binary.
export SOURCE_DATE_EPOCH="${SOURCE_DATE_EPOCH:-$(git log -1 --format=%ct)}"
(cd ../agent && CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -buildvcs=false \
  -ldflags "-s -w -X github.com/extrempro/infobildschirme/agent/internal/version.Version=$version" \
  -o "$staging/usr/local/bin/infobildschirme-agent" ./cmd/agent)

(cd .. && pnpm install --frozen-lockfile && pnpm --filter @infobildschirme/player-web build)
cp -r ../apps/player-web/dist "$staging/usr/share/infobildschirme/player"
printf 'INFOBILDSCHIRME_IMAGE=debian-13-%s\n' "$version" > "$staging/etc/infobildschirme/image.env"

mkosi --image-version "$version" --extra-tree "$staging" --force build
echo "Fertig: os-image/infobildschirme-player_${version}.raw – auf den Datenträger schreiben, siehe README.md"
