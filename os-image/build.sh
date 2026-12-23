#!/bin/sh
# Baut das Player-Image: Agent (Go) und Player-Oberfläche (Vite) aus diesem Repository,
# danach das Debian-Image mit mkosi. Aufruf aus dem Repository: os-image/build.sh [Version] [--installer] [--update] [--agent]
# --installer baut zusätzlich den Installations-Stick mit diesem Image (installer/, README.md).
# --update baut zusätzlich das Update-Paket für Geräte mit A/B-Aufteilung (update-paket.sh).
# --agent baut nur das Agent-Paket (agent-paket.sh), ohne mkosi; mit --installer oder --update
# zusätzlich zum Image.
# Voraussetzungen: go, pnpm, mkosi (>= 25), Root-Rechte für mkosi. Ohne Debian-Rechner:
# build-im-container.sh. Lokale Einstellungen (Server-Adresse, SSH-Schlüssel, VPN-Client …)
# liegen in os-image/lokal/ (nicht im Repository) und überschreiben die Vorgaben aus dateien/.
set -eu
cd "$(dirname "$0")"
version="dev"
installer=0
update=0
agent=0
for arg in "$@"; do
  case "$arg" in
    --installer) installer=1 ;;
    --update) update=1 ;;
    --agent) agent=1 ;;
    -*) echo "Fehler: unbekannte Option $arg (erlaubt: --installer, --update, --agent)." >&2; exit 1 ;;
    *) version="$arg" ;;
  esac
done
# Die Version steht im Namen der Systempartition (GPT: höchstens 36 Zeichen) und im
# Kernel-Parameter root=PARTLABEL=…: nur einfache Zeichen.
case "$version" in
  '' | *[!A-Za-z0-9._-]* | -*) echo "Fehler: Version $version: nur Buchstaben, Ziffern, Punkt, Minus, Unterstrich." >&2; exit 1 ;;
esac
if [ "${#version}" -gt 13 ]; then
  echo "Fehler: Version $version ist zu lang (höchstens 13 Zeichen)." >&2
  exit 1
fi
systemname="infobildschirme-system-$version"
build="$PWD/build"
staging="$build/extra"
sandbox="$build/sandbox"
inst="$build/installer-extra"
repart="$build/repart"
rm -rf "$staging" "$sandbox" "$inst" "$repart"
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

# Agent-Paket (optional, Spec 6.6): derselbe Agent und dieselbe Oberfläche wie im Image, vor den
# lokalen Einstellungen. Ohne --installer und --update ist der Bau damit fertig.
if [ "$agent" = 1 ]; then
  sh ./agent-paket.sh "$staging/usr/local/bin/infobildschirme-agent" "$staging/usr/share/infobildschirme/player" \
    "$version" "infobildschirme-agent_${version}"
  if [ "$installer" = 0 ] && [ "$update" = 0 ]; then
    exit 0
  fi
fi

printf 'INFOBILDSCHIRME_IMAGE=debian-13-%s\n' "$version" > "$staging/etc/infobildschirme/image.env"

# Lokale Einstellungen. bau.conf steuert nur den Bau und kommt nicht ins Image.
VPN_PAKETE=""
VPN_DIENSTE=""
VPN_SCHNITTSTELLE=""
VPN_UDP_PORT=""
VPN_SERVER=""
VPN_STATUS=""
WLAN_SSID=""
WLAN_PASSWORT=""
WARTUNG_PASSWORT_HASH=""
BEHALTEN=""
if [ -d lokal ]; then
  cp -a lokal/. "$staging/"
  rm -f "$staging/bau.conf"
  if [ -f lokal/bau.conf ]; then
    # shellcheck disable=SC1091 # liegt nur lokal vor
    . ./lokal/bau.conf
  fi
fi

