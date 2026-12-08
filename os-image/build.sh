#!/bin/sh
# Baut das Player-Image: Agent (Go) und Player-Oberfläche (Vite) aus diesem Repository,
# danach das Debian-Image mit mkosi. Aufruf aus dem Repository: os-image/build.sh [Version]
# Voraussetzungen: go, pnpm, mkosi (>= 25), Root-Rechte für mkosi. Ohne Debian-Rechner:
# build-im-container.sh. Lokale Einstellungen (Server-Adresse, SSH-Schlüssel, VPN-Client …)
# liegen in os-image/lokal/ (nicht im Repository) und überschreiben die Vorgaben aus dateien/.
set -eu
cd "$(dirname "$0")"
version="${1:-dev}"
build="$PWD/build"
staging="$build/extra"
sandbox="$build/sandbox"
rm -rf "$staging" "$sandbox"
mkdir -p "$staging"
# Ein einziger Dateibaum in fester Reihenfolge: Vorgaben, gebaute Teile, lokale Einstellungen.
cp -a dateien/. "$staging/"
mkdir -p "$staging/usr/local/bin" "$staging/usr/share/infobildschirme" "$staging/etc/infobildschirme"

# Reproduzierbar: feste Zeitstempel, keine Pfade des Bau-Rechners im Binary.
export SOURCE_DATE_EPOCH="${SOURCE_DATE_EPOCH:-$(git log -1 --format=%ct)}"
(cd ../agent && CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -buildvcs=false \
  -ldflags "-s -w -X github.com/extrempro/infobildschirme/agent/internal/version.Version=$version" \
  -o "$staging/usr/local/bin/infobildschirme-agent" ./cmd/agent)

(cd .. && pnpm install --frozen-lockfile && pnpm --filter @infobildschirme/player-web build)
cp -r ../apps/player-web/dist "$staging/usr/share/infobildschirme/player"
printf 'INFOBILDSCHIRME_IMAGE=debian-13-%s\n' "$version" > "$staging/etc/infobildschirme/image.env"

# Lokale Einstellungen. bau.conf steuert nur den Bau und kommt nicht ins Image.
VPN_PAKETE=""
VPN_DIENSTE=""
VPN_SCHNITTSTELLE=""
VPN_UDP_PORT=""
VPN_SERVER=""
if [ -d lokal ]; then
  cp -a lokal/. "$staging/"
  rm -f "$staging/bau.conf"
  if [ -f lokal/bau.conf ]; then
    # shellcheck disable=SC1091 # liegt nur lokal vor
    . ./lokal/bau.conf
  fi
fi

# Startbild: Logo aus lokal/ als PNG ins Plymouth-Thema (ohne Logo nur die Statuszeile).
if [ -f "$staging/etc/infobildschirme/logo.svg" ]; then
  node logo-png.mjs "$staging/etc/infobildschirme/logo.svg" \
    "$staging/usr/share/plymouth/themes/infobildschirme/logo.png"
fi

# VPN-Client (optional, os-image/README.md): Pakete, Dienste, Firewall, Anmeldung.
case "$VPN_SCHNITTSTELLE" in
  *[!A-Za-z0-9_.-]*) echo "Fehler: VPN_SCHNITTSTELLE enthält ungültige Zeichen." >&2; exit 1 ;;
esac
case "$VPN_DIENSTE" in
  *[!A-Za-z0-9_.@:\ -]*) echo "Fehler: VPN_DIENSTE enthält ungültige Zeichen (erlaubt: Dienstnamen wie vpn.service)." >&2; exit 1 ;;
esac
for dienst in $VPN_DIENSTE; do
  case "$dienst" in
    -*) echo "Fehler: VPN_DIENSTE: $dienst ist kein Dienstname." >&2; exit 1 ;;
    *.*) ;;
    *) echo "Fehler: VPN_DIENSTE: $dienst ist kein Dienstname wie vpn.service." >&2; exit 1 ;;
  esac
done
case "$VPN_SERVER" in
  "" | http://* | https://*) ;;
  *) echo "Fehler: VPN_SERVER muss mit https:// beginnen (Adresse des VPN-Servers)." >&2; exit 1 ;;
esac
case "$VPN_SERVER" in
  *[!A-Za-z0-9:/._-]*) echo "Fehler: VPN_SERVER enthält ungültige Zeichen." >&2; exit 1 ;;
esac
case "$VPN_UDP_PORT" in
  *[!0-9]*) echo "Fehler: VPN_UDP_PORT muss eine Zahl sein." >&2; exit 1 ;;
