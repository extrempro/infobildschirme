#!/bin/sh
# Prüft nach dem Bau, dass in der Startpartition genau ein Kernel-Paket (UKI) unter
# EFI/Linux liegt (Spec 6.6): Das Bootmenü startet nur UKIs, und das Update-Paket nimmt genau
# dieses. Ohne UKI startet das Image nicht – dann lieber kein Image als ein kaputtes.
# Häufige Ursache: Der UEFI-Stub (linuxx64.efi.stub aus systemd-boot-efi) fehlte im Image,
# dann baut mkosi kein UKI.
# Aufruf: uki-pruefen.sh <player.raw>   Braucht python3 und mtools (mdir).
set -eu
if [ $# -ne 1 ]; then
  echo "Aufruf: $0 <player.raw>" >&2
  exit 2
fi
raw="$1"
hier="$(cd "$(dirname "$0")" && pwd)"
export MTOOLS_SKIP_CHECK=1
if ! command -v mdir > /dev/null; then
  echo "Fehler: mtools fehlt (mdir). Installieren: apt install mtools" >&2
  exit 1
fi
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
esp="$(python3 "$hier/partition.py" "$raw" typ c12a7328-f81f-11d2-ba4b-00a0c93ec93b)"
dd if="$raw" iflag=skip_bytes,count_bytes skip="${esp% *}" count="${esp#* }" bs=4M status=none > "$tmp/esp.img"
mdir -b -i "$tmp/esp.img" ::/EFI/Linux 2> /dev/null | grep -i '\.efi$' > "$tmp/kernel" || true
anzahl="$(wc -l < "$tmp/kernel")"
if [ "$anzahl" -ne 1 ]; then
  echo "Fehler: In der Startpartition liegt nicht genau ein Kernel-Paket (UKI) unter EFI/Linux, sondern $anzahl." >&2
  echo "Ohne UKI startet das Image nicht. Inhalt der Startpartition:" >&2
  mdir -/ -i "$tmp/esp.img" ::/ >&2 || true
  exit 1
fi
echo "Kernel-Paket: $(sed 's|^::/||' "$tmp/kernel")"