# Secure Boot (Spec 3.3, Stufe 3a): Schlüssel und Zertifikat für die db der Firmware liegen in
# lokal/secureboot/ und signieren beim Bau systemd-boot und die Kernel-Pakete (UKI) von Image
# und Stick. Der Schlüssel darf nie ins Image: Wer ihn hat, kann Software für alle Player
# signieren. Ohne Schlüssel bleibt das Image unsigniert (Secure Boot am Gerät aus lassen).
rm -rf "$staging/secureboot"
sb_key="lokal/secureboot/db.key"
sb_crt="lokal/secureboot/db.crt"
mkosi_sb=""
sb_zertifikat=""
if [ -e "$sb_key" ] || [ -e "$sb_crt" ]; then
  if [ ! -f "$sb_key" ] || [ ! -f "$sb_crt" ]; then
    echo "Fehler: Secure Boot braucht beide Dateien, lokal/secureboot/db.key und db.crt (siehe README.md)." >&2
    exit 1
  fi
  if ! command -v openssl > /dev/null; then
    echo "Fehler: openssl fehlt (für die Prüfung von Schlüssel und Zertifikat)." >&2
    exit 1
  fi
  if ! openssl x509 -in "$sb_crt" -noout 2> /dev/null; then
    echo "Fehler: lokal/secureboot/db.crt ist kein Zertifikat (PEM)." >&2
    exit 1
  fi
  if [ "$(openssl x509 -in "$sb_crt" -noout -pubkey 2> /dev/null)" != "$(openssl pkey -in "$sb_key" -pubout 2> /dev/null)" ]; then
    echo "Fehler: lokal/secureboot/db.key passt nicht zu db.crt." >&2
    exit 1
  fi
  # Auch eine Kopie an anderer Stelle in lokal/ darf nicht ins Image.
  zeile=$(sed -n 2p "$sb_key")
  if [ -n "$zeile" ] && grep -rqF -- "$zeile" "$staging"; then
    echo "Fehler: der Secure-Boot-Schlüssel liegt (auch) an anderer Stelle in lokal/ und käme ins Image." >&2
    exit 1
  fi
  case "$PWD" in
    *[[:space:]]*) echo "Fehler: Secure Boot: Der Pfad zum Repository darf keine Leerzeichen enthalten." >&2; exit 1 ;;
  esac
  # Nur eigene Schlüssel (Entscheidung 12/2026, Microsoft-Schlüssel raus): mkosi legt PK, KEK
  # und db aus diesem Zertifikat auf die Startpartition (loader/keys/auto); steht die Firmware
  # im Setup-Modus, trägt systemd-boot sie beim Start ein (secure-boot-enroll in loader.conf).
  mkosi_sb="--secure-boot=yes --secure-boot-key=$PWD/$sb_key --secure-boot-certificate=$PWD/$sb_crt --secure-boot-auto-enroll=yes"
  sb_zertifikat="$PWD/$sb_crt"
  sb_bis="$(openssl x509 -in "$sb_crt" -noout -enddate | cut -d= -f2)"
  echo "Secure Boot: Image und Stick werden signiert (Zertifikat gültig bis $sb_bis)."
  # Erinnerung (0.126.0): Die Firmware prüft das Ablaufdatum nicht, die Player starten auch
  # danach. Rechtzeitig entscheiden, ob ein neues Zertifikat kommt (README, „Secure Boot“).
  if ! openssl x509 -in "$sb_crt" -noout -checkend 31536000 > /dev/null; then
    echo "Hinweis: Das Secure-Boot-Zertifikat läuft in weniger als 12 Monaten ab ($sb_bis). Die Player starten auch danach; siehe README.md, Abschnitt Zertifikat läuft ab." >&2
  fi
else
  echo "Hinweis: ohne lokal/secureboot/db.key und db.crt ist das Image nicht signiert (Secure Boot am Gerät aus lassen)." >&2
fi

# Image-Updates (Spec 6.6): Der Player prüft Update-Pakete gegen dieses Wurzel-Zertifikat der CA
# aus dem Image (nicht gegen das aus der Kopplung, das auf der beschreibbaren Datenpartition liegt).
wurzel="$staging/etc/infobildschirme/update-wurzel.pem"
if [ -f "$wurzel" ]; then
  if ! grep -q -- '-----BEGIN CERTIFICATE-----' "$wurzel" || grep -q -- 'PRIVATE KEY' "$wurzel"; then
    echo "Fehler: lokal/etc/infobildschirme/update-wurzel.pem muss das Wurzel-Zertifikat sein (nur Zertifikat, kein Schlüssel)." >&2
    exit 1
  fi
  chmod 0644 "$wurzel"
