# Bau-Umgebung für das Player-Image, wenn kein Debian-Rechner da ist (siehe ../README.md).
# Enthält Node 24 (Oberfläche), Go (Agent) und mkosi. Läuft nur mit --privileged.
FROM node:24-trixie

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      mkosi golang-go git ca-certificates zstd mtools python3 openssl \
      apt debian-archive-keyring systemd systemd-container \
 && rm -rf /var/lib/apt/lists/* \
 && corepack enable \
 && git config --system --add safe.directory '*'

COPY bauen.sh /usr/local/bin/infobildschirme-bauen
# Läuft bewusst als root: mkosi braucht Root-Rechte für Partitionen und Dateieigentümer im
# Image. Der Container ist nur ein Bau-Werkzeug auf dem Rechner der IT, kein Dienst.
# nosemgrep: dockerfile.security.missing-user-entrypoint.missing-user-entrypoint
ENTRYPOINT ["/usr/local/bin/infobildschirme-bauen"]