esac
mkosi_vpn=""
for paket in $VPN_PAKETE; do
  mkosi_vpn="$mkosi_vpn --package=$paket"
done
if [ -n "$VPN_DIENSTE" ]; then
  preset="$staging/etc/systemd/system-preset/40-infobildschirme-vpn.preset"
  dropin="$staging/etc/systemd/system/infobildschirme-vpn-anmelden.service.d"
  mkdir -p "$dropin"
  : > "$preset"
  printf '[Unit]\n' > "$dropin/dienste.conf"
  for dienst in $VPN_DIENSTE; do
    printf 'enable %s\n' "$dienst" >> "$preset"
    printf 'Wants=%s\nAfter=%s\n' "$dienst" "$dienst" >> "$dropin/dienste.conf"
  done
fi
if [ -n "$VPN_SCHNITTSTELLE" ]; then
  regeln="    iifname \"$VPN_SCHNITTSTELLE\" tcp dport 22 accept"
  if [ -n "$VPN_UDP_PORT" ]; then
    regeln="$regeln\\n    udp dport $VPN_UDP_PORT accept"
  fi
  if ! grep -q '# VPN-REGELN' "$staging/etc/nftables.conf"; then
    echo "Fehler: etc/nftables.conf enthält die Zeile # VPN-REGELN nicht (siehe dateien/etc/nftables.conf)." >&2
    exit 1
  fi
  sed -i "s|^.*# VPN-REGELN.*\$|$regeln|" "$staging/etc/nftables.conf"
fi
# Für das Infofeld des Agents (Strg+Alt+I): welche Dienste und welche Schnittstelle das VPN hat.
if [ -n "$VPN_DIENSTE" ] || [ -n "$VPN_SCHNITTSTELLE" ]; then
  printf 'INFOBILDSCHIRME_VPN_DIENSTE=%s\nINFOBILDSCHIRME_VPN_SCHNITTSTELLE=%s\nINFOBILDSCHIRME_VPN_SERVER=%s\n' \
    "$VPN_DIENSTE" "$VPN_SCHNITTSTELLE" "$VPN_SERVER" > "$staging/etc/infobildschirme/vpn.env"
fi
# Anmeldeskript und Schlüssel: nur root darf sie lesen (Datenpartition, Dienst läuft als root).
if [ -d "$staging/var/lib/infobildschirme-vpn" ]; then
  chmod 0700 "$staging/var/lib/infobildschirme-vpn"
  find "$staging/var/lib/infobildschirme-vpn" -type f -exec chmod 0600 {} +
  if [ -f "$staging/var/lib/infobildschirme-vpn/anmelden" ]; then
    chmod 0700 "$staging/var/lib/infobildschirme-vpn/anmelden"
  fi
fi
# sudo liest Dateien in sudoers.d nur, wenn sie root gehören und nicht beschreibbar sind.
if [ -d "$staging/etc/sudoers.d" ]; then
  find "$staging/etc/sudoers.d" -type f -exec chmod 0440 {} +
fi
# Paketquellen aus lokal/ braucht auch apt beim Bau (mkosi-Sandbox).
mkosi_sandbox=""
if [ -d lokal/etc/apt ] || [ -d lokal/usr/share/keyrings ]; then
  mkdir -p "$sandbox"
  for pfad in etc/apt usr/share/keyrings; do
    if [ -d "lokal/$pfad" ]; then
      mkdir -p "$sandbox/$pfad"
      cp -a "lokal/$pfad/." "$sandbox/$pfad/"
    fi
  done
  mkosi_sandbox="--sandbox-tree=$sandbox"
fi
# Alles im Image gehört root (sshd prüft das z. B. bei authorized_keys).
if [ "$(id -u)" = 0 ]; then
  chown -R 0:0 "$staging"
fi

# shellcheck disable=SC2086 # bewusst mehrere Wörter oder leer
mkosi ${MKOSI_ARGS:-} $mkosi_sandbox $mkosi_vpn --image-version "$version" \
  --extra-tree "$staging" --force build
# mkosi schreibt die Datei ohne Version (Output= in mkosi.conf); hier mit Version ablegen.
ziel="infobildschirme-player_${version}.raw"
if [ -f infobildschirme-player.raw ]; then
  mv -f infobildschirme-player.raw "$ziel"
fi
if [ ! -f "$ziel" ]; then
  echo "Fehler: mkosi hat kein Image erzeugt (infobildschirme-player.raw fehlt)." >&2
  exit 1
fi
echo "Fertig: os-image/$ziel – auf den Datenträger schreiben, siehe README.md"
