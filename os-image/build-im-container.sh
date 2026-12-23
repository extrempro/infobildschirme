#!/bin/sh
# Baut das Player-Image in einem Docker-Container – ohne Debian-Rechner (siehe README.md).
# Aufruf aus dem Repository: os-image/build-im-container.sh [Version] [--installer] [--update] [--agent] [--frisch]
# --frisch: Zwischenspeicher verwerfen und alle Pakete neu laden (sonst spätestens nach 7 Tagen).
# Voraussetzung: Docker (unter Windows: Docker Desktop mit WSL2, Aufruf aus WSL oder Git Bash).
set -eu
cd "$(dirname "$0")/.."
mkdir -p os-image/ausgabe

docker build --pull -t infobildschirme-image-bau os-image/container
docker run --rm --privileged \
  -e HOST_UID="$(id -u)" -e HOST_GID="$(id -g)" \
  -v "$PWD:/src:ro" \
  -v "$PWD/os-image/ausgabe:/ausgabe" \
  -v infobildschirme-image-cache:/cache \
  infobildschirme-image-bau "$@"
