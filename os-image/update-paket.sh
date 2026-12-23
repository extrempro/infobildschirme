#!/bin/sh
# Baut aus einem Player-Image das Update-Paket (Spec 6.6): Systempartition (zstd), Kernel-Paket
# (UKI) aus der Startpartition und inhalt.json mit Prüfsummen und Größen. Ohne /var, also ohne
# Anmelde- und WLAN-Schlüssel. Signiert wird das Paket vom Server (update-cli signieren),
# erst dann nimmt der Player es an.
# Aufruf: update-paket.sh <player.raw> <Version> <Zielordner>   (von build.sh --update)
# SB_ZERTIFIKAT (optional): Secure-Boot-Zertifikat, mit dem das Image signiert ist. Es kommt als
# secure-boot.pem ins Paket (nur das Zertifikat), damit die Verwaltung Ablaufdatum und
# Fingerabdruck zeigt (0.126.0). Nicht Teil des signierten Inhalts: ältere Player kennen es nicht.
# Ergebnis: <Zielordner>/ und <Zielordner>.tar (dasselbe als eine Datei zum Hochladen).
# Braucht python3, zstd, mtools (mdir, mcopy), sha256sum; mit SB_ZERTIFIKAT auch openssl.
set -eu
if [ $# -ne 3 ]; then
  echo "Aufruf: $0 <player.raw> <Version> <Zielordner>" >&2
  exit 2
fi
raw="$1"
version="$2"
ziel="$3"
hier="$(cd "$(dirname "$0")" && pwd)"
esp_typ="c12a7328-f81f-11d2-ba4b-00a0c93ec93b"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
export MTOOLS_SKIP_CHECK=1

# Anfang und Länge (Bytes) einer Partition; lesen ohne Zwischendatei.
lage() { python3 "$hier/partition.py" "$raw" "$1" "$2"; }
lesen() { dd if="$raw" iflag=skip_bytes,count_bytes skip="$1" count="$2" bs=4M status=none; }

system="$(lage name "infobildschirme-system-$version")"
sys_anfang="${system% *}"
sys_laenge="${system#* }"
esp="$(lage typ "$esp_typ")"
lesen "${esp% *}" "${esp#* }" > "$tmp/esp.img"

# Genau ein Kernel-Paket: das dieser Version.
mdir -b -i "$tmp/esp.img" ::/EFI/Linux | grep -i '\.efi$' > "$tmp/kernel" || true
if [ "$(wc -l < "$tmp/kernel")" -ne 1 ]; then
  echo "Fehler: in der Startpartition nicht genau ein Kernel-Paket (EFI/Linux):" >&2
  cat "$tmp/kernel" >&2
  exit 1
fi

rm -rf "$ziel" "$ziel.tar"
mkdir -p "$ziel"
mcopy -n -i "$tmp/esp.img" "$(cat "$tmp/kernel")" "$ziel/kernel.efi"
entpackt_sha="$(lesen "$sys_anfang" "$sys_laenge" | sha256sum | cut -d' ' -f1)"
lesen "$sys_anfang" "$sys_laenge" | zstd -q -T0 -9 -o "$ziel/system.raw.zst"

# gebaut_am: Baudatum für die Verwaltung (0.139.0). Der Server signiert es nicht mit, weil der
# Player den signierten Inhalt strikt liest.
sha() { sha256sum "$1" | cut -d' ' -f1; }
groesse() { stat -c %s "$1"; }
printf '{"art":"infobildschirme-update","version":"%s","system":{"datei":"system.raw.zst","sha256":"%s","groesse":%s,"entpackt_sha256":"%s","entpackt_groesse":%s},"kernel":{"datei":"kernel.efi","sha256":"%s","groesse":%s},"gebaut_am":"%s"}\n' \
  "$version" \
  "$(sha "$ziel/system.raw.zst")" "$(groesse "$ziel/system.raw.zst")" "$entpackt_sha" "$sys_laenge" \
  "$(sha "$ziel/kernel.efi")" "$(groesse "$ziel/kernel.efi")" \
  "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$ziel/inhalt.json"
# Eine Datei zum Hochladen in der Verwaltung (Verwaltung › Updates); die Prüfsumme zeigt die
# Verwaltung zum Abgleich an.
dateien="inhalt.json system.raw.zst kernel.efi"
if [ -n "${SB_ZERTIFIKAT:-}" ]; then
  # Neu ausgegeben: nur das Zertifikat, nie ein Schlüssel aus derselben Datei.
  openssl x509 -in "$SB_ZERTIFIKAT" -out "$ziel/secure-boot.pem" || {
    echo "Fehler: $SB_ZERTIFIKAT ist kein Zertifikat." >&2
    exit 1
  }
  dateien="$dateien secure-boot.pem"
fi
# shellcheck disable=SC2086 # Dateinamen ohne Leerzeichen
tar -C "$ziel" --owner=0 --group=0 --numeric-owner -cf "$ziel.tar" $dateien
echo "Fertig: Update-Paket $ziel.tar (zum Hochladen) und Ordner $ziel"
echo "SHA-256 des Pakets: $(sha256sum "$ziel.tar" | cut -d' ' -f1)"