elif [ "$update" = 1 ]; then
  echo "Fehler: --update braucht lokal/etc/infobildschirme/update-wurzel.pem (Wurzel-Zertifikat der CA, siehe README.md)." >&2
  exit 1
else
  echo "Hinweis: ohne lokal/etc/infobildschirme/update-wurzel.pem kann dieses Image keine Updates einspielen." >&2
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
# Statusbefehl des Clients mit JSON-Ausgabe (optional): läuft am Gerät als root, ohne Shell.
case "$VPN_STATUS" in
  -* | *[!A-Za-z0-9\ /._=-]*) echo "Fehler: VPN_STATUS: nur ein Befehl mit einfachen Argumenten, z. B. vpn-client status --json." >&2; exit 1 ;;
esac
if [ -n "$VPN_STATUS" ] && [ -z "$VPN_SCHNITTSTELLE" ]; then
  echo "Fehler: VPN_STATUS braucht VPN_SCHNITTSTELLE." >&2
  exit 1
fi
case "$VPN_UDP_PORT" in
  *[!0-9]*) echo "Fehler: VPN_UDP_PORT muss eine Zahl sein." >&2; exit 1 ;;
esac
# Wartungspasswort nur als Hash (yescrypt „$y$…“ oder SHA-512 „$6$…“, z. B. mkpasswd).
# shellcheck disable=SC2016 # gesucht wird der Text „$y$“ bzw. „$6$“
case "$WARTUNG_PASSWORT_HASH" in
  "") ;;
  '$y$'* | '$6$'*)
    case "$WARTUNG_PASSWORT_HASH" in
      *[!A-Za-z0-9./\$]*) echo "Fehler: WARTUNG_PASSWORT_HASH enthält ungültige Zeichen." >&2; exit 1 ;;
    esac
    ;;
  *) echo "Fehler: WARTUNG_PASSWORT_HASH muss ein Hash sein (\$y\$… oder \$6\$…, siehe README.md), kein Passwort." >&2; exit 1 ;;
esac
mkosi_pakete=""
for paket in $VPN_PAKETE; do
  mkosi_pakete="$mkosi_pakete --package=$paket"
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
  if [ -n "$VPN_STATUS" ]; then
    printf 'INFOBILDSCHIRME_VPN_STATUS=%s\n' "$VPN_STATUS" >> "$staging/etc/infobildschirme/vpn.env"
    printf 'enable infobildschirme-vpn-weg.service\n' >> "$staging/etc/systemd/system-preset/40-infobildschirme-vpn.preset"
  fi
