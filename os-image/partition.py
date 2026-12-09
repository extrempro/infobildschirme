"""Gibt Anfang und Länge (Bytes) einer Partition aus einem GPT-Abbild aus.

Aufruf: python3 partition.py <abbild> name <Partitionsname>
        python3 partition.py <abbild> typ <Typ-GUID>
Für build.sh --update (Systempartition und Startpartition aus dem gebauten Image).
"""

import struct
import sys
import uuid

SEKTOR = 512


def partitionen(datei):
    with open(datei, "rb") as f:
        f.seek(SEKTOR)
        kopf = f.read(92)
        if kopf[:8] != b"EFI PART":
            raise SystemExit("Fehler: kein GPT-Abbild")
        start, anzahl, groesse = struct.unpack_from("<QII", kopf, 72)
        f.seek(start * SEKTOR)
        tabelle = f.read(anzahl * groesse)
    for i in range(anzahl):
        e = tabelle[i * groesse : (i + 1) * groesse]
        typ = uuid.UUID(bytes_le=e[:16])
        if typ.int == 0:
            continue
        erste, letzte = struct.unpack_from("<QQ", e, 32)
        name = e[56:128].decode("utf-16-le").split("\0", 1)[0]
        yield str(typ), name, erste * SEKTOR, (letzte - erste + 1) * SEKTOR


def main():
    if len(sys.argv) != 4 or sys.argv[2] not in ("name", "typ"):
        raise SystemExit(__doc__)
    datei, art, wert = sys.argv[1:]
    treffer = [
        (anfang, laenge)
        for typ, name, anfang, laenge in partitionen(datei)
        if (name == wert if art == "name" else typ == wert.lower())
    ]
    if len(treffer) != 1:
        raise SystemExit(f"Fehler: {len(treffer)} Partitionen mit {art} {wert}")
    print(*treffer[0])


main()
