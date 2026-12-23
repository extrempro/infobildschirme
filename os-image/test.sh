#!/bin/sh
# Prüft, wie build.sh den Dateibaum und die mkosi-Aufrufe zusammensetzt – ohne Go, pnpm
# und mkosi (Platzhalter-Programme). Aufruf: sh os-image/test.sh
set -eu
quelle="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

fehler() { echo "FEHLER: $*" >&2; exit 1; }
enthaelt() { grep -qF -- "$2" "$1" || fehler "$1 enthält nicht: $2"; }
fehlt() { if grep -qF -- "$2" "$1"; then fehler "$1 enthält: $2"; fi; }

# Aufbau wie im Repository, mit Platzhalter-Programmen für go, pnpm und mkosi.
mkdir -p "$tmp/repo/os-image" "$tmp/repo/agent" "$tmp/repo/apps/player-web/dist" "$tmp/bin"
cp -a "$quelle/dateien" "$quelle/build.sh" "$quelle/agent-paket.sh" "$quelle/logo-png.mjs" "$quelle/installer" "$quelle/repart" "$tmp/repo/os-image/"
# update-paket.sh als Platzhalter (merkt sich den Aufruf); geprüft wird es unten für sich.
printf '#!/bin/sh\necho "$*" > "%s/update-aufruf"\n' "$tmp" > "$tmp/repo/os-image/update-paket.sh"
# uki-pruefen.sh als Platzhalter (das Platzhalter-Image hat keine Startpartition); geprüft unten.
printf '#!/bin/sh\necho "$*" >> "%s/uki-aufruf"\n' "$tmp" > "$tmp/repo/os-image/uki-pruefen.sh"
echo '<!doctype html>' > "$tmp/repo/apps/player-web/dist/index.html"
cat > "$tmp/bin/go" <<'STUB'
#!/bin/sh
while [ $# -gt 0 ]; do [ "$1" = "-o" ] && { : > "$2"; shift; }; shift; done
STUB
printf '#!/bin/sh\n' > "$tmp/bin/pnpm"
# node-Platzhalter: legt die Ausgabedatei an (Logo-Umwandlung für das Startbild).
# shellcheck disable=SC2016 # $3 soll erst im Platzhalter-Programm ausgewertet werden
printf '#!/bin/sh\n: > "$3"\n' > "$tmp/bin/node"
# mkosi-Platzhalter: merkt sich den Aufruf und legt das Image wie mkosi ohne Version ab.
# Im Ordner installer/ (Installations-Stick) eigener Aufruf; der Extra-Baum wird kopiert,
# weil build.sh ihn danach löscht.
cat > "$tmp/bin/mkosi" <<STUB
#!/bin/sh
if [ "\${PWD##*/}" = installer ]; then
  echo "\$@" > "$tmp/mkosi-installer"
  while [ \$# -gt 0 ]; do
    [ "\$1" = --extra-tree ] && { rm -rf "$tmp/installer-baum"; cp -a "\$2" "$tmp/installer-baum"; }
    shift
  done
  : > infobildschirme-installer.raw
else
  echo "\$@" > "$tmp/mkosi-aufruf"
  printf 'player-image' > infobildschirme-player.raw
fi
STUB
chmod +x "$tmp/bin/"*
export PATH="$tmp/bin:$PATH" SOURCE_DATE_EPOCH=0
extra="$tmp/repo/os-image/build/extra"

# 1. Ohne lokale Einstellungen: Vorgaben, keine VPN-Teile.
sh "$tmp/repo/os-image/build.sh" 1.2.3 > /dev/null
enthaelt "$tmp/mkosi-aufruf" "--image-version 1.2.3"
fehlt "$tmp/mkosi-aufruf" "--package="
fehlt "$tmp/mkosi-aufruf" "--sandbox-tree"
test -f "$extra/usr/local/bin/infobildschirme-agent" || fehler "Agent fehlt"
test -f "$extra/usr/share/infobildschirme/player/index.html" || fehler "Oberfläche fehlt"
enthaelt "$extra/etc/infobildschirme/image.env" "INFOBILDSCHIRME_IMAGE=debian-13-1.2.3"
test -f "$tmp/repo/os-image/infobildschirme-player_1.2.3.raw" || fehler "Image nicht mit Version abgelegt"
test ! -e "$tmp/repo/os-image/infobildschirme-player.raw" || fehler "Image ohne Version liegt noch da"
enthaelt "$extra/etc/nftables.conf" "# VPN-REGELN"
# Bootmenü und Notfall-Konsole (Spec 3.3): Kernel-Kommandozeile nicht änderbar, Menü verborgen;
# Anmeldung nur auf tty9 und ohne Wartungspasswort gar nicht (root gesperrt).
enthaelt "$extra/efi/loader/loader.conf" "editor no"
enthaelt "$extra/efi/loader/loader.conf" "timeout 0"
enthaelt "$quelle/repart/00-esp.conf" "CopyFiles=/efi:/"
enthaelt "$extra/etc/systemd/system-preset/50-infobildschirme.preset" "enable getty@.service tty9"
enthaelt "$extra/etc/systemd/system-preset/50-infobildschirme.preset" "enable infobildschirme-bootmenue.service"
enthaelt "$extra/etc/systemd/system/infobildschirme-bootmenue.service" "bootmenue-sichern"
enthaelt "$extra/etc/systemd/logind.conf.d/50-infobildschirme.conf" "NAutoVTs=0"
enthaelt "$quelle/mkosi.conf" "RootPassword=!locked"
grep -qx "    iputils-ping" "$quelle/mkosi.conf" || fehler "Paket iputils-ping fehlt (Netztests vor Ort)"
grep -qx "    iputils-tracepath" "$quelle/mkosi.conf" || fehler "Paket iputils-tracepath fehlt (Netztests vor Ort)"
grep -qx "    login" "$quelle/mkosi.conf" || fehler "Paket login fehlt (Notfall-Konsole ohne Passwortabfrage)"
fehlt "$tmp/mkosi-aufruf" "--root-password"
if grep -rqs "debug-shell" "$extra/etc/systemd/system-preset" "$quelle/mkosi.conf"; then fehler "Debug-Shell darf nicht eingeschaltet sein"; fi
# /var wird über den Partitionsnamen eingehängt; Name in repart/ und repart.d gleich.
label="$(sed -n 's/^Label=//p' "$quelle/repart/20-var.conf")"
[ -n "$label" ] || fehler "repart/20-var.conf ohne Label"
enthaelt "$extra/etc/fstab" "/dev/mapper/infobildschirme-daten  /var"
enthaelt "$extra/etc/fstab" "x-systemd.requires=infobildschirme-daten.service"
enthaelt "$quelle/dateien/usr/local/sbin/infobildschirme-daten" "by-partlabel/$label"
enthaelt "$extra/etc/systemd/system/infobildschirme-daten.service" "partlabel-infobildschirme\\x2dvar.device"
enthaelt "$extra/etc/fstab" "x-systemd.growfs"
# Wartezeit auf /var so lang wie der Dienst (Verschlüsseln dauert Minuten; 90 s → Notfallmodus, 0.133.4)
geraet_zeit="$(sed -n 's/.*x-systemd.device-timeout=\([^ ,]*\).*/\1/p' "$extra/etc/fstab")"
dienst_zeit="$(sed -n 's/^TimeoutStartSec=//p' "$extra/etc/systemd/system/infobildschirme-daten.service")"
[ -n "$geraet_zeit" ] && [ "$geraet_zeit" = "$dienst_zeit" ] || fehler "fstab: x-systemd.device-timeout ($geraet_zeit) ungleich TimeoutStartSec ($dienst_zeit)"
enthaelt "$extra/usr/lib/repart.d/20-var.conf" "Label=$label"
if grep -q '^SizeMaxBytes' "$extra/usr/lib/repart.d/20-var.conf"; then fehler "repart.d/20-var.conf darf nicht begrenzt sein"; fi
for t in esp root var; do
  grep -qx "Type=$t" "$quelle"/repart/*.conf || fehler "repart ohne Type=$t"
done
# A/B (Spec 6.6): zwei Systempartitionen, die gebaute trägt die Version im Namen und das
# Kernel-Paket hängt genau sie ein; die zweite ist leer („_empty“, frei für das nächste Update).
rp="$tmp/repo/os-image/build/repart"
enthaelt "$tmp/mkosi-aufruf" "--include $tmp/repo/os-image/build/version.conf"
enthaelt "$tmp/repo/os-image/build/version.conf" "RepartDirectories=$rp"
enthaelt "$tmp/repo/os-image/build/version.conf" "KernelCommandLine=root=PARTLABEL=infobildschirme-system-1.2.3"
enthaelt "$rp/10-system-a.conf" "Label=infobildschirme-system-1.2.3"
enthaelt "$rp/10-system-a.conf" "CopyFiles=/"
enthaelt "$rp/11-system-b.conf" "Label=_empty"
if grep -q '^\(Format\|CopyFiles\)=' "$rp/11-system-b.conf"; then fehler "System B darf nichts enthalten"; fi
[ "$(grep -hc '^Type=root' "$rp"/*.conf | awk '{ s += $1 } END { print s }')" = 2 ] || fehler "nicht genau zwei Systempartitionen"
[ "$(grep -hc '^Type=root' "$extra"/usr/lib/repart.d/*.conf | awk '{ s += $1 } END { print s }')" = 2 ] || fehler "repart.d nicht A/B"
enthaelt "$rp/00-esp.conf" "SizeMinBytes=1G"
if grep -q '@VERSION@' "$rp"/*.conf; then fehler "Version nicht eingesetzt"; fi
for falsch in '1.2.3;reboot' '-x' 'sehr-lange-version'; do
  if sh "$tmp/repo/os-image/build.sh" "$falsch" > /dev/null 2>&1; then fehler "Version angenommen: $falsch"; fi
done
sh "$tmp/repo/os-image/build.sh" 1.2.3 > /dev/null
grep -qx "infobildschirme-player_1.2.3.raw" "$tmp/uki-aufruf" || fehler "uki-pruefen.sh nicht aufgerufen"
enthaelt "$quelle/mkosi.conf" "    systemd-boot-efi"
enthaelt "$quelle/installer/mkosi.conf" "    systemd-boot-efi"
enthaelt "$quelle/container/bauen.sh" "_fehlerhaft.raw"
if grep -q '^\(Format\|CopyFiles\)=' "$extra"/usr/lib/repart.d/*.conf; then fehler "repart.d darf nichts formatieren oder kopieren"; fi
test ! -e "$extra/etc/systemd/system-preset/40-infobildschirme-vpn.preset" || fehler "VPN-Preset ohne VPN"
test ! -e "$extra/etc/infobildschirme/vpn.env" || fehler "vpn.env ohne VPN"
test ! -e "$extra/etc/infobildschirme/wlan.env" || fehler "wlan.env ohne WLAN"
test ! -e "$extra/etc/systemd/system-preset/41-infobildschirme-wlan.preset" || fehler "WLAN-Preset ohne WLAN"
enthaelt "$extra/etc/systemd/network/30-wlan.network" "RouteMetric=600"
enthaelt "$extra/etc/systemd/network/20-lan.network" "RouteMetric=100"
enthaelt "$extra/etc/iwd/main.conf" "EnableNetworkConfiguration=false"
# Dauerbetrieb im WLAN: kein Stromsparen, Adresse bleibt beim Wechsel des Access Points (0.133.2)
enthaelt "$extra/etc/iwd/main.conf" "PowerSaveDisable=*"
enthaelt "$extra/etc/systemd/network/30-wlan.network" "IgnoreCarrierLoss=3s"
enthaelt "$extra/etc/systemd/system/iwd.service.d/infobildschirme-var.conf" "RequiresMountsFor=/var/lib/iwd"
enthaelt "$quelle/mkosi.conf" "cfg80211.ieee80211_regdom=DE"
enthaelt "$extra/etc/systemd/system/infobildschirme-agent.service" "EnvironmentFile=-/etc/infobildschirme/vpn.env"
# Offline zuerst: Agent und Anzeige warten nicht auf das Netz; wer wartet, dem reicht eine
# verbundene Schnittstelle, höchstens 30 s (0.134.2)
for dienst in agent kiosk; do
  if grep -q '^[A-Z][A-Za-z]*=.*network-online' "$extra/etc/systemd/system/infobildschirme-$dienst.service"; then
    fehler "$dienst wartet auf das Netz"
  fi
done
warten="$extra/etc/systemd/system/systemd-networkd-wait-online.service.d/eine-reicht.conf"
enthaelt "$warten" "ExecStart="
enthaelt "$warten" "ExecStart=/usr/lib/systemd/systemd-networkd-wait-online --any --timeout=30"
# Startbild bleibt bis zum Kiosk (0.135.2): plymouth-quit läuft erst nach ihm. Der Kiosk darf
# deshalb nie auf plymouth-quit warten (Zyklus). plymouth-quit bleibt an: Scheitert der Kiosk,
# beendet es das Startbild, und erst dann kommt die Notfall-Konsole auf tty9.
startbild_ende="$extra/etc/systemd/system/plymouth-quit.service.d/kiosk.conf"
grep -qx "After=infobildschirme-kiosk.service" "$startbild_ende" || fehler "Startbild endet vor dem Kiosk"
enthaelt "$startbild_ende" "ExecStart=-/usr/bin/plymouth quit --retain-splash"
enthaelt "$extra/etc/systemd/system/infobildschirme-kiosk.service" "ExecStartPre=-/usr/bin/plymouth quit --retain-splash"
if grep -Eq '^(After|Requires|Wants|BindsTo)=.*(plymouth-quit|multi-user\.target|graphical\.target)' "$extra/etc/systemd/system/infobildschirme-kiosk.service" "$extra/etc/systemd/system/infobildschirme-agent.service"; then
  fehler "Kiosk oder Agent wartet auf plymouth-quit (Zyklus)"
fi
for dienst in plymouth-quit plymouth-quit-wait; do
  test ! -e "$extra/etc/systemd/system/$dienst.service" || fehler "$dienst.service ersetzt oder abgeschaltet"
  if grep -rqs "^disable $dienst" "$extra/etc/systemd/system-preset"; then fehler "$dienst abgeschaltet"; fi
done
# Startbild: Thema vorhanden, ohne Logo kein logo.png.
test -f "$extra/usr/share/plymouth/themes/infobildschirme/infobildschirme.script" || fehler "Startbild-Thema fehlt"
enthaelt "$extra/usr/share/plymouth/themes/infobildschirme/infobildschirme.script" "Wird heruntergefahren"
enthaelt "$extra/etc/plymouth/plymouthd.conf" "Theme=infobildschirme"
test ! -e "$extra/usr/share/plymouth/themes/infobildschirme/logo.png" || fehler "logo.png ohne Logo"
test -x "$extra/usr/local/bin/infobildschirme-startstatus" || fehler "startstatus nicht ausführbar"
enthaelt "$extra/etc/sudoers.d/infobildschirme-it-admin" "%it-admin ALL=(ALL:ALL) NOPASSWD: ALL"
# DNS über systemd-resolved: ohne diesen Verweis fragen alle Programme 127.0.0.1:53 und nichts geht ins Netz.
test "$(readlink "$extra/etc/resolv.conf")" = "../run/systemd/resolve/stub-resolv.conf" || fehler "etc/resolv.conf zeigt nicht auf systemd-resolved"
[ "$(stat -c %a "$extra/etc/sudoers.d/infobildschirme-it-admin")" = 440 ] || fehler "sudoers nicht 0440"
if command -v visudo > /dev/null; then
  visudo -cqf "$extra/etc/sudoers.d/infobildschirme-it-admin" || fehler "sudoers ungültig"
fi

# 1b. Update-Paket (Spec 6.6): nur mit Wurzel-Zertifikat im Image; ohne --update kein Paket.
test ! -e "$tmp/update-aufruf" || fehler "Update-Paket ohne --update"
if sh "$tmp/repo/os-image/build.sh" 1.2.3 --update > /dev/null 2>&1; then fehler "--update ohne Wurzel-Zertifikat angenommen"; fi
mkdir -p "$tmp/repo/os-image/lokal/etc/infobildschirme"
wurzelpem="$tmp/repo/os-image/lokal/etc/infobildschirme/update-wurzel.pem"
printf -- '-----BEGIN PRIVATE KEY-----\nx\n-----END PRIVATE KEY-----\n-----BEGIN CERTIFICATE-----\nx\n-----END CERTIFICATE-----\n' > "$wurzelpem"
if sh "$tmp/repo/os-image/build.sh" 1.2.3 --update > /dev/null 2>&1; then fehler "Schlüssel als Wurzel-Zertifikat angenommen"; fi
printf -- '-----BEGIN CERTIFICATE-----\nx\n-----END CERTIFICATE-----\n' > "$wurzelpem"
chmod 0600 "$wurzelpem"
sh "$tmp/repo/os-image/build.sh" 1.2.3 --update > /dev/null
[ "$(cat "$tmp/update-aufruf")" = "infobildschirme-player_1.2.3.raw 1.2.3 infobildschirme-update_1.2.3" ] \
  || fehler "update-paket.sh falsch aufgerufen: $(cat "$tmp/update-aufruf")"
[ "$(stat -c %a "$extra/etc/infobildschirme/update-wurzel.pem")" = 644 ] || fehler "Wurzel-Zertifikat nicht lesbar"
rm -rf "$tmp/repo/os-image/lokal" "$tmp/update-aufruf"

# 1c. Agent-Paket (Spec 6.6): allein ohne mkosi, sonst zusätzlich; nichts aus lokal/, gleicher
# Stand ergibt dasselbe Paket.
rm -f "$tmp/mkosi-aufruf"
ap="$tmp/repo/os-image/infobildschirme-agent_1.2.3"
mkdir -p "$tmp/repo/os-image/lokal/usr/share/infobildschirme/player"
echo geheim > "$tmp/repo/os-image/lokal/usr/share/infobildschirme/player/lokal.txt"
sh "$tmp/repo/os-image/build.sh" 1.2.3 --agent > /dev/null
test ! -e "$tmp/mkosi-aufruf" || fehler "--agent allein baut ein Image"
[ "$(tar -tf "$ap.tar" | tr '\n' ' ')" = "inhalt.json agent.tar.gz " ] || fehler "Agent-Paket: $(tar -tf "$ap.tar")"
[ "$(tar -tzf "$ap/agent.tar.gz" | grep -v '/$' | tr '\n' ' ')" = "infobildschirme-agent player/index.html " ] \
  || fehler "agent.tar.gz: $(tar -tzf "$ap/agent.tar.gz")"
python3 - "$ap" "$quelle/dateien/usr/lib/infobildschirme/basis" <<'PY3'
import hashlib, json, os, sys
d, basis = sys.argv[1], int(open(sys.argv[2]).read())
i = json.load(open(os.path.join(d, "inhalt.json")))
roh = open(os.path.join(d, "agent.tar.gz"), "rb").read()
assert i == {"art": "infobildschirme-agent-update", "version": "1.2.3", "basis": basis,
             "paket": {"datei": "agent.tar.gz", "sha256": hashlib.sha256(roh).hexdigest(), "groesse": len(roh)}}, i
PY3
vorher="$(sha256sum < "$ap.tar")"
rm -rf "$tmp/repo/os-image/lokal"
sh "$tmp/repo/os-image/build.sh" 1.2.3 --agent --installer > /dev/null
test -e "$tmp/mkosi-aufruf" || fehler "--agent --installer baut kein Image"
[ "$(sha256sum < "$ap.tar")" = "$vorher" ] || fehler "Agent-Paket nicht reproduzierbar"
if sh "$quelle/agent-paket.sh" "$ap/fehlt" "$tmp/repo/apps/player-web/dist" 1.2.3 "$tmp/x" > /dev/null 2>&1; then fehler "Agent-Paket ohne Agent"; fi
rm -rf "$ap" "$ap.tar" "$tmp/mkosi-installer" "$tmp/repo/os-image/infobildschirme-installer_1.2.3.raw"

# update-paket.sh: aus einem kleinen GPT-Abbild (ESP mit Kernel-Paket, System A, B).
for p in sfdisk mformat mcopy zstd python3; do
  command -v "$p" > /dev/null || fehler "$p fehlt für den Test von update-paket.sh"
done
up="$tmp/update"
mkdir -p "$up"
truncate -s 20M "$up/player.raw"
printf 'label: gpt\nsize=4MiB, type=uefi, name=esp\nsize=4MiB, type=4f68bce3-e8cd-4db1-96e7-fbcaf984b709, name=infobildschirme-system-1.2.3\nsize=4MiB, type=4f68bce3-e8cd-4db1-96e7-fbcaf984b709, name=_empty\n' \
  | sfdisk -q "$up/player.raw"
truncate -s 4M "$up/esp.img"
MTOOLS_SKIP_CHECK=1 mformat -i "$up/esp.img" ::
MTOOLS_SKIP_CHECK=1 mmd -i "$up/esp.img" ::/EFI ::/EFI/Linux
echo kernel > "$up/k.efi"
MTOOLS_SKIP_CHECK=1 mcopy -i "$up/esp.img" "$up/k.efi" ::/EFI/Linux/infobildschirme-player_1.2.3.efi
dd if="$up/esp.img" of="$up/player.raw" bs=1M seek=1 conv=notrunc status=none
head -c 3000000 /dev/urandom > "$up/system"
dd if="$up/system" of="$up/player.raw" bs=1M seek=5 conv=notrunc status=none
sh "$quelle/update-paket.sh" "$up/player.raw" 1.2.3 "$up/paket" > /dev/null
[ "$(cat "$up/paket/kernel.efi")" = kernel ] || fehler "Kernel-Paket falsch"
erwartet="$(dd if="$up/player.raw" bs=1M skip=5 count=4 status=none | sha256sum | cut -d' ' -f1)"
[ "$(zstd -dcq "$up/paket/system.raw.zst" | sha256sum | cut -d' ' -f1)" = "$erwartet" ] || fehler "Systempartition falsch"
python3 - "$up/paket" "$erwartet" <<'PY2'
import hashlib, json, os, sys
d, erwartet = sys.argv[1], sys.argv[2]
i = json.load(open(os.path.join(d, "inhalt.json")))
s, k = i["system"], i["kernel"]
def sha(n): return hashlib.sha256(open(os.path.join(d, n), "rb").read()).hexdigest()
assert i["art"] == "infobildschirme-update" and i["version"] == "1.2.3", i
assert s["datei"] == "system.raw.zst" and s["sha256"] == sha("system.raw.zst"), s
assert s["groesse"] == os.path.getsize(os.path.join(d, "system.raw.zst")), s
assert s["entpackt_sha256"] == erwartet and s["entpackt_groesse"] == 4 << 20, s
assert k["datei"] == "kernel.efi" and k["sha256"] == sha("kernel.efi") and k["groesse"] == 7, k
PY2
test ! -e "$up/paket/update.json" || fehler "Paket darf beim Bau nicht signiert sein"
[ "$(tar -tf "$up/paket.tar" | tr '\n' ' ')" = "inhalt.json system.raw.zst kernel.efi " ] || fehler "tar-Paket: $(tar -tf "$up/paket.tar")"
tar -xOf "$up/paket.tar" kernel.efi | cmp -s - "$up/paket/kernel.efi" || fehler "tar-Paket: Kernel anders"
# Mit Secure-Boot-Zertifikat (0.126.0): secure-boot.pem im Paket, nur das Zertifikat, nicht im
# signierten Inhalt. Auch aus einer Datei mit Schlüssel kommt nur das Zertifikat mit.
if command -v openssl > /dev/null; then
  openssl req -new -x509 -newkey rsa:2048 -nodes -days 30 -subj "/CN=Test Secure Boot/" \
    -keyout "$up/sb.pem" -out "$up/sb.crt" 2> /dev/null
  cat "$up/sb.crt" >> "$up/sb.pem"
  SB_ZERTIFIKAT="$up/sb.pem" sh "$quelle/update-paket.sh" "$up/player.raw" 1.2.3 "$up/paket" > /dev/null
  [ "$(tar -tf "$up/paket.tar" | tr '\n' ' ')" = "inhalt.json system.raw.zst kernel.efi secure-boot.pem " ] || fehler "tar-Paket mit Zertifikat: $(tar -tf "$up/paket.tar")"
  fehlt "$up/paket/secure-boot.pem" "PRIVATE KEY"
  [ "$(openssl x509 -in "$up/paket/secure-boot.pem" -noout -fingerprint -sha256)" = "$(openssl x509 -in "$up/sb.crt" -noout -fingerprint -sha256)" ] || fehler "secure-boot.pem ist ein anderes Zertifikat"
  fehlt "$up/paket/inhalt.json" "secure"
  if SB_ZERTIFIKAT="$up/k.efi" sh "$quelle/update-paket.sh" "$up/player.raw" 1.2.3 "$up/paket" > /dev/null 2>&1; then fehler "Kein Zertifikat angenommen"; fi
  sh "$quelle/update-paket.sh" "$up/player.raw" 1.2.3 "$up/paket" > /dev/null
fi
# shellcheck disable=SC2016 # Text im Skript
enthaelt "$quelle/build.sh" 'SB_ZERTIFIKAT="$sb_zertifikat" sh ./update-paket.sh'
# uki-pruefen.sh: genau ein Kernel-Paket in der Startpartition.
sh "$quelle/uki-pruefen.sh" "$up/player.raw" | grep -q "infobildschirme-player_1.2.3.efi" || fehler "uki-pruefen.sh: Kernel-Paket nicht erkannt"
# Zwei Kernel-Pakete: nicht eindeutig.
MTOOLS_SKIP_CHECK=1 mcopy -i "$up/esp.img" "$up/k.efi" ::/EFI/Linux/alt.efi
dd if="$up/esp.img" of="$up/player.raw" bs=1M seek=1 conv=notrunc status=none
if sh "$quelle/update-paket.sh" "$up/player.raw" 1.2.3 "$up/paket" > /dev/null 2>&1; then fehler "zwei Kernel-Pakete angenommen"; fi
if sh "$quelle/update-paket.sh" "$up/player.raw" 9.9.9 "$up/paket" > /dev/null 2>&1; then fehler "fremde Version angenommen"; fi
if sh "$quelle/uki-pruefen.sh" "$up/player.raw" > /dev/null 2>&1; then fehler "uki-pruefen.sh: zwei Kernel-Pakete angenommen"; fi
# Ohne Kernel-Paket (z. B. fehlender UEFI-Stub): Abbruch mit Inhalt der Startpartition.
truncate -s 4M "$up/leer.img"
MTOOLS_SKIP_CHECK=1 mformat -i "$up/leer.img" ::
dd if="$up/leer.img" of="$up/player.raw" bs=1M seek=1 conv=notrunc status=none
if sh "$quelle/uki-pruefen.sh" "$up/player.raw" > /dev/null 2> "$up/uki-fehler"; then fehler "uki-pruefen.sh: Image ohne Kernel-Paket angenommen"; fi
enthaelt "$up/uki-fehler" "nicht genau ein Kernel-Paket (UKI)"

# Einspielen (agent update-einspielen): eigener Dienst als root, startet nach Erfolg neu.
us="$quelle/dateien/etc/systemd/system/infobildschirme-update.service"
enthaelt "$us" "ExecStart=/usr/local/bin/infobildschirme-agent update-einspielen /var/lib/infobildschirme-update"
enthaelt "$us" "SuccessAction=reboot"
fehlt "$us" "[Install]"
enthaelt "$quelle/dateien/usr/lib/tmpfiles.d/infobildschirme.conf" "d /var/lib/infobildschirme-update 0700 infobildschirme-agent"
enthaelt "$quelle/mkosi.conf" "    zstd"
enthaelt "$quelle/mkosi.conf" "    fdisk"
enthaelt "$quelle/mkosi.conf" "    firmware-intel-graphics"
enthaelt "$quelle/mkosi.conf" "    firmware-mediatek"
enthaelt "$quelle/container/Dockerfile" "mtools"
# Zwischenspeicher im Container: inkrementell, höchstens 7 Tage alt, --frisch verwirft ihn.
enthaelt "$quelle/container/bauen.sh" "--incremental=yes"
enthaelt "$quelle/container/bauen.sh" "--package-cache-dir=/cache/pakete"
enthaelt "$quelle/container/bauen.sh" "-mtime +6"
enthaelt "$quelle/container/bauen.sh" "--frisch) frisch=1; continue"
# Verteilung (Schritt 4): Der Agent lädt in seinen Ordner und darf nur diesen Dienst starten.
enthaelt "$quelle/dateien/etc/systemd/system/infobildschirme-agent.service" "/var/lib/infobildschirme-update"
regeln="$quelle/dateien/etc/polkit-1/rules.d/50-infobildschirme.rules"
enthaelt "$regeln" 'action.lookup("unit") === "infobildschirme-update.service"'
[ "$(grep -c 'action.lookup("verb") === "start"' "$regeln")" = 4 ] || fehler "polkit: start nur für Update-, Agent-Update-, Screenshot- und SMART-Dienst"
enthaelt "$regeln" 'action.lookup("unit") === "infobildschirme-screenshot.service"'
# Agent-Updates ohne Betriebssystem (Spec 6.6): Wahl der Version als root vor jedem Start, ein
# Fehler dabei hält den Agent nicht auf; Ablage nur für root; Root-Dienste nur aus dem Image.
ad="$quelle/dateien/etc/systemd/system/infobildschirme-agent.service"
enthaelt "$ad" "ExecStartPre=-+/usr/local/bin/infobildschirme-agent agent-waehlen"
enthaelt "$ad" "ExecStart=/usr/local/bin/infobildschirme-agent start"
fehlt "$ad" "infobildschirme-agentpaket"
enthaelt "$regeln" 'action.lookup("unit") === "infobildschirme-agent-einspielen.service"'
for d in einspielen bestaetigen; do
  dienst="$quelle/dateien/etc/systemd/system/infobildschirme-agent-$d.service"
  enthaelt "$dienst" "ExecStart=/usr/local/bin/infobildschirme-agent agent-$d"
  enthaelt "$dienst" "ReadWritePaths=/var/lib/infobildschirme-agentpaket"
  enthaelt "$dienst" "PrivateNetwork=yes"
done
fehlt "$quelle/dateien/etc/systemd/system/infobildschirme-agent-einspielen.service" "[Install]"
enthaelt "$quelle/dateien/etc/systemd/system-preset/50-infobildschirme.preset" "enable infobildschirme-agent-bestaetigen.service"
enthaelt "$quelle/dateien/usr/lib/tmpfiles.d/infobildschirme.conf" "d /var/lib/infobildschirme-agentpaket 0755 root root -"
grep -qE '^[1-9][0-9]*$' "$quelle/dateien/usr/lib/infobildschirme/basis" || fehler "basis: keine Zahl"
if grep -rn '/run/infobildschirme-agentpaket' "$quelle/dateien/etc/systemd"; then fehler "Dienst startet ein Programm aus einem Agent-Paket"; fi
# Diagnose (Spec 6.3): Bildschirmfoto als Kiosk-Benutzer, Logs über die Journal-Gruppe.
bild="$quelle/dateien/etc/systemd/system/infobildschirme-screenshot.service"
enthaelt "$bild" "User=kiosk"
enthaelt "$bild" "RuntimeDirectory=infobildschirme-bild"
enthaelt "$bild" "PrivateNetwork=yes"
enthaelt "$quelle/dateien/etc/systemd/system/infobildschirme-agent.service" "SupplementaryGroups=systemd-journal"
# CEC-Anmeldung mit dem Gerät aus agent.env, nicht fest /dev/cec0
fehlt "$quelle/dateien/etc/systemd/system/infobildschirme-agent.service" "/dev/cec0"
# shellcheck disable=SC2016 # gesucht wird der Text mit $$ (systemd gibt $ an die Shell)
enthaelt "$quelle/dateien/etc/systemd/system/infobildschirme-agent.service" 'cec-ctl -d "$$d" --playback'
enthaelt "$quelle/mkosi.conf" "    grim"
# SMART-Bericht (0.71.0): root ohne Netz, nur Rohzugriff; der Agent darf ihn nur starten.
enthaelt "$regeln" 'action.lookup("unit") === "infobildschirme-smart.service"'
smartdienst="$quelle/dateien/etc/systemd/system/infobildschirme-smart.service"
enthaelt "$smartdienst" "PrivateNetwork=yes"
enthaelt "$smartdienst" "CapabilityBoundingSet=CAP_SYS_RAWIO CAP_SYS_ADMIN"
enthaelt "$smartdienst" "RuntimeDirectory=infobildschirme-smart"
enthaelt "$quelle/mkosi.conf" "    smartmontools"
enthaelt "$quelle/mkosi.conf" "    iw"
enthaelt "$quelle/dateien/etc/infobildschirme/agent.env" "INFOBILDSCHIRME_UPDATE_SOFORT=0"

# 2. Mit lokalen Einstellungen und VPN-Client.
lokal="$tmp/repo/os-image/lokal"
mkdir -p "$lokal/etc/infobildschirme" "$lokal/etc/apt/sources.list.d" "$lokal/usr/share/keyrings" \
  "$lokal/var/lib/infobildschirme-vpn"
echo 'INFOBILDSCHIRME_SERVER_URL=https://signage.example.com' > "$lokal/etc/infobildschirme/agent.env"
echo '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"/>' > "$lokal/etc/infobildschirme/logo.svg"
echo 'Types: deb' > "$lokal/etc/apt/sources.list.d/vpn.sources"
echo 'schluessel' > "$lokal/usr/share/keyrings/vpn.gpg"
printf '#!/bin/sh\nexit 0\n' > "$lokal/var/lib/infobildschirme-vpn/anmelden"
echo 'geheim' > "$lokal/var/lib/infobildschirme-vpn/schluessel"
chmod 0644 "$lokal/var/lib/infobildschirme-vpn/schluessel"
cat > "$lokal/bau.conf" <<'CONF'
VPN_PAKETE="vpn-client vpn-zusatz"
VPN_DIENSTE="vpn-client.service"
VPN_SCHNITTSTELLE="vpn0"
VPN_UDP_PORT="51820"
VPN_SERVER="https://vpn.example.com"
VPN_STATUS="vpn-client status --json"
CONF
# Mit VPN-Client ohne BEHALTEN bricht der Bau ab (Identität im Image, Stick übernähme nichts).
if sh "$tmp/repo/os-image/build.sh" 1.2.3 > /dev/null 2> "$tmp/fehler"; then fehler "VPN ohne BEHALTEN angenommen"; fi
enthaelt "$tmp/fehler" "BEHALTEN leer"
echo 'BEHALTEN="lib/vpn-client"' >> "$lokal/bau.conf"
sh "$tmp/repo/os-image/build.sh" 1.2.3 > /dev/null
enthaelt "$extra/usr/lib/infobildschirme/geraetedaten" "lib/vpn-client"
enthaelt "$extra/etc/infobildschirme/agent.env" "https://signage.example.com"
test -f "$extra/usr/share/plymouth/themes/infobildschirme/logo.png" || fehler "logo.png für das Startbild fehlt"
test ! -e "$extra/bau.conf" || fehler "bau.conf darf nicht ins Image"
enthaelt "$tmp/mkosi-aufruf" "--package=vpn-client --package=vpn-zusatz"
enthaelt "$tmp/mkosi-aufruf" "--sandbox-tree=$tmp/repo/os-image/build/sandbox"
test -f "$tmp/repo/os-image/build/sandbox/etc/apt/sources.list.d/vpn.sources" || fehler "Paketquelle fehlt in der Sandbox"
test -f "$tmp/repo/os-image/build/sandbox/usr/share/keyrings/vpn.gpg" || fehler "Schlüsselbund fehlt in der Sandbox"
enthaelt "$extra/etc/systemd/system-preset/40-infobildschirme-vpn.preset" "enable vpn-client.service"
enthaelt "$extra/etc/systemd/system/infobildschirme-vpn-anmelden.service.d/dienste.conf" "After=vpn-client.service"
enthaelt "$extra/etc/nftables.conf" 'iifname "vpn0" tcp dport 22 accept'
enthaelt "$extra/etc/infobildschirme/vpn.env" "INFOBILDSCHIRME_VPN_DIENSTE=vpn-client.service"
enthaelt "$extra/etc/infobildschirme/vpn.env" "INFOBILDSCHIRME_VPN_SCHNITTSTELLE=vpn0"
enthaelt "$extra/etc/infobildschirme/vpn.env" "INFOBILDSCHIRME_VPN_SERVER=https://vpn.example.com"
# Weg zum Server (direkt oder über Relay) für die Geräte-Info (0.134.0)
enthaelt "$extra/etc/infobildschirme/vpn.env" "INFOBILDSCHIRME_VPN_STATUS=vpn-client status --json"
enthaelt "$extra/etc/systemd/system-preset/40-infobildschirme-vpn.preset" "enable infobildschirme-vpn-weg.service"
enthaelt "$extra/etc/systemd/system/infobildschirme-vpn-weg.service" "ExecStart=/usr/local/bin/infobildschirme-agent vpn-weg"
weg_datei="$(sed -n 's/^RuntimeDirectory=//p' "$extra/etc/systemd/system/infobildschirme-vpn-weg.service")"
enthaelt "$quelle/../agent/internal/vpnweg/vpnweg.go" "\"/run/$weg_datei/weg\""
enthaelt "$extra/etc/nftables.conf" "udp dport 51820 accept"
fehlt "$extra/etc/nftables.conf" "# VPN-REGELN"
# Syntax prüfen, wo nft ohne Rechte-Fehler läuft.
if command -v nft > /dev/null && nft -c -f "$quelle/dateien/etc/nftables.conf" 2> /dev/null; then
  nft -c -f "$extra/etc/nftables.conf" || fehler "nftables.conf mit VPN-Regeln ungültig"
fi
[ "$(stat -c %a "$extra/var/lib/infobildschirme-vpn")" = 700 ] || fehler "Verzeichnis nicht 0700"
[ "$(stat -c %a "$extra/var/lib/infobildschirme-vpn/schluessel")" = 600 ] || fehler "Schlüssel nicht 0600"
[ "$(stat -c %a "$extra/var/lib/infobildschirme-vpn/anmelden")" = 700 ] || fehler "Skript nicht 0700"

# Wartungspasswort nur als Hash, auf der Kommandozeile von mkosi (geht RootPassword=!locked vor).
cp "$lokal/bau.conf" "$tmp/bau.conf.vorher"
# shellcheck disable=SC2016 # der Hash enthält $ und steht wie in bau.conf in einfachen Anführungszeichen
echo 'WARTUNG_PASSWORT_HASH='"'"'$y$j9T$abc./DEF$ghi/JKL.mno'"'" >> "$lokal/bau.conf"
sh "$tmp/repo/os-image/build.sh" 1.2.3 > /dev/null
# shellcheck disable=SC2016
enthaelt "$tmp/mkosi-aufruf" '--root-password=hashed:$y$j9T$abc./DEF$ghi/JKL.mno'
fehlt "$extra/etc/infobildschirme/agent.env" "WARTUNG"
echo 'WARTUNG_PASSWORT_HASH="geheim123"' >> "$lokal/bau.conf"
if sh "$tmp/repo/os-image/build.sh" 1.2.3 > /dev/null 2> "$tmp/fehler"; then fehler "Klartext-Passwort angenommen"; fi
enthaelt "$tmp/fehler" "kein Passwort"
# shellcheck disable=SC2016
echo 'WARTUNG_PASSWORT_HASH='"'"'$6$abc;reboot'"'" >> "$lokal/bau.conf"
if sh "$tmp/repo/os-image/build.sh" 1.2.3 > /dev/null 2>&1; then fehler "Hash mit Sonderzeichen angenommen"; fi
cp "$tmp/bau.conf.vorher" "$lokal/bau.conf"

# 3. Ungültige Werte brechen ab.
echo 'VPN_SCHNITTSTELLE="vpn0; drop"' > "$lokal/bau.conf"
if sh "$tmp/repo/os-image/build.sh" 1.2.3 > /dev/null 2>&1; then fehler "ungültige Schnittstelle angenommen"; fi
echo 'VPN_DIENSTE="vpn.service;reboot"' > "$lokal/bau.conf"
if sh "$tmp/repo/os-image/build.sh" 1.2.3 > /dev/null 2>&1; then fehler "ungültiger Dienst angenommen"; fi
echo 'VPN_SERVER="vpn.example.com"' > "$lokal/bau.conf"
if sh "$tmp/repo/os-image/build.sh" 1.2.3 > /dev/null 2>&1; then fehler "VPN_SERVER ohne https:// angenommen"; fi
echo 'VPN_SERVER="https://vpn.example.com/;reboot"' > "$lokal/bau.conf"
if sh "$tmp/repo/os-image/build.sh" 1.2.3 > /dev/null 2>&1; then fehler "VPN_SERVER mit Sonderzeichen angenommen"; fi
printf 'VPN_SCHNITTSTELLE="vpn0"\nVPN_STATUS="vpn-client status; reboot"\n' > "$lokal/bau.conf"
if sh "$tmp/repo/os-image/build.sh" 1.2.3 > /dev/null 2>&1; then fehler "VPN_STATUS mit Sonderzeichen angenommen"; fi
echo 'VPN_STATUS="vpn-client status --json"' > "$lokal/bau.conf"
if sh "$tmp/repo/os-image/build.sh" 1.2.3 > /dev/null 2>&1; then fehler "VPN_STATUS ohne VPN_SCHNITTSTELLE angenommen"; fi
echo 'VPN_DIENSTE="vpn-ohne-endung"' > "$lokal/bau.conf"
if sh "$tmp/repo/os-image/build.sh" 1.2.3 > /dev/null 2>&1; then fehler "Dienst ohne Endung angenommen"; fi
echo 'VPN_SCHNITTSTELLE="vpn0"' > "$lokal/bau.conf"
grep -v 'VPN-REGELN' "$quelle/dateien/etc/nftables.conf" > "$lokal/etc/nftables.conf"
if sh "$tmp/repo/os-image/build.sh" 1.2.3 > /dev/null 2>&1; then fehler "nftables.conf ohne Markierung angenommen"; fi
rm -f "$lokal/etc/nftables.conf"

# WLAN mit WPA2-Passwort: abgeleiteter Schlüssel (Prüfwert aus IEEE 802.11i), Passwort nicht im Image.
printf 'WLAN_SSID="IEEE"\nWLAN_PASSWORT="password"\n' > "$lokal/bau.conf"
sh "$tmp/repo/os-image/build.sh" 1.2.3 > /dev/null
psk="$extra/var/lib/iwd/IEEE.psk"
enthaelt "$psk" "PreSharedKey=f42c6fc52df0ebef9ebb4b90b38a5f902e83fe1b135a70e23aed762e9710a12e"
enthaelt "$psk" "AutoConnect=true"
fehlt "$psk" "password"
if grep -rqF "password" "$extra/etc" "$extra/var"; then fehler "WLAN-Passwort im Image"; fi
[ "$(stat -c %a "$psk")" = 600 ] || fehler "WLAN-Schlüssel nicht 0600"
[ "$(stat -c %a "$extra/var/lib/iwd")" = 700 ] || fehler "/var/lib/iwd nicht 0700"
enthaelt "$extra/etc/systemd/system-preset/41-infobildschirme-wlan.preset" "enable iwd.service"
enthaelt "$extra/etc/infobildschirme/wlan.env" 'INFOBILDSCHIRME_WLAN_SSID="IEEE"'
enthaelt "$tmp/mkosi-aufruf" "--package=iwd"
enthaelt "$tmp/mkosi-aufruf" "--package=wireless-regdb"
# Dateiname wie iwd ihn sucht: SSID selbst bei einfachen Zeichen (auch Leerzeichen),
# sonst „=“ und hex (z. B. mit Punkt oder Plus).
printf 'WLAN_SSID="Test A_1-x"\nWLAN_PASSWORT="geheim-geheim"\n' > "$lokal/bau.conf"
sh "$tmp/repo/os-image/build.sh" 1.2.3 > /dev/null
test -f "$extra/var/lib/iwd/Test A_1-x.psk" || fehler "einfache SSID: Dateiname nicht die SSID"
test "$(find "$extra/var/lib/iwd" -name '=*' | wc -l)" = 0 || fehler "einfache SSID zusätzlich in hex"
printf 'WLAN_SSID="Netz.A+"\nWLAN_PASSWORT="geheim-geheim"\n' > "$lokal/bau.conf"
sh "$tmp/repo/os-image/build.sh" 1.2.3 > /dev/null
test -f "$extra/var/lib/iwd/=4e65747a2e412b.psk" || fehler "SSID mit Punkt/Plus: Dateiname nicht in hex"
for falsch in 'WLAN_SSID="IEEE"|WLAN_PASSWORT="kurz"' 'WLAN_SSID=""|WLAN_PASSWORT="password1"' \
  "WLAN_SSID='a\"b'|WLAN_PASSWORT=\"password1\"" 'WLAN_SSID="IEEE"|WLAN_PASSWORT="pässword1"' \
  'WLAN_SSID="123456789012345678901234567890123"|WLAN_PASSWORT="password1"'; do
  printf '%s\n' "$falsch" | tr '|' '\n' > "$lokal/bau.conf"
  if sh "$tmp/repo/os-image/build.sh" 1.2.3 > /dev/null 2>&1; then fehler "WLAN angenommen: $falsch"; fi
done
rm -f "$lokal/bau.conf"

# Rechnername aus der MAC: erste kabelgebundene Karte, nicht lo, VPN oder WLAN.
sys="$tmp/sys"
mkdir -p "$sys/lo" "$sys/vpn0" "$sys/enp2s0/device" "$sys/eno1/device" "$sys/wlan0/device" "$sys/wlan0/wireless"
for k in lo vpn0 enp2s0 eno1 wlan0; do echo 1 > "$sys/$k/type"; done
echo 00:00:00:00:00:00 > "$sys/lo/address"
echo 02:aa:bb:cc:dd:ee > "$sys/vpn0/address"
echo AA:BB:CC:DD:1F:3E > "$sys/eno1/address"
echo 11:22:33:44:55:66 > "$sys/enp2s0/address"
echo 77:88:99:aa:bb:cc > "$sys/wlan0/address"
INFOBILDSCHIRME_NETZ_SYS="$sys" INFOBILDSCHIRME_HOSTNAME_ZIEL="$tmp/hostname" \
  sh "$quelle/dateien/usr/local/bin/infobildschirme-hostname" > /dev/null
[ "$(cat "$tmp/hostname")" = player-1f3e ] || fehler "Rechnername falsch: $(cat "$tmp/hostname")"
rm -rf "$sys/eno1" "$sys/enp2s0" "$tmp/hostname"
INFOBILDSCHIRME_NETZ_SYS="$sys" INFOBILDSCHIRME_HOSTNAME_ZIEL="$tmp/hostname" INFOBILDSCHIRME_HOSTNAME_VERSUCHE=1 \
  sh "$quelle/dateien/usr/local/bin/infobildschirme-hostname" > /dev/null 2>&1 || fehler "ohne Karte darf es nicht scheitern"
test ! -e "$tmp/hostname" || fehler "ohne kabelgebundene Karte darf kein Name gesetzt werden"
# Chromium: Übersetzung über Richtlinie aus
enthaelt "$extra/etc/chromium/policies/managed/infobildschirme.json" '"TranslateEnabled": false'
enthaelt "$extra/etc/chromium/policies/managed/infobildschirme.json" '"DeveloperToolsAvailability": 2'
enthaelt "$extra/etc/systemd/system/infobildschirme-agent.service" "AF_NETLINK"
# Früh startende Dienste mit privatem /var/tmp warten auf die Datenpartition (sonst 226/NAMESPACE).
for dienst in systemd-resolved systemd-timesyncd; do
  enthaelt "$extra/etc/systemd/system/$dienst.service.d/infobildschirme-var.conf" "RequiresMountsFor=/var/tmp"
done
enthaelt "$quelle/repart/10-system-a.conf" "GrowFileSystem=no"
# Deutsches Tastaturlayout: Konsole, Kiosk, Prüfung beim Bau
# /etc/vconsole.conf ist Debians Verweis auf /etc/default/keyboard: nicht in dateien/ (das Kopieren
# scheitert am Verweis) und nicht ersetzen (ein späterer Bauschritt legt ihn wieder an), sondern
# das Ziel mitbringen.
test ! -e "$extra/etc/vconsole.conf" && test ! -L "$extra/etc/vconsole.conf" || fehler "vconsole.conf gehört nicht in dateien/ (Bau scheitert am Verweis)"
fehlt "$quelle/mkosi.postinst.chroot" "rm -f /etc/vconsole.conf"
enthaelt "$extra/etc/default/keyboard" 'KEYMAP="de-latin1-nodeadkeys"'
enthaelt "$extra/etc/default/keyboard" 'XKBLAYOUT="de"'
enthaelt "$extra/etc/systemd/system/infobildschirme-kiosk.service" "XKB_DEFAULT_LAYOUT=de"
enthaelt "$quelle/mkosi.conf" "console-data"
test -x "$quelle/mkosi.postinst.chroot" || fehler "mkosi.postinst.chroot fehlt oder ist nicht ausführbar"
enthaelt "$quelle/mkosi.postinst.chroot" "de-latin1-nodeadkeys"

# VPN-Anmeldung: Fehlerzeile für die Geräte-Info nur aus vpn-fehler.conf, nie die Rohausgabe.
anm="$quelle/dateien/usr/local/bin/infobildschirme-vpn-anmelden"
lauf="$tmp/vpn-lauf"
skript="$tmp/vpn-skript"
anmelden() {
  INFOBILDSCHIRME_VPN_SKRIPT="$skript" INFOBILDSCHIRME_VPN_LAUF="$lauf" \
    INFOBILDSCHIRME_VPN_FEHLER_MUSTER="$quelle/dateien/etc/infobildschirme/vpn-fehler.conf" sh "$anm"
}
printf '#!/bin/sh\necho "Error: login failed: invalid setup key geheim123"\nexit 1\n' > "$skript"
chmod 0700 "$skript"
if anmelden > "$tmp/journal" 2>&1; then fehler "fehlgeschlagene Anmeldung meldet Erfolg"; fi
enthaelt "$tmp/journal" "invalid setup key"
[ "$(cat "$lauf/fehler")" = "Anmeldedaten ungültig oder abgelaufen" ] || fehler "Fehlerzeile: $(cat "$lauf/fehler")"
fehlt "$lauf/fehler" "geheim123"
[ "$(stat -c %a "$lauf/fehler")" = 644 ] || fehler "Fehlerzeile nicht lesbar für den Agenten"
[ "$(find "$lauf" -name 'ausgabe.*' | wc -l)" = 0 ] || fehler "Rohausgabe liegt noch herum"
printf '#!/bin/sh\necho "dial tcp 203.0.113.10:443: i/o timeout"\nexit 1\n' > "$skript"
anmelden > /dev/null 2>&1 || true
[ "$(cat "$lauf/fehler")" = "VPN-Server antwortet nicht (Firewall prüfen)" ] || fehler "Zeitüberschreitung: $(cat "$lauf/fehler")"
printf '#!/bin/sh\necho "etwas ganz anderes"\nexit 7\n' > "$skript"
anmelden > /dev/null 2>&1 || true
[ "$(cat "$lauf/fehler")" = "unbekannter Fehler (Code 7) – Details im Journal" ] || fehler "unbekannt: $(cat "$lauf/fehler")"
printf '#!/bin/sh\necho verbunden\n' > "$skript"
anmelden > /dev/null 2>&1 || fehler "erfolgreiche Anmeldung meldet Fehler"
test ! -e "$lauf/fehler" || fehler "Fehlerzeile nach Erfolg nicht gelöscht"
enthaelt "$extra/etc/systemd/system/infobildschirme-vpn-anmelden.service" "ExecStart=/usr/local/bin/infobildschirme-vpn-anmelden"

# Installations-Stick: nur mit --installer, Player-Image gepackt mit Prüfsumme.
test ! -e "$tmp/mkosi-installer" || fehler "Installations-Stick ohne --installer gebaut"
if sh "$tmp/repo/os-image/build.sh" 1.2.3 --gibtsnicht > /dev/null 2>&1; then fehler "unbekannte Option angenommen"; fi
rm -rf "$tmp/repo/os-image/lokal"
sh "$tmp/repo/os-image/build.sh" --installer 1.2.4 > /dev/null
grep -qx "infobildschirme-installer_1.2.4.raw" "$tmp/uki-aufruf" || fehler "Stick: uki-pruefen.sh nicht aufgerufen"
enthaelt "$tmp/mkosi-installer" "--image-version 1.2.4"
test -f "$tmp/repo/os-image/infobildschirme-installer_1.2.4.raw" || fehler "Installations-Stick nicht mit Version abgelegt"
test -f "$tmp/repo/os-image/infobildschirme-player_1.2.4.raw" || fehler "Player-Image fehlt neben dem Stick"
test ! -e "$tmp/repo/os-image/build/installer-extra" || fehler "Extra-Baum des Sticks (mit Geheimnissen) liegt noch herum"
ib="$tmp/installer-baum"
id="$ib/usr/share/infobildschirme-installer"
[ "$(zstd -dc "$id/player.raw.zst")" = player-image ] || fehler "gepacktes Image falsch"
[ "$(cat "$id/player.sha256")" = "$(printf player-image | sha256sum | cut -d' ' -f1)" ] || fehler "Prüfsumme falsch"
[ "$(cat "$id/player.groesse")" = 12 ] || fehler "Größe falsch"
[ "$(cat "$id/version")" = 1.2.4 ] || fehler "Version falsch"
[ "$(stat -c %a "$id")" = 700 ] && [ "$(stat -c %a "$id/player.raw.zst")" = 600 ] || fehler "Rechte der Image-Daten"
test -x "$ib/usr/local/bin/infobildschirme-installieren" || fehler "Assistent fehlt oder nicht ausführbar"
enthaelt "$ib/etc/systemd/system-preset/10-infobildschirme-installer.preset" "enable infobildschirme-installieren.service"
enthaelt "$ib/etc/systemd/system/infobildschirme-installieren.service" "Conflicts=getty@tty1.service"
enthaelt "$quelle/installer/mkosi.conf" "usb-storage"
enthaelt "$quelle/installer/mkosi.conf" "zstd"
enthaelt "$quelle/container/Dockerfile" "zstd"

# Assistent des Sticks: findet nur eingebaute Datenträger, schreibt erst nach JA, prüft.
inst="$quelle/installer/dateien/usr/local/bin/infobildschirme-installieren"
sb="$tmp/sys"
mkdir -p "$sb/block" "$sb/geraete/pci/mmc0" "$sb/geraete/pci/usb1/1-1" "$tmp/dev" "$tmp/daten"
geraet() { # Name Ort Sektoren Modell-Datei Modell
  mkdir -p "$sb/geraete/$2/$1/device"
  echo "$3" > "$sb/geraete/$2/$1/size"
  echo 0 > "$sb/geraete/$2/$1/ro"
  echo "$5" > "$sb/geraete/$2/$1/device/$4"
  ln -sfn "../geraete/$2/$1" "$sb/block/$1"
}
geraet mmcblk0 pci/mmc0 128 name "DA4064"
geraet mmcblk0boot0 pci/mmc0 8 name "DA4064"
geraet sda pci/usb1/1-1 4096 model "USB Stick"
geraet loop0 virtual 4096 model "-"
head -c 40000 /dev/urandom > "$tmp/bild.raw"
zstd -q -o "$tmp/daten/player.raw.zst" "$tmp/bild.raw"
sha256sum "$tmp/bild.raw" | cut -d' ' -f1 > "$tmp/daten/player.sha256"
stat -c %s "$tmp/bild.raw" > "$tmp/daten/player.groesse"
echo 1.2.4 > "$tmp/daten/version"
assistent() {
  INSTALLER_DATEN="$tmp/daten" INSTALLER_BLOCK_SYS="$sb/block" INSTALLER_DEV="$tmp/dev" \
    INSTALLER_CACHE_LEEREN="$tmp/cache" INSTALLER_AUSSCHALTEN="touch $tmp/aus" INSTALLER_WARTEN=0 \
    sh "$inst" > "$tmp/bildschirm" 2>&1
}
neues_ziel() { rm -f "$tmp/aus"; head -c 65536 /dev/zero > "$tmp/dev/mmcblk0"; }
# Ohne JA: nichts geschrieben
neues_ziel
if printf 'ja\n\n' | assistent; then fehler "ohne JA kein Erfolg"; fi
enthaelt "$tmp/bildschirm" "Ziel: $tmp/dev/mmcblk0 - 0,0 GB - DA4064"
[ "$(head -c 40000 "$tmp/dev/mmcblk0" | tr -d '\0' | wc -c)" = 0 ] || fehler "ohne JA geschrieben"
test -e "$tmp/aus" || fehler "schaltet nach Abbruch nicht aus"
fehlt "$tmp/bildschirm" "sda"
fehlt "$tmp/bildschirm" "boot0"
# Mit JA: geschrieben und geprüft
neues_ziel
printf 'JA\n\n' | assistent || fehler "Schreiben gescheitert: $(cat "$tmp/bildschirm")"
cmp -s -n 40000 "$tmp/bild.raw" "$tmp/dev/mmcblk0" || fehler "Image nicht geschrieben"
enthaelt "$tmp/bildschirm" "geschrieben und geprüft"
enthaelt "$tmp/cache" "3"
# Falsche Prüfsumme: Fehler
neues_ziel
echo 0000 > "$tmp/daten/player.sha256"
if printf 'JA\n\n' | assistent; then fehler "falsche Prüfsumme nicht erkannt"; fi
enthaelt "$tmp/bildschirm" "Prüfsumme stimmt nicht"
sha256sum "$tmp/bild.raw" | cut -d' ' -f1 > "$tmp/daten/player.sha256"
# Ziel zu klein
neues_ziel
echo 64 > "$sb/geraete/pci/mmc0/mmcblk0/size"
if printf 'JA\n\n' | assistent; then fehler "zu kleines Ziel angenommen"; fi
enthaelt "$tmp/bildschirm" "kleiner als das Image"
echo 128 > "$sb/geraete/pci/mmc0/mmcblk0/size"
# Zwei eingebaute Datenträger: Auswahl per Nummer
geraet nvme0n1 pci/nvme0 256 model "SSD X"
head -c 131072 /dev/zero > "$tmp/dev/nvme0n1"
neues_ziel
printf '2\nJA\n\n' | assistent || fehler "Auswahl gescheitert: $(cat "$tmp/bildschirm")"
cmp -s -n 40000 "$tmp/bild.raw" "$tmp/dev/nvme0n1" || fehler "nicht auf das gewählte Ziel geschrieben"
[ "$(head -c 40000 "$tmp/dev/mmcblk0" | tr -d '\0' | wc -c)" = 0 ] || fehler "falsches Ziel beschrieben"
if printf '7\n\n' | assistent; then fehler "ungültige Nummer angenommen"; fi
rm "$sb/block/nvme0n1"
# Kein eingebauter Datenträger (nur USB): Fehler, nichts geschrieben
rm "$sb/block/mmcblk0"
if printf 'JA\n\n' | assistent; then fehler "ohne eingebauten Datenträger kein Erfolg"; fi
enthaelt "$tmp/bildschirm" "Kein eingebauter Datenträger"
# Image fehlt auf dem Stick
rm "$tmp/daten/player.raw.zst"
if printf '\n' | assistent; then fehler "ohne Image kein Erfolg"; fi
enthaelt "$tmp/bildschirm" "Player-Image fehlt"

# „Gerät behalten“: Identität aus der alten Datenpartition in die neue übernehmen.
bh="$tmp/behalten"
mkdir -p "$bh/bin" "$bh/daten"
cp "$tmp/daten/player.sha256" "$tmp/daten/player.groesse" "$tmp/daten/version" "$bh/daten/"
zstd -q -o "$bh/daten/player.raw.zst" "$tmp/bild.raw"
printf 'lib/vpn-client\n' > "$bh/daten/behalten"
# mount/umount/partx-Platzhalter: eine „Partition“ ist das Verzeichnis <gerät>.d
cat > "$bh/bin/mount" << STUB
#!/bin/sh
if [ "\$2" = rw ] && [ -f "$bh/mount-fehler" ]; then echo "mount: wrong fs type, bad superblock" >&2; exit 32; fi
rmdir "\$4" 2> /dev/null || rm -f "\$4"
# Fehlerfall: Das Schreiben landet woanders als das spätere Lesen.
if [ "\$2" = rw ] && [ -f "$bh/falsch" ]; then mkdir -p "\$3.falsch.d"; ln -s "\$3.falsch.d" "\$4"; exit 0; fi
ln -s "\$3.d" "\$4"
STUB
# shellcheck disable=SC2016 # $1 soll erst im Platzhalter-Programm ausgewertet werden
printf '#!/bin/sh\nrm -f "$1"\n' > "$bh/bin/umount"
# partx: die neue Partitionstabelle hat die Datenpartition als p4 (A/B-Aufteilung)
cat > "$bh/bin/partx" << STUB
#!/bin/sh
# Lesen der Tabelle vom Datenträger: Nummer und Name der Partitionen
if [ "\$1" = -g ]; then
  [ -f "$bh/ohne-gpt" ] && exit 1
  [ -f "$bh/neue-tabelle" ] && printf '1 esp\\n2 infobildschirme-system-1.2.3\\n3 _empty\\n4 infobildschirme-var\\n'
  [ -f "$bh/neue-tabelle" ] || printf '1 esp\\n2 infobildschirme-system\\n3 infobildschirme-var\\n'
  exit 0
fi
[ -f "$bh/neue-tabelle" ] || exit 0
rm -rf "$sb/geraete/pci/mmc0/mmcblk0/mmcblk0p3"
mkdir -p "$sb/geraete/pci/mmc0/mmcblk0/mmcblk0p4"
# Wie der Kernel nach BLKPG: Partition ohne PARTNAME, außer im Test „mit Namen“
if [ -f "$bh/mit-namen" ]; then echo "PARTNAME=infobildschirme-var"; else echo "PARTN=4"; fi \\
  > "$sb/geraete/pci/mmc0/mmcblk0/mmcblk0p4/uevent"
[ -f "$bh/ohne-geraet" ] || : > "$tmp/dev/mmcblk0p4"
STUB
# blockdev --rereadpt scheitert hier (kein Gerät): es bleibt bei partx
printf '#!/bin/sh\nexit 1\n' > "$bh/bin/blockdev"
chmod +x "$bh/bin/"*
behalten_vorbereiten() {
  rm -rf "$sb/geraete/pci/mmc0/mmcblk0" "${sb:?}/block/"* "${tmp:?}/dev/"* "$bh/arbeit"
  geraet mmcblk0 pci/mmc0 128 name "DA4064"
  mkdir -p "$sb/geraete/pci/mmc0/mmcblk0/mmcblk0p3"
  echo "PARTNAME=infobildschirme-var" > "$sb/geraete/pci/mmc0/mmcblk0/mmcblk0p3/uevent"
  head -c 65536 /dev/zero > "$tmp/dev/mmcblk0"
  : > "$tmp/dev/mmcblk0p3"
  alt="$tmp/dev/mmcblk0p3.d"
  mkdir -p "$alt/lib/infobildschirme/schluessel" "$alt/lib/infobildschirme/dateien" \
    "$alt/lib/infobildschirme-anzeige" "$alt/lib/vpn-client"
  echo '{"gateway":"wss://signage.example.com"}' > "$alt/lib/infobildschirme/kopplung.json"
  echo geraeteschluessel > "$alt/lib/infobildschirme/schluessel/geraet.key"
  echo manifest > "$alt/lib/infobildschirme/manifest.json"
  echo medium > "$alt/lib/infobildschirme/dateien/abc"
  echo 270 > "$alt/lib/infobildschirme-anzeige/drehung"
  echo peer > "$alt/lib/vpn-client/config.json"
  # neue Datenpartition aus dem Image: Anmeldeschlüssel und leere Verzeichnisse
  neu="$tmp/dev/mmcblk0p4.d"
  mkdir -p "$neu/lib/infobildschirme-vpn" "$neu/lib/infobildschirme"
  echo setup-key > "$neu/lib/infobildschirme-vpn/schluessel"
  rm -f "$bh/neue-tabelle"
  touch "$bh/neue-tabelle"
}
assistent_bh() {
  PATH="$bh/bin:$PATH" INSTALLER_DATEN="$bh/daten" INSTALLER_BLOCK_SYS="$sb/block" \
    INSTALLER_DEV="$tmp/dev" INSTALLER_CACHE_LEEREN="$tmp/cache" INSTALLER_AUSSCHALTEN="true" \
    INSTALLER_WARTEN=0 INSTALLER_ARBEIT="$bh/arbeit" sh "$inst" > "$tmp/bildschirm" 2>&1
}
# 1: behalten
behalten_vorbereiten
printf '1\nJA\n\n' | assistent_bh || fehler "Gerät behalten gescheitert: $(cat "$tmp/bildschirm")"
enthaelt "$tmp/bildschirm" "schon ein Player eingerichtet"
enthaelt "$tmp/bildschirm" "Kopplung und VPN übernommen"
cmp -s -n 40000 "$tmp/bild.raw" "$tmp/dev/mmcblk0" || fehler "Image nicht geschrieben"
enthaelt "$neu/lib/infobildschirme/kopplung.json" "signage.example.com"
enthaelt "$neu/lib/infobildschirme/schluessel/geraet.key" "geraeteschluessel"
enthaelt "$neu/lib/infobildschirme-anzeige/drehung" "270"
enthaelt "$neu/lib/vpn-client/config.json" "peer"
test ! -e "$neu/lib/infobildschirme-vpn" || fehler "Anmeldeschlüssel des neuen Images nicht entfernt"
test ! -e "$neu/lib/infobildschirme/dateien" || fehler "Medien mitkopiert"
test ! -e "$neu/lib/infobildschirme/manifest.json" || fehler "Manifest mitkopiert (Medien würden fehlen)"
test ! -e "$bh/arbeit/sicher" || fehler "Sicherung im Arbeitsspeicher nicht gelöscht"
# Verschlüsselte Datenpartition (ab 0.123.0): mit dem TPM öffnen. Nach unterbrochenem
# Verschlüsseln geht das nur schreibend – dann schreibend statt Abbruch (0.133.4).
cat > "$bh/bin/cryptsetup" << STUB
#!/bin/sh
echo "cryptsetup \$*" >> "$bh/crypt-aufrufe"
case "\$1" in
  isLuks) [ -f "$bh/luks" ] ;;
  open)
    [ -f "$bh/kein-token" ] && { echo "No usable token is available." >&2; exit 1; }
    case "\$*" in *--readonly*) [ -f "$bh/nur-schreibend" ] && { echo "Device requires reencryption recovery. Run repair first." >&2; exit 1; } ;; esac
    mkdir -p "$tmp/dev/mapper"; : > "$tmp/dev/mapper/infobildschirme-alt"
    ln -sfn "$tmp/dev/mmcblk0p3.d" "$tmp/dev/mapper/infobildschirme-alt.d" ;;
  close) rm -f "$tmp/dev/mapper/infobildschirme-alt" "$tmp/dev/mapper/infobildschirme-alt.d" ;;
esac
STUB
chmod +x "$bh/bin/cryptsetup"
behalten_vorbereiten
touch "$bh/luks" "$bh/nur-schreibend"
: > "$bh/crypt-aufrufe"
printf '1\nJA\n\n' | assistent_bh || fehler "halb verschlüsselt behalten gescheitert: $(cat "$tmp/bildschirm")"
enthaelt "$tmp/bildschirm" "Kopplung und VPN übernommen"
enthaelt "$neu/lib/infobildschirme/kopplung.json" "signage.example.com"
enthaelt "$bh/crypt-aufrufe" "open --readonly --token-only"
enthaelt "$bh/crypt-aufrufe" "open --token-only $tmp/dev/mmcblk0p3 infobildschirme-alt"
# TPM gibt nichts frei: Abbruch vor dem Schreiben, mit dem Grund von cryptsetup
behalten_vorbereiten
touch "$bh/kein-token"
if printf '1\nJA\n\n' | assistent_bh; then fehler "ohne Token behalten"; fi
enthaelt "$tmp/bildschirm" "Grund: No usable token is available."
enthaelt "$tmp/bildschirm" "Nichts geschrieben."
[ "$(head -c 40000 "$tmp/dev/mmcblk0" | tr -d '\0' | wc -c)" = 0 ] || fehler "ohne Token geschrieben"
rm -f "$bh/luks" "$bh/nur-schreibend" "$bh/kein-token" "$bh/bin/cryptsetup"
# Kopie kommt nicht auf der neuen Datenpartition an: klare Meldung statt „übernommen“
behalten_vorbereiten
touch "$bh/falsch"
if printf '1\nJA\n\n' | assistent_bh; then fehler "fehlende Kopie als Erfolg gemeldet"; fi
rm -f "$bh/falsch"
enthaelt "$tmp/bildschirm" "NICHT übernommen"
enthaelt "$tmp/bildschirm" "kopplung.json"
fehlt "$tmp/bildschirm" "Kopplung und VPN übernommen"
test ! -e "$bh/arbeit/sicher" || fehler "Sicherung nach Fehler nicht gelöscht"
# Tabelle nicht lesbar, aber /sys kennt den Namen: Rückfall auf /sys
behalten_vorbereiten
touch "$bh/ohne-gpt" "$bh/mit-namen"
printf '1\nJA\n\n' | assistent_bh || fehler "Rückfall auf /sys gescheitert: $(cat "$tmp/bildschirm")"
rm -f "$bh/ohne-gpt" "$bh/mit-namen"
enthaelt "$neu/lib/infobildschirme/kopplung.json" "signage.example.com"
# Gerät der neuen Partition erscheint nicht: Grund in der Meldung
behalten_vorbereiten
touch "$bh/ohne-geraet"
if printf '1\nJA\n\n' | assistent_bh; then fehler "fehlendes Gerät als Erfolg gemeldet"; fi
rm -f "$bh/ohne-geraet"
enthaelt "$tmp/bildschirm" "NICHT übernommen (Gerät"
# Einhängen scheitert: Fehlermeldung von mount in der Meldung
behalten_vorbereiten
touch "$bh/mount-fehler"
if printf '1\nJA\n\n' | assistent_bh; then fehler "gescheitertes Einhängen als Erfolg gemeldet"; fi
rm -f "$bh/mount-fehler"
enthaelt "$tmp/bildschirm" "NICHT übernommen (Einhängen von"
enthaelt "$tmp/bildschirm" "wrong fs type"
# 2: neu einrichten – nichts übernommen
behalten_vorbereiten
printf '2\nJA\n\n' | assistent_bh || fehler "Neu einrichten gescheitert: $(cat "$tmp/bildschirm")"
test -e "$neu/lib/infobildschirme-vpn/schluessel" || fehler "beim Neueinrichten Anmeldeschlüssel entfernt"
test ! -e "$neu/lib/infobildschirme/kopplung.json" || fehler "beim Neueinrichten Kopplung übernommen"
# nicht gekoppelt: Abbruch vor dem Schreiben
behalten_vorbereiten
rm "$alt/lib/infobildschirme/kopplung.json"
if printf '1\nJA\n\n' | assistent_bh; then fehler "ohne Kopplung behalten"; fi
enthaelt "$tmp/bildschirm" "nicht gekoppelt"
[ "$(head -c 40000 "$tmp/dev/mmcblk0" | tr -d '\0' | wc -c)" = 0 ] || fehler "ohne Kopplung geschrieben"
# Pfad aus BEHALTEN fehlt: Abbruch vor dem Schreiben
behalten_vorbereiten
rm -r "$alt/lib/vpn-client"
if printf '1\nJA\n\n' | assistent_bh; then fehler "fehlender VPN-Pfad angenommen"; fi
enthaelt "$tmp/bildschirm" "fehlt lib/vpn-client"
[ "$(head -c 40000 "$tmp/dev/mmcblk0" | tr -d '\0' | wc -c)" = 0 ] || fehler "trotz fehlendem Pfad geschrieben"
# gleiche Aufteilung wie bisher (Image ohne A/B): die Datenpartition bleibt p3
behalten_vorbereiten
rm -f "$bh/neue-tabelle"
mkdir -p "$alt/lib/infobildschirme-vpn"
echo setup-key > "$alt/lib/infobildschirme-vpn/schluessel"
printf '1\nJA\n\n' | assistent_bh || fehler "Übernahme in p3 gescheitert: $(cat "$tmp/bildschirm")"
test ! -e "$alt/lib/infobildschirme-vpn" || fehler "Anmeldeschlüssel in p3 nicht entfernt"
enthaelt "$alt/lib/infobildschirme/kopplung.json" "signage.example.com"
# BEHALTEN beim Bau: nur Pfade unter lib/
mkdir -p "$lokal"
printf 'BEHALTEN="lib/vpn-client lib/vpn-daten"\n' > "$lokal/bau.conf"
sh "$tmp/repo/os-image/build.sh" --installer 1.2.5 > /dev/null
[ "$(cat "$tmp/installer-baum/usr/share/infobildschirme-installer/behalten")" = "lib/vpn-client
lib/vpn-daten" ] || fehler "BEHALTEN nicht übernommen"
for falsch in 'BEHALTEN="etc/vpn-client"' 'BEHALTEN="lib/../etc"' 'BEHALTEN="lib/a;b"'; do
  printf '%s\n' "$falsch" > "$lokal/bau.conf"
  if sh "$tmp/repo/os-image/build.sh" --installer 1.2.5 > /dev/null 2>&1; then fehler "BEHALTEN angenommen: $falsch"; fi
done
rm -f "$lokal/bau.conf"

# Gerätedaten gehören nie ins Image: Liste beim Bau, Abbruch bei Daten aus lokal/, Leeren im Image.
printf 'BEHALTEN="lib/vpn-client"\n' > "$lokal/bau.conf"
sh "$tmp/repo/os-image/build.sh" 1.2.6 > /dev/null
[ "$(cat "$extra/usr/lib/infobildschirme/geraetedaten")" = "lib/vpn-client" ] || fehler "Liste der Gerätedaten falsch"
mkdir -p "$lokal/var/lib/vpn-client"
echo schluessel > "$lokal/var/lib/vpn-client/config.json"
if sh "$tmp/repo/os-image/build.sh" 1.2.6 > /dev/null 2>&1; then fehler "VPN-Daten aus lokal/ angenommen"; fi
rm -rf "$lokal/var/lib/vpn-client" "$lokal/bau.conf"
enthaelt "$quelle/mkosi.postinst.chroot" "/usr/lib/infobildschirme/geraetedaten-leeren"
# Geleert wird nach Paketen und eigenen Dateien; danach nur noch Merker und Vorlage für /var
# (die Vorlage darf keine Gerätedaten enthalten, deshalb nach dem Leeren).
nach="$(sed -n '\|^/usr/lib/infobildschirme/geraetedaten-leeren$|,$p' "$quelle/mkosi.postinst.chroot" | grep -v '^#' | grep -v '^$' | sed 1d)"
grep -q '^/usr/lib/infobildschirme/geraetedaten-leeren$' "$quelle/mkosi.postinst.chroot" \
  || fehler "Gerätedaten werden nicht geleert"
printf '%s\n' "$nach" | grep -qvE '^(mkdir -p /var/lib/infobildschirme-daten|touch /var/lib/infobildschirme-daten/verschluesseln|mkdir -p /usr/share/infobildschirme|tar -C /var .*|  \| zstd .*var-vorlage.tar.zst)$' \
  && fehler "Nach dem Leeren der Gerätedaten kommt noch etwas anderes: $nach"
gw="$tmp/geraetedaten"
mkdir -p "$gw/usr/lib/infobildschirme" "$gw/var/lib/vpn-client/profil" "$gw/var/lib/infobildschirme" "$gw/var/lib/anderes"
printf 'lib/vpn-client\n' > "$gw/usr/lib/infobildschirme/geraetedaten"
echo schluessel > "$gw/var/lib/vpn-client/config.json"
echo x > "$gw/var/lib/vpn-client/profil/.versteckt"
echo kopplung > "$gw/var/lib/infobildschirme/kopplung.json"
echo bleibt > "$gw/var/lib/anderes/datei"
sh "$quelle/dateien/usr/lib/infobildschirme/geraetedaten-leeren" "$gw" > /dev/null
[ -d "$gw/var/lib/vpn-client" ] && [ -z "$(ls -A "$gw/var/lib/vpn-client")" ] || fehler "VPN-Daten nicht geleert"
[ -z "$(ls -A "$gw/var/lib/infobildschirme")" ] || fehler "Kopplung nicht geleert"
[ "$(cat "$gw/var/lib/anderes/datei")" = bleibt ] || fehler "fremde Daten geleert"
sh "$quelle/dateien/usr/lib/infobildschirme/geraetedaten-leeren" "$gw" > /dev/null || fehler "zweiter Lauf scheitert"
rm -rf "$gw/var/lib/vpn-client" && ln -s /etc "$gw/var/lib/vpn-client"
if sh "$quelle/dateien/usr/lib/infobildschirme/geraetedaten-leeren" "$gw" > /dev/null 2>&1; then fehler "Verweis als Gerätedaten angenommen"; fi
rm "$gw/var/lib/vpn-client"
printf 'lib/../etc\n' > "$gw/usr/lib/infobildschirme/geraetedaten"
if sh "$quelle/dateien/usr/lib/infobildschirme/geraetedaten-leeren" "$gw" > /dev/null 2>&1; then fehler "ungültiger Pfad angenommen"; fi
test -d "$gw/usr" || fehler "Wurzel angefasst"
enthaelt "$quelle/dateien/usr/lib/tmpfiles.d/infobildschirme.conf" "Z /var/lib/infobildschirme - infobildschirme-agent"

# Gesundheitsprüfung nach Updates: nur mit gezählten Startversuchen, sonst sofort fertig.
gs="$quelle/dateien/usr/local/bin/infobildschirme-gesund"
ev="$tmp/efivars"
mkdir -p "$ev"
pruefen() {
  INFOBILDSCHIRME_EFIVARS="$ev" INFOBILDSCHIRME_GESUND="$tmp/gesund" INFOBILDSCHIRME_GESUND_FRIST=1 \
    sh "$gs" > /dev/null 2>&1
}
pruefen || fehler "ohne Startzählung darf die Prüfung nicht scheitern"
touch "$ev/LoaderBootCountPath-4a67b082-0a4c-41cf-b6c7-440b29bb8c4f"
if pruefen; then fehler "ohne Rückmeldung des Agents gesund"; fi
touch "$tmp/gesund"
pruefen || fehler "mit Rückmeldung nicht gesund"
enthaelt "$quelle/dateien/etc/systemd/system/infobildschirme-gesund.service" "RequiredBy=boot-complete.target"
enthaelt "$quelle/dateien/etc/systemd/system/infobildschirme-gesund.service" "FailureAction=reboot"
enthaelt "$quelle/dateien/etc/systemd/system-preset/50-infobildschirme.preset" "enable infobildschirme-gesund.service"
enthaelt "$quelle/dateien/etc/systemd/system/infobildschirme-agent.service" "RuntimeDirectory=infobildschirme"
# Kernel nur mit Image-Updates
enthaelt "$quelle/mkosi.postinst.chroot" "apt-mark hold"
enthaelt "$quelle/mkosi.postinst.chroot" "db:Status-Abbrev"

# Drehung der Anzeige: Kiosk dreht jeden Ausgang laut Datei des Agents, sonst nichts.
enthaelt "$quelle/mkosi.conf" "wlr-randr"
enthaelt "$quelle/dateien/usr/lib/tmpfiles.d/infobildschirme.conf" "d /var/lib/infobildschirme-anzeige 0755 infobildschirme-agent"
enthaelt "$quelle/dateien/etc/systemd/system/infobildschirme-agent.service" "/var/lib/infobildschirme-anzeige"
kiosk="$tmp/kiosk"
mkdir -p "$kiosk/bin" "$kiosk/anzeige"
cat > "$kiosk/bin/wlr-randr" << STUB
#!/bin/sh
if [ \$# -eq 0 ]; then
  printf 'HDMI-A-1 "Display A"\n  Enabled: yes\nHDMI-A-2 "Display B"\n  Enabled: yes\n'
else
  echo "\$*" >> "$kiosk/aufrufe"
fi
STUB
printf '#!/bin/sh\necho gestartet > "%s/chromium"\n' "$kiosk" > "$kiosk/bin/chromium"
chmod +x "$kiosk/bin/"*
starten() {
  rm -f "$kiosk/aufrufe" "$kiosk/chromium"
  PATH="$kiosk/bin:$PATH" XDG_RUNTIME_DIR="$kiosk" INFOBILDSCHIRME_ANZEIGE_DIR="$kiosk/anzeige" \
    INFOBILDSCHIRME_CHROMIUM="$kiosk/bin/chromium" sh "$quelle/dateien/usr/local/bin/infobildschirme-chromium"
  test -f "$kiosk/chromium" || fehler "Chromium nicht gestartet"
}
starten
test ! -e "$kiosk/aufrufe" || fehler "ohne Datei gedreht"
echo 270 > "$kiosk/anzeige/drehung"
starten
[ "$(cat "$kiosk/aufrufe")" = "--output HDMI-A-1 --transform 270
--output HDMI-A-2 --transform 270" ] || fehler "Drehung falsch: $(cat "$kiosk/aufrufe")"
echo 45 > "$kiosk/anzeige/drehung"
starten
test ! -e "$kiosk/aufrufe" || fehler "ungültige Drehung angewandt"

# Bildschirmfoto: findet die Anzeige, schreibt erst unter Zwischennamen, ohne Anzeige Fehler.
schuss="$tmp/schuss"
mkdir -p "$schuss/bin" "$schuss/lauf" "$schuss/bild"
cat > "$schuss/bin/grim" <<'STUB'
#!/bin/sh
echo "$WAYLAND_DISPLAY $*" > "$SCHUSS_AUFRUF"
for a in "$@"; do ziel="$a"; done
printf 'png' > "$ziel"
STUB
chmod +x "$schuss/bin/grim"
aufnehmen() {
  PATH="$schuss/bin:$PATH" SCHUSS_AUFRUF="$schuss/aufruf" INFOBILDSCHIRME_LAUFZEIT="$schuss/lauf" \
    INFOBILDSCHIRME_BILD_DIR="$schuss/bild" sh "$quelle/dateien/usr/local/bin/infobildschirme-screenshot"
}
if aufnehmen 2> /dev/null; then fehler "Bildschirmfoto ohne Anzeige"; fi
: > "$schuss/lauf/wayland-0.lock"
python3 -c 'import socket,sys; socket.socket(socket.AF_UNIX).bind(sys.argv[1])' "$schuss/lauf/wayland-0"
aufnehmen
# grim in Debian 13 kann kein JPEG („jpeg support disabled“): PNG, der Agent wandelt um (0.133.1)
[ "$(cat "$schuss/aufruf")" = "wayland-0 -t png -l 1 $schuss/bild/.neu.png" ] || fehler "grim: $(cat "$schuss/aufruf")"
[ "$(cat "$schuss/bild/screenshot.png")" = png ] || fehler "Bildschirmfoto fehlt"
test ! -e "$schuss/bild/.neu.png" || fehler "Zwischendatei bleibt liegen"
[ "$(stat -c %a "$schuss/bild/screenshot.png")" = 644 ] || fehler "Bildschirmfoto nicht lesbar für den Agent"
enthaelt "$quelle/../agent/internal/fern/fern.go" '"/run/infobildschirme-bild/screenshot.png"'

# SMART-Bericht: erstes Gerät aus dem Scan, JSON erst vollständig, seltsame Namen abgelehnt.
smart="$tmp/smart"
mkdir -p "$smart/bin" "$smart/ziel"
cat > "$smart/bin/smartctl" <<'STUB'
#!/bin/sh
if [ "$1" = "--scan-open" ]; then echo "$SMART_GERAET -d nvme # $SMART_GERAET, NVMe device"; exit 0; fi
echo "$*" > "$SMART_AUFRUF"
echo '{"smart_status":{"passed":true}}'
exit 4
STUB
chmod +x "$smart/bin/smartctl"
smart_lauf() {
  PATH="$smart/bin:$PATH" SMART_AUFRUF="$smart/aufruf" SMART_GERAET="$1" \
    INFOBILDSCHIRME_SMART_DIR="$smart/ziel" sh "$quelle/dateien/usr/local/bin/infobildschirme-smart"
}
smart_lauf /dev/nvme0
[ "$(cat "$smart/aufruf")" = "-j -a /dev/nvme0" ] || fehler "smartctl: $(cat "$smart/aufruf")"
grep -q '"passed":true' "$smart/ziel/smart.json" || fehler "SMART-Bericht fehlt"
[ "$(stat -c %a "$smart/ziel/smart.json")" = 644 ] || fehler "SMART-Bericht nicht lesbar für den Agent"
if smart_lauf '/dev/x;rm' 2> /dev/null; then fehler "Gerätename nicht geprüft"; fi

# Tastatur: deutsches Layout vor der Anmeldung (sonst US-Layout, z. B. y/z im Passwort vertauscht)
tast="$extra/etc/systemd/system/infobildschirme-tastatur.service"
enthaelt "$tast" "ExecStart=/usr/bin/loadkeys -q de-latin1-nodeadkeys"
enthaelt "$tast" "Before=sysinit.target getty@tty9.service"
enthaelt "$extra/etc/systemd/system-preset/50-infobildschirme.preset" "enable infobildschirme-tastatur.service"

# Wartungsmenü der Notfall-Konsole: startet nur auf tty9 als root, nicht in Shells aus dem Menü
prof="$extra/etc/profile.d/infobildschirme-wartung.sh"
# shellcheck disable=SC2016 # wörtlich so im Skript
enthaelt "$prof" '"$(tty 2>/dev/null)" = /dev/tty9'
enthaelt "$prof" 'INFOBILDSCHIRME_WARTUNG:-'
enthaelt "$prof" "exec /usr/local/sbin/infobildschirme-wartung"
enthaelt "$extra/usr/lib/tmpfiles.d/infobildschirme.conf" "d /var/lib/infobildschirme-wartung 0755 root root -"
menue="$quelle/dateien/usr/local/sbin/infobildschirme-wartung"
test -x "$menue" || fehler "Wartungsmenü nicht ausführbar"
# Die Textkonsole kennt keine Gedankenstriche, Anführungszeichen oder Häkchen.
if grep -v '^[[:space:]]*#' "$menue" | grep -qF -e '–' -e '—' -e '…' -e '„' -e '“' -e '”' -e '›' -e '✓' -e '✗' -e '·'; then
  fehler "Wartungsmenü: Zeichen, die die Textkonsole nicht zeigt"
fi
# Jeder Punkt des Hauptmenüs steht im Handbuch (Thema Notfall-Konsole), sonst veraltet es.
handbuch_konsole="$quelle/../apps/server/src/lib/handbuch/verwaltung/092-notfall-konsole.md"
test -f "$handbuch_konsole" || fehler "Handbuch Notfall-Konsole fehlt"
menue_tasten=$(sed -n "/^  cat << 'MENUE'$/,/^MENUE$/p" "$menue" | grep -oE '(^| )[0-9A-Z]  [[:alpha:]]' | sed -E 's/^ ?([0-9A-Z]).*/\1/' | sort -u)
[ -n "$menue_tasten" ] || fehler "Wartungsmenü: keine Menüpunkte gefunden"
for taste in $menue_tasten; do
  grep -qF -- "\`$taste\`" "$handbuch_konsole" || fehler "Handbuch Notfall-Konsole: Menüpunkt $taste fehlt"
done
w="$tmp/wartung"
mkdir -p "$w/bin" "$w/etc" "$w/usb" "$w/sys/class/net/lo" "$w/sys/class/net/eth0" "$w/sys/class/net/vpn0" \
  "$w/sys/class/thermal/thermal_zone0" "$w/sys/class/thermal/thermal_zone1" "$w/proc"
echo 48000 > "$w/sys/class/thermal/thermal_zone0/temp"
echo 51000 > "$w/sys/class/thermal/thermal_zone1/temp"
echo "93784.12 100.0" > "$w/proc/uptime"
printf 'INFOBILDSCHIRME_IMAGE=debian-13-0.0.0\n' > "$w/etc/image.env"
printf 'INFOBILDSCHIRME_VPN_DIENSTE=vpn.service\nINFOBILDSCHIRME_VPN_SCHNITTSTELLE=vpn0\n' > "$w/etc/vpn.env"
# Platzhalter-Programme: schreiben ihren Aufruf ins Protokoll
for b in systemctl journalctl chvt logger networkctl mount umount sync timedatectl ip df infobildschirme-agent bash; do
  # shellcheck disable=SC2016 # $* erst im Platzhalter-Programm
  printf '#!/bin/sh\necho "%s $*${INFOBILDSCHIRME_WARTUNG:+ [aus Menü]}" >> "%s/aufrufe"\n' "$b" "$w" > "$w/bin/$b"
done
# shellcheck disable=SC2016 # $* und BLKID_TYP erst im Platzhalter-Programm
printf '#!/bin/sh\necho "blkid $*" >> "%s/aufrufe"\necho "${BLKID_TYP:-vfat}"\n' "$w" > "$w/bin/blkid"
chmod +x "$w"/bin/*
bash_echt=$(command -v bash)
menue_lauf() {
  rm -f "$w/aufrufe"
  printf '%b' "$1" | PATH="$w/bin:$PATH" INFOBILDSCHIRME_WARTUNG_ETC="$w/etc" INFOBILDSCHIRME_WARTUNG_STAND="$w/stand" \
    INFOBILDSCHIRME_WARTUNG_USB="$w/usb" INFOBILDSCHIRME_WARTUNG_LAUF="$w/lauf" INFOBILDSCHIRME_WARTUNG_SYS="$w/sys" \
    INFOBILDSCHIRME_WARTUNG_PROC="$w/proc" INFOBILDSCHIRME_WARTUNG_WARTEN=5 INFOBILDSCHIRME_WARTUNG_PAUSE=0 \
    INFOBILDSCHIRME_WARTUNG_DISPLAY_PAUSE=0 \
    "$bash_echt" "$menue" > "$w/ausgabe" 2>&1 || fehler "Wartungsmenü endet mit Fehler: $(cat "$w/ausgabe")"
  touch "$w/aufrufe"
}
aufruf() { grep -qxF -- "$1" "$w/aufrufe" || fehler "Wartungsmenü: Aufruf fehlt: $1 (gesehen: $(tr '\n' ';' < "$w/aufrufe"))"; }
kein_aufruf() { if grep -q -- "$1" "$w/aufrufe"; then fehler "Wartungsmenü: unerwarteter Aufruf: $1"; fi; }
# Anmeldung gemerkt, Kopf, Zurück zum Bild
menue_lauf '0\n'
grep -qE '^20[0-9]{2}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$' "$w/stand/anmeldung" || fehler "Anmeldung nicht gemerkt"
aufruf "logger -t infobildschirme-wartung -- Angemeldet"
aufruf "chvt 1"
aufruf "logger -t infobildschirme-wartung -- Abgemeldet (Zurück zum Bild)"
enthaelt "$w/ausgabe" "Image debian-13-0.0.0"
# ohne Eingabe (Zeitablauf) ebenfalls zurück zum Bild
menue_lauf ''
aufruf "chvt 1"
aufruf "logger -t infobildschirme-wartung -- Abgemeldet (keine Eingabe)"
# 1 Zustand, 2 Prüfkette
menue_lauf '1\n\n2\n\n0\n'
enthaelt "$w/ausgabe" "51 °C"
enthaelt "$w/ausgabe" "1 T. 2 Std. 3 Min."
aufruf "infobildschirme-agent pruefen"
aufruf "df -h --output=target,size,used,avail,pcent / /var"
aufruf "infobildschirme-agent konsole stand"
# D Display: prüfen, einschalten, Schalten testen nur nach Bestätigung
menue_lauf 'D\n1\n\n2\n\n3\nn\n\n3\nj\n\n0\n0\n'
aufruf "infobildschirme-agent konsole display-pruefen"
aufruf "infobildschirme-agent konsole display-an"
aufruf "infobildschirme-agent konsole display-aus"
aufruf "logger -t infobildschirme-wartung -- Display-Schalten getestet"
[ "$(grep -c 'konsole display-aus' "$w/aufrufe")" = 1 ] || fehler "Wartungsmenü: Schalten testen ohne Bestätigung"
[ "$(grep -c 'konsole display-an' "$w/aufrufe")" = 2 ] || fehler "Wartungsmenü: Display nach dem Test nicht wieder an"
# 3 Protokolle: VPN-Dienste aus vpn.env
menue_lauf '3\n3\n\n4\n\n0\n0\n'
aufruf "journalctl -b --no-pager -n 40 -u vpn.service"
aufruf "journalctl -b --no-pager -n 40 -p warning"
# 4 Anzeige, 5 Agent, 6 VPN, 7 Netzwerk (ohne lo und VPN-Schnittstelle)
menue_lauf '4\n\n5\n\n6\n\n7\n\n0\n'
aufruf "systemctl restart infobildschirme-kiosk"
aufruf "systemctl restart infobildschirme-agent"
aufruf "systemctl restart vpn.service"
aufruf "networkctl renew eth0"
kein_aufruf "networkctl renew lo"
kein_aufruf "networkctl renew vpn0"
aufruf "logger -t infobildschirme-wartung -- Agent neu gestartet"
# N/A nur nach Bestätigung
menue_lauf 'N\nn\n\nA\nnein\n\n0\n'
kein_aufruf "systemctl reboot"
kein_aufruf "systemctl poweroff"
menue_lauf 'n\nj\n'
aufruf "systemctl reboot"
menue_lauf 'a\nja\n'
aufruf "systemctl poweroff"
# 9 Shell: mit Merkmal, damit das Menü darin nicht noch einmal startet
menue_lauf '9\n0\n'
aufruf "bash -i [aus Menü]"
# 8 USB-Stick: ohne Stick Hinweis; mit Stick einhängen, schreiben, aushängen
menue_lauf '8\n\n0\n'
enthaelt "$w/ausgabe" "Kein USB-Stick gefunden"
kein_aufruf "mount"
: > "$w/stick-geraet"
ln -s "$w/stick-geraet" "$w/usb/usb-Test_Stick_0-0:0-part1"
ln -s "$w/stick-geraet" "$w/usb/usb-Test_Stick_0-0:0"
menue_lauf '8\n\n0\n'
aufruf "mount -o nosuid,nodev,noexec $w/stick-geraet $w/lauf/stick"
aufruf "umount $w/lauf/stick"
aufruf "logger -t infobildschirme-wartung -- Protokolle auf USB-Stick gesichert"
ordner=$(find "$w/lauf/stick" -mindepth 1 -maxdepth 1 -type d -name 'infobildschirme-*')
[ -n "$ordner" ] || fehler "USB-Stick: kein Ordner"
for f in zustand.txt pruefung.txt dienste-fehler.txt journal.txt; do
  test -f "$ordner/$f" || fehler "USB-Stick: $f fehlt"
done
enthaelt "$w/ausgabe" "Der Stick kann jetzt ab."
# NTFS über ntfs3, unbekanntes Dateisystem gar nicht
rm -rf "$w/lauf"
BLKID_TYP=ntfs menue_lauf '8\n\n0\n'
aufruf "mount -o nosuid,nodev,noexec -t ntfs3 $w/stick-geraet $w/lauf/stick"
BLKID_TYP=iso9660 menue_lauf '8\n\n0\n'
kein_aufruf "mount"
enthaelt "$w/ausgabe" "FAT32 oder exFAT"

# Secure Boot (Stufe 3a): mit Schlüssel und Zertifikat aus lokal/secureboot/ signiert mkosi Image
# und Stick und legt die eigenen Schlüssel zum Eintragen bei; der Schlüssel kommt nie ins Image.
sh "$tmp/repo/os-image/build.sh" 1.2.3 --installer > /dev/null 2> "$tmp/hinweis"
fehlt "$tmp/mkosi-aufruf" "--secure-boot"
enthaelt "$tmp/hinweis" "nicht signiert"
if command -v openssl > /dev/null; then
  sb="$lokal/secureboot"
  mkdir -p "$sb"
  openssl req -new -x509 -newkey rsa:2048 -nodes -days 30 -subj "/CN=Test Secure Boot/" \
    -keyout "$sb/db.key" -out "$sb/db.crt" 2> /dev/null
  sh "$tmp/repo/os-image/build.sh" 1.2.3 --installer > "$tmp/ausgabe-sb" 2> "$tmp/hinweis"
  # Erinnerung (0.126.0): Ablaufdatum immer, Hinweis unter 12 Monaten (hier 30 Tage).
  enthaelt "$tmp/ausgabe-sb" "Zertifikat gültig bis"
  enthaelt "$tmp/hinweis" "in weniger als 12 Monaten ab"
  for aufruf in "$tmp/mkosi-aufruf" "$tmp/mkosi-installer"; do
    enthaelt "$aufruf" "--secure-boot=yes --secure-boot-key=$tmp/repo/os-image/lokal/secureboot/db.key"
    enthaelt "$aufruf" "--secure-boot-certificate=$tmp/repo/os-image/lokal/secureboot/db.crt"
    enthaelt "$aufruf" "--secure-boot-auto-enroll=yes"
  done
  test ! -e "$extra/secureboot" || fehler "Secure-Boot-Schlüssel im Image"
  # nur eine der Dateien, falsches Paar, Kopie des Schlüssels an anderer Stelle: Abbruch
  mv "$sb/db.crt" "$tmp/db.crt"
  if sh "$tmp/repo/os-image/build.sh" 1.2.3 > /dev/null 2> "$tmp/fehler"; then fehler "Secure Boot ohne Zertifikat angenommen"; fi
  enthaelt "$tmp/fehler" "beide Dateien"
  openssl req -new -x509 -newkey rsa:2048 -nodes -days 30 -subj "/CN=Anderes/" \
    -keyout "$tmp/anders.key" -out "$sb/db.crt" 2> /dev/null
  if sh "$tmp/repo/os-image/build.sh" 1.2.3 > /dev/null 2> "$tmp/fehler"; then fehler "falsches Zertifikat angenommen"; fi
  enthaelt "$tmp/fehler" "passt nicht"
  mv "$tmp/db.crt" "$sb/db.crt"
  mkdir -p "$lokal/etc/infobildschirme"
  cp "$sb/db.key" "$lokal/etc/infobildschirme/kopie.key"
  if sh "$tmp/repo/os-image/build.sh" 1.2.3 > /dev/null 2> "$tmp/fehler"; then fehler "Kopie des Schlüssels angenommen"; fi
  enthaelt "$tmp/fehler" "käme ins Image"
  rm -rf "$sb" "$lokal/etc/infobildschirme/kopie.key"
fi
# Bootmenü: eigene Schlüssel im Setup-Modus eintragen
enthaelt "$quelle/dateien/efi/loader/loader.conf" "secure-boot-enroll force"

# Display-Steuerung: der Agent darf an serielle Schnittstellen (MDC) und CEC
enthaelt "$quelle/dateien/etc/systemd/system/infobildschirme-agent.service" "SupplementaryGroups=dialout video"

enthaelt "$extra/etc/systemd/network/20-lan.network" "ClientIdentifier=mac"
enthaelt "$extra/etc/systemd/network/30-wlan.network" "ClientIdentifier=mac"
# Datenpartition verschlüsseln (Stufe 3b, 0.123.0): infobildschirme-daten mit Platzhaltern für
# cryptsetup & Co. Zustand je Fall in $dz (luks, tpm-ok, merker), Aufrufe in $dz/aufrufe.
daten="$quelle/dateien/usr/local/sbin/infobildschirme-daten"
test -x "$daten" || fehler "infobildschirme-daten fehlt oder nicht ausführbar"
for paket in cryptsetup-bin systemd-cryptsetup dmsetup libtss2-esys-3.0.2-0t64 libtss2-tcti-device0t64; do
  grep -qx "    $paket" "$quelle/mkosi.conf" || fehler "Paket $paket fehlt (Verschlüsselung)"
  grep -qx "    $paket" "$quelle/installer/mkosi.conf" || [ "$paket" = dmsetup ] || fehler "Stick: Paket $paket fehlt"
done
enthaelt "$quelle/mkosi.postinst.chroot" "touch /var/lib/infobildschirme-daten/verschluesseln"
enthaelt "$quelle/mkosi.postinst.chroot" "var-vorlage.tar.zst"
enthaelt "$quelle/dateien/usr/local/sbin/infobildschirme-daten" "--tpm2-pcrs=7 "
db="$tmp/daten-bin"
mkdir -p "$db"
platzhalter() { printf '#!/bin/sh\n%s\n' "$2" > "$db/$1"; chmod +x "$db/$1"; }
# shellcheck disable=SC2016 # Platzhalter-Programme: $… erst beim Aufruf
{
  platzhalter cryptsetup 'echo "cryptsetup $*" >> "$DZ/aufrufe"
case "$1" in
  isLuks) [ -e "$DZ/luks" ] ;;
  luksDump) [ -e "$DZ/reencrypt" ] && echo "Requirements: online-reencrypt-v2"; exit 0 ;;
  luksFormat) case "$*" in *probe.img*) exit 0 ;; esac; touch "$DZ/luks"; rm -f "$DZ/tpm-ok" ;;
  reencrypt)
    # beim Verschlüsseln an Ort und Stelle legt cryptsetup eine Kopfdatei im aktuellen Ordner an
    # (LUKS2-temp-….new); beim Start ist / schreibgeschützt – nur der Arbeitsordner ist beschreibbar
    case "$*" in *--encrypt*) [ "$(pwd)" = "$DZ/arbeit" ] || { echo "Cannot create temporary header file LUKS2-temp-test.new." >&2; exit 1; } ;; esac
    case "$*" in *--init-only*) touch "$DZ/luks" ;; *--resume-only*)
      # Format laut cryptsetup-reencrypt(8); Fortschritt auf stdout und stderr, dazu eine Fehlerzeile
      for z in "50 180000" "50 170000" "75 30000"; do set -- $z; echo "{\"device\":\"x\",\"device_bytes\":\"$1\",\"device_size\":\"100\",\"speed\":\"10\",\"eta_ms\":\"$2\",\"time_ms\":\"5\"}"; done
      echo "{\"device\":\"x\",\"device_bytes\":\"100\",\"device_size\":\"100\",\"speed\":\"10\",\"eta_ms\":\"0\",\"time_ms\":\"9\"}" >&2
      echo "Warnung aus cryptsetup" >&2
      rm -f "$DZ/reencrypt" ;;
    esac ;;
  open)
    case "$*" in *--token-only*) [ -e "$DZ/tpm-ok" ] || { echo "kein Token" >&2; exit 1; } ;; esac
    case "$*" in *--test-passphrase*) exit 0 ;; esac
    for a; do n="$a"; done; touch "$DM/$n" ;;
esac'
  platzhalter systemd-cryptenroll 'echo "cryptenroll $*" >> "$DZ/aufrufe"; [ -e "$DZ/tpm-kaputt" ] && exit 1; case "$*" in *--tpm2-device*) touch "$DZ/tpm-ok" ;; esac; exit 0'
  platzhalter dmsetup 'echo "dmsetup $*" >> "$DZ/aufrufe"; touch "$DM/$2"'
  platzhalter blockdev 'case "$1" in --getsz) echo 2048000 ;; --getsize64) echo 1048576000 ;; esac'
  platzhalter dumpe2fs 'printf "Block count:              256000\nBlock size:               4096\n"'
  platzhalter e2fsck 'echo "e2fsck $*" >> "$DZ/aufrufe"'
  platzhalter resize2fs 'echo "resize2fs $*" >> "$DZ/aufrufe"'
  platzhalter mount 'echo "mount $*" >> "$DZ/aufrufe"; for a; do z="$a"; done; [ -e "$DZ/merker" ] && case "$*" in *"-o ro"*) mkdir -p "$z/lib/infobildschirme-daten"; touch "$z/lib/infobildschirme-daten/verschluesseln" ;; esac; exit 0'
  platzhalter umount 'for a; do z="$a"; done; rm -rf "${z:?}/lib"'
  platzhalter mkfs.ext4 'echo "mkfs.ext4 $*" >> "$DZ/aufrufe"'
  platzhalter plymouth 'echo "plymouth $*" >> "$DZ/aufrufe"'
  platzhalter zstd 'echo vorlage'
  platzhalter tar 'echo "tar $*" >> "$DZ/aufrufe"'
}
# Fall: $1 = Bezeichnung, Rest = Zustände (luks, tpm-ok, merker, tpm, sb-an, sb-aus); Ergebnis in $dz.
fall() {
  dz="$tmp/daten-$1"
  shift
  rm -rf "$dz"
  mkdir -p "$dz/mapper" "$dz/efi" "$dz/arbeit"
  : > "$dz/aufrufe"
  for z; do
    case "$z" in
      tpm) touch "$dz/tpmrm0" ;;
      sb-an) printf '\007\000\000\000\001' > "$dz/efi/SecureBoot-8be4df61-93ca-11d2-aa0d-00e098032b8c"
             printf '\007\000\000\000\000' > "$dz/efi/SetupMode-8be4df61-93ca-11d2-aa0d-00e098032b8c" ;;
      sb-setup) printf '\007\000\000\000\001' > "$dz/efi/SecureBoot-8be4df61-93ca-11d2-aa0d-00e098032b8c"
                printf '\007\000\000\000\001' > "$dz/efi/SetupMode-8be4df61-93ca-11d2-aa0d-00e098032b8c" ;;
      sb-aus) printf '\007\000\000\000\000' > "$dz/efi/SecureBoot-8be4df61-93ca-11d2-aa0d-00e098032b8c" ;;
      *) touch "$dz/$z" ;;
    esac
  done
  touch "$dz/vorlage"
  # wie beim Start: aufgerufen aus einem anderen Ordner (dort / und schreibgeschützt, 0.133.1)
  (cd "$dz/mapper" && DZ="$dz" DM="$dz/mapper" PATH="$db:$PATH" DATEN_TEIL="$dz/teil" DATEN_MAPPER="$dz/mapper" \
    DATEN_STATUS="$dz/status.json" DATEN_EFIVARS="$dz/efi" DATEN_TPM="$dz/tpmrm0" \
    DATEN_ARBEIT="$dz/arbeit" DATEN_VORLAGE="$dz/vorlage" sh "$daten" oeffnen 2> "$dz/log") \
    && echo 0 > "$dz/rc" || echo $? > "$dz/rc"
}
# Vor 0.123.0 eingerichtet: bleibt unverschlüsselt, nur abgebildet.
fall alt tpm sb-an
enthaelt "$dz/status.json" '{"verschluesselt":false,"grund":"vor-0.123"}'
enthaelt "$dz/aufrufe" "dmsetup create infobildschirme-daten --table 0 2048000 linear $dz/teil 0"
fehlt "$dz/aufrufe" "reencrypt"
# Kein TPM bzw. Secure Boot aus: unverschlüsselt mit Grund (Warnung in der Verwaltung).
fall ohne-tpm merker sb-an
enthaelt "$dz/status.json" '"grund":"kein-tpm"'
fall sb-aus merker tpm sb-aus
enthaelt "$dz/status.json" '"grund":"secure-boot-aus"'
fehlt "$dz/aufrufe" "reencrypt"
# Setup-Modus zählt als aus.
fall setup merker tpm sb-setup
enthaelt "$dz/status.json" '"grund":"secure-boot-aus"'
# Mit 0.123.0 eingerichtet, TPM und Secure Boot: an Ort und Stelle verschlüsseln. Erst die
# Probe, dann verkleinern (32 MiB für den Kopf), init, TPM eintragen, verschlüsseln, Startschlüssel weg.
fall neu merker tpm sb-an
enthaelt "$dz/status.json" '{"verschluesselt":true,"grund":""}'
enthaelt "$dz/aufrufe" "resize2fs $dz/teil 247808"
enthaelt "$dz/aufrufe" "--reduce-device-size 32M --init-only"
enthaelt "$dz/aufrufe" "--tpm2-pcrs=7 $dz/teil"
enthaelt "$dz/aufrufe" "cryptenroll --wipe-slot=password $dz/teil"
# Fortschritt mit Restzeit, gleicher Text nur einmal, auch von stderr (0.133.6)
enthaelt "$dz/aufrufe" "Daten werden verschlüsselt: 50 % - noch etwa 3 Min. - bitte nicht ausschalten"
[ "$(grep -c 'verschlüsselt: 50 % - noch etwa 3 Min.' "$dz/aufrufe")" = 1 ] || fehler "Fortschritt bei gleichem Text mehrfach gemeldet"
enthaelt "$dz/aufrufe" "Daten werden verschlüsselt: 75 % - noch unter 1 Min. - bitte nicht ausschalten"
enthaelt "$dz/aufrufe" "Daten werden verschlüsselt: 100 % - bitte nicht ausschalten"
[ "$(grep -n 'probe.img' "$dz/aufrufe" | head -1 | cut -d: -f1)" -lt "$(grep -n 'init-only' "$dz/aufrufe" | cut -d: -f1)" ] || fehler "TPM-Probe erst nach dem Verschlüsseln"
[ ! -e "$dz/arbeit/schluessel" ] || fehler "Startschlüssel bleibt liegen"
# TPM kann nicht binden: nichts anfassen, unverschlüsselt weiter.
fall tpm-kaputt merker tpm sb-an tpm-kaputt
enthaelt "$dz/status.json" '"verschluesselt":false,"grund":"fehler: TPM bindet keinen Schlüssel an Secure Boot"'
fehlt "$dz/aufrufe" "init-only"
enthaelt "$dz/aufrufe" "dmsetup create"
# Verschlüsselt: mit dem TPM öffnen; unterbrochenes Verschlüsseln vorher fortsetzen.
fall offen luks tpm-ok reencrypt sb-an
enthaelt "$dz/status.json" '{"verschluesselt":true,"grund":""}'
enthaelt "$dz/aufrufe" "reencrypt --resume-only --batch-mode --token-only"
[ -e "$dz/mapper/infobildschirme-daten" ] || fehler "nicht geöffnet"
# TPM gibt nichts frei, Secure Boot an: neu anlegen und aus der Vorlage füllen.
fall neu-anlegen luks sb-an
enthaelt "$dz/status.json" '{"verschluesselt":true,"grund":"neu-angelegt"}'
enthaelt "$dz/aufrufe" "cryptsetup luksFormat"
enthaelt "$dz/aufrufe" "mkfs.ext4 -q -L infobildschirme-var $dz/mapper/infobildschirme-daten"
enthaelt "$dz/aufrufe" "tar -x -C $dz/arbeit/neu"
# ... Secure Boot aus: nichts löschen, Hinweis im Startbild, Start bricht ab.
fall verschlossen luks sb-aus
[ "$(cat "$dz/rc")" = 1 ] || fehler "verschlossen: Start geht weiter"
fehlt "$dz/aufrufe" "luksFormat"
enthaelt "$dz/aufrufe" "Secure Boot ist aus"

# Feste Maschinen-ID aus der Firmware (0.124.0) und Aufräumen alter Journal-Ordner
grep -q '^KernelCommandLine=.* systemd.machine_id=firmware' "$quelle/mkosi.conf" || fehler "systemd.machine_id=firmware fehlt"
enthaelt "$extra/etc/systemd/system-preset/50-infobildschirme.preset" "enable infobildschirme-journal-aufraeumen.service"
ja="$quelle/dateien/usr/lib/infobildschirme/journal-aufraeumen"
jo="$tmp/journal-test"
mkdir -p "$jo/0123456789abcdef0123456789abcdef" "$jo/fedcba9876543210fedcba9876543210" "$jo/remote" "$jo/aaaa"
printf '0123456789abcdef0123456789abcdef\n' > "$tmp/machine-id"
sh "$ja" "$jo" "$tmp/machine-id" > /dev/null
[ -d "$jo/0123456789abcdef0123456789abcdef" ] || fehler "Journal: aktueller Ordner gelöscht"
[ ! -e "$jo/fedcba9876543210fedcba9876543210" ] || fehler "Journal: alter Ordner bleibt"
[ -d "$jo/remote" ] && [ -d "$jo/aaaa" ] || fehler "Journal: fremde Ordner gelöscht"
# Ohne gültige Maschinen-ID: nichts löschen
mkdir -p "$jo/fedcba9876543210fedcba9876543210"
printf 'kaputt\n' > "$tmp/machine-id"
sh "$ja" "$jo" "$tmp/machine-id" 2> /dev/null
[ -d "$jo/fedcba9876543210fedcba9876543210" ] || fehler "Journal: ohne Maschinen-ID gelöscht"

echo "os-image/test.sh: alles in Ordnung"