fi
# WLAN (optional, WPA2 mit Passwort, os-image/README.md): iwd mit dem daraus abgeleiteten
# Schlüssel (PBKDF2 wie WPA2). Das Passwort selbst kommt nicht ins Image.
if [ -n "$WLAN_SSID" ] || [ -n "$WLAN_PASSWORT" ]; then
  ssid_laenge=$(printf '%s' "$WLAN_SSID" | wc -c)
  if [ "$ssid_laenge" -lt 1 ] || [ "$ssid_laenge" -gt 32 ]; then
    echo "Fehler: WLAN_SSID muss 1 bis 32 Zeichen lang sein." >&2
    exit 1
  fi
  case "$WLAN_SSID" in
    *[!A-Za-z0-9\ _.+-]*) echo "Fehler: WLAN_SSID: nur Buchstaben, Ziffern, Leerzeichen und _ . + - (ohne Umlaute)." >&2; exit 1 ;;
  esac
  pw_laenge=$(printf '%s' "$WLAN_PASSWORT" | wc -c)
  if [ "$pw_laenge" -lt 8 ] || [ "$pw_laenge" -gt 63 ]; then
    echo "Fehler: WLAN_PASSWORT muss 8 bis 63 Zeichen lang sein (WPA2)." >&2
    exit 1
  fi
  if printf '%s' "$WLAN_PASSWORT" | LC_ALL=C grep -q '[^ -~]'; then
    echo "Fehler: WLAN_PASSWORT: nur druckbare ASCII-Zeichen (WPA2)." >&2
    exit 1
  fi
  # Über die Umgebung, nicht als Argument: so steht das Passwort nicht in der Prozessliste.
  psk=$(WLAN_SSID="$WLAN_SSID" WLAN_PASSWORT="$WLAN_PASSWORT" python3 -c \
    'import hashlib, os; print(hashlib.pbkdf2_hmac("sha1", os.environb[b"WLAN_PASSWORT"], os.environb[b"WLAN_SSID"], 4096, 32).hex())')
  # Dateiname wie iwd ihn sucht (iwd.network(5)): die SSID selbst, wenn sie nur aus
  # Buchstaben, Ziffern, Leerzeichen, _ und - besteht, sonst „=“ und die SSID in hex.
  case "$WLAN_SSID" in
    *[!A-Za-z0-9\ _-]*) name="=$(printf '%s' "$WLAN_SSID" | od -An -tx1 | tr -d ' \n')" ;;
    *) name="$WLAN_SSID" ;;
  esac
  mkdir -p "$staging/var/lib/iwd"
  printf '[Security]\nPreSharedKey=%s\n\n[Settings]\nAutoConnect=true\n' "$psk" \
    > "$staging/var/lib/iwd/$name.psk"
  chmod 0700 "$staging/var/lib/iwd"
  chmod 0600 "$staging/var/lib/iwd/$name.psk"
  printf 'enable iwd.service\n' > "$staging/etc/systemd/system-preset/41-infobildschirme-wlan.preset"
  printf 'INFOBILDSCHIRME_WLAN_SSID="%s"\n' "$WLAN_SSID" > "$staging/etc/infobildschirme/wlan.env"
  mkosi_pakete="$mkosi_pakete --package=iwd --package=wireless-regdb"
fi
# „Gerät behalten“ (Installations-Stick): weitere Pfade unter /var, z. B. die Daten des
# VPN-Clients (lib/<client>). Nur Pfade unter lib/, ohne „..“.
for pfad in $BEHALTEN; do
  case "$pfad" in
    lib/*/* | lib/?*) ;;
    *) echo "Fehler: BEHALTEN: $pfad liegt nicht unter lib/ (Pfad relativ zu /var)." >&2; exit 1 ;;
  esac
  case "$pfad" in
    *..* | *[!A-Za-z0-9._/-]* | */) echo "Fehler: BEHALTEN: $pfad enthält ungültige Zeichen." >&2; exit 1 ;;
  esac
done
# Mit VPN-Client muss BEHALTEN dessen Daten nennen: Sonst landen sie aus dem Bau im Image
# (geteilte Identität), und „Gerät behalten“ übernimmt sie nicht (neue, nicht angemeldete
# Identität nach dem Stick).
if [ -n "$VPN_PAKETE" ] && [ -z "$BEHALTEN" ]; then
  echo "Fehler: VPN_PAKETE ist gesetzt, aber BEHALTEN leer. Trag die Daten des VPN-Clients ein, z. B. BEHALTEN=\"lib/<client>\" (Pfad unter /var)." >&2
  exit 1
fi
# Diese Pfade gehören zu genau einem Gerät: Der Bau leert sie im Image
# (/usr/lib/infobildschirme/geraetedaten-leeren in mkosi.postinst.chroot).
mkdir -p "$staging/usr/lib/infobildschirme"
: > "$staging/usr/lib/infobildschirme/geraetedaten"
for pfad in $BEHALTEN; do printf '%s\n' "$pfad" >> "$staging/usr/lib/infobildschirme/geraetedaten"; done
for pfad in lib/infobildschirme lib/infobildschirme-anzeige $BEHALTEN; do
  if [ -e "$staging/var/$pfad" ]; then
    echo "Fehler: os-image/lokal/var/$pfad gehört zu einem einzelnen Gerät und darf nicht ins Image." >&2
    exit 1
  fi
done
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

# A/B-Aufteilung (Spec 6.6): Partitionen mit dem Namen dieser Version; das Kernel-Paket hängt
# genau seine Systempartition ein.
mkdir -p "$repart"
for datei in repart/*.conf; do
  sed "s/@VERSION@/$version/g" "$datei" > "$repart/${datei##*/}"
done
printf '[Output]\nRepartDirectories=%s\n\n[Content]\nKernelCommandLine=root=PARTLABEL=%s\n' \
  "$repart" "$systemname" > "$build/version.conf"
# Notfall-Konsole (Spec 3.3): root nur mit dem Wartungspasswort, das als Hash aus den lokalen
# Einstellungen kommt (nie im Klartext, nie im Repository). Ohne Hash bleibt root gesperrt
# (RootPassword=!locked in mkosi.conf); die Angabe auf der Kommandozeile geht ihr vor.
mkosi_root=""
if [ -n "$WARTUNG_PASSWORT_HASH" ]; then
  mkosi_root="--root-password=hashed:$WARTUNG_PASSWORT_HASH"
fi

# shellcheck disable=SC2086 # bewusst mehrere Wörter oder leer
mkosi ${MKOSI_ARGS:-} $mkosi_sandbox $mkosi_pakete $mkosi_root $mkosi_sb --image-version "$version" \
  --include "$build/version.conf" --extra-tree "$staging" --force build
# mkosi schreibt die Datei ohne Version (Output= in mkosi.conf); hier mit Version ablegen.
ziel="infobildschirme-player_${version}.raw"
if [ -f infobildschirme-player.raw ]; then
  mv -f infobildschirme-player.raw "$ziel"
fi
if [ ! -f "$ziel" ]; then
  echo "Fehler: mkosi hat kein Image erzeugt (infobildschirme-player.raw fehlt)." >&2
  exit 1
fi
# Ohne Kernel-Paket (UKI) startet das Image nicht: lieber hier abbrechen.
sh ./uki-pruefen.sh "$ziel"
echo "Fertig: os-image/$ziel – auf den Datenträger schreiben, siehe README.md"

# Update-Paket (optional): Systempartition und Kernel-Paket dieser Version, unsigniert.
if [ "$update" = 1 ]; then
  SB_ZERTIFIKAT="$sb_zertifikat" sh ./update-paket.sh "$ziel" "$version" "infobildschirme-update_${version}"
fi

# Installations-Stick (optional): eigenes kleines Image, das das Player-Image gepackt
# mitbringt und auf den eingebauten Datenträger schreibt. Enthält damit dieselben
# Geheimnisse wie das Player-Image (Anmeldeschlüssel, WLAN-Schlüssel).
if [ "$installer" = 1 ]; then
  mkdir -p "$inst"
  cp -a installer/dateien/. "$inst/"
  daten="$inst/usr/share/infobildschirme-installer"
  mkdir -p "$daten"
  zstd -q -T0 -9 -f -o "$daten/player.raw.zst" "$ziel"
  sha256sum "$ziel" | cut -d' ' -f1 > "$daten/player.sha256"
  stat -c %s "$ziel" > "$daten/player.groesse"
  printf '%s\n' "$version" > "$daten/version"
  : > "$daten/behalten"
  for pfad in $BEHALTEN; do printf '%s\n' "$pfad" >> "$daten/behalten"; done
  chmod 0700 "$daten"
  chmod 0600 "$daten"/*
  if [ "$(id -u)" = 0 ]; then
    chown -R 0:0 "$inst"
  fi
  # shellcheck disable=SC2086 # bewusst mehrere Wörter oder leer
  (cd installer && mkosi ${MKOSI_ARGS:-} $mkosi_sb --image-version "$version" --extra-tree "$inst" --force build)
  rm -rf "$inst"
  inst_ziel="infobildschirme-installer_${version}.raw"
  if [ ! -f installer/infobildschirme-installer.raw ]; then
    echo "Fehler: mkosi hat keinen Installations-Stick erzeugt (installer/infobildschirme-installer.raw fehlt)." >&2
    exit 1
  fi
  mv -f installer/infobildschirme-installer.raw "$inst_ziel"
  # Auch der Stick startet nur mit Kernel-Paket.
  sh ./uki-pruefen.sh "$inst_ziel"
  echo "Fertig: os-image/$inst_ziel – mit balenaEtcher auf einen USB-Stick schreiben, siehe README.md"
fi
