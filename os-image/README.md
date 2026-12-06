# Player-Image

Debian 13 (trixie) minimal für die Player (Spec 3.3): `cage` + Chromium im Kiosk-Modus, Agent als systemd-Dienst, Systempartition schreibgeschützt, automatische Updates nachts.

> **Stand:** Etappe 1, Phase 5. Die Image-Definition ist geschrieben, aber **noch nie gebaut und nie auf Hardware gestartet** – in der Entwicklungsumgebung gibt es weder Root-Rechte für `mkosi` noch Zugriff auf die Debian-Spiegel. Der erste Bau und der Test am Mini-PC stehen aus (Abschnitt „Test am Mini-PC“). Agent und Oberfläche selbst sind getestet (`agent/`, `e2e/player`, `e2e/tests/zusammenspiel.spec.ts`).

## Aufbau

| Teil | Umsetzung |
|---|---|
| Bau | [`mkosi`](https://github.com/systemd/mkosi) aus `mkosi.conf`, Partitionen aus `mkosi.repart/`, Dateien aus `dateien/` und lokal aus `lokal/`; `build.sh` baut vorher Agent und Oberfläche aus diesem Repository |
| Partitionen | ESP (512 MB), System (6 GB, ext4, **schreibgeschützt eingehängt**), Daten `/var` (Rest des Datenträgers) |
| Updates | `unattended-upgrades` zwischen 2 und 3 Uhr, Neustart 3:30 Uhr. Für die Dauer von `dpkg` hängt apt die Systempartition schreibbar ein (`apt.conf.d/05infobildschirme-readonly`) |
| Anzeige | `infobildschirme-kiosk.service`: `cage` auf tty1 startet Chromium (`--kiosk`, Wayland, VA-API) auf `http://127.0.0.1:8173/`; Profil im flüchtigen Laufzeitverzeichnis |
| Agent | `infobildschirme-agent.service`, eigenes Konto, Daten in `/var/lib/infobildschirme` (Schlüssel, Kopplung, Manifest, Medien), Einstellungen in `/etc/infobildschirme/agent.env` |
| Konten | `infobildschirme-agent` und `kiosk` getrennt – der Browser kann die Schlüssel nicht lesen. Der Agent darf per polkit nur neu starten und den Kiosk-Dienst neu starten |
| Netz | DHCP am LAN; eingehend nur SSH aus dem VPN-Netz (`/etc/nftables.conf`, Platzhalter `10.0.0.0/24`), nur mit Schlüssel, nur Gruppe `it-admin` |
| Zeit | `systemd-timesyncd`; Zeitzone `Europe/Berlin` (Zeitplan und Zertifikatsprüfung brauchen die richtige Uhrzeit) |

## Bauen

### Lokale Einstellungen

Was nur euch betrifft, gehört **nicht ins Repository**, sondern nach `os-image/lokal/` (steht in `.gitignore`). Der Ordner wird beim Bau über die Vorgaben aus `dateien/` gelegt – gleiche Pfade wie im Image:

| Datei in `os-image/lokal/` | Inhalt |
|---|---|
| `etc/infobildschirme/agent.env` | Kopie von `dateien/etc/infobildschirme/agent.env` mit eurer `INFOBILDSCHIRME_SERVER_URL` |
| `etc/nftables.conf` | Kopie von `dateien/etc/nftables.conf` mit dem VPN-Netz der IT statt `10.0.0.0/24` |
| `etc/ssh/authorized_keys/<Konto>` | öffentliche SSH-Schlüssel der IT; dazu ein Konto in der Gruppe `it-admin` |
| `etc/infobildschirme/logo.svg` | optional: Logo für die Rückfall-Anzeige |

### Mit Docker (ohne Debian-Rechner)

Voraussetzung ist nur Docker: unter Linux die Docker Engine, unter Windows Docker Desktop mit WSL2, unter macOS Docker Desktop. Aus dem Repository:

```sh
os-image/build-im-container.sh 0.1.0
```

Unter Windows den Befehl in WSL ausführen (Repository innerhalb von WSL auschecken, nicht unter `/mnt/c` – das ist deutlich schneller). Das Skript baut einmalig die Bau-Umgebung (`os-image/container/`: Debian 13 mit Node 24, Go und mkosi) und startet sie mit `--privileged` – mkosi braucht Root-Rechte für die Partitionen. Im Container wird der **eingecheckte Stand** gebaut (lokale Änderungen an versionierten Dateien zählen nicht), dazu `os-image/lokal/`. Ergebnis: `os-image/ausgabe/infobildschirme-player_0.1.0.raw`. Paket- und Werkzeug-Cache liegen im Docker-Volume `infobildschirme-image-cache`; ein zweiter Bau geht deutlich schneller.

### Auf einem Debian-Rechner

Auf Debian 13 (oder in einem Container mit Root-Rechten) mit `mkosi` ≥ 25, `go`, `pnpm`:

```sh
sudo os-image/build.sh 0.1.0
```

Ergebnis: `os-image/infobildschirme-player_0.1.0.raw`.

Beide Wege sind auf Wiederholbarkeit angelegt (feste Paketquelle trixie, `SOURCE_DATE_EPOCH` aus dem letzten Commit, Agent mit `-trimpath`). Bitgleiche Images setzen zusätzlich einen festen Paketstand voraus (Snapshot-Spiegel) – offen.

## Test am Mini-PC

1. Image auf einen USB-Stick oder direkt auf die SSD schreiben: `sudo dd if=infobildschirme-player_0.1.0.raw of=/dev/sdX bs=4M conv=fsync status=progress` (oder zuerst in einer VM: `mkosi qemu`). Unter Windows mit einem Werkzeug, das Abbilder 1:1 schreibt, z. B. balenaEtcher.
2. Mini-PC per LAN und HDMI anschließen, starten. **Erwartet:** nach dem Start erscheint ohne Anmeldung der Kopplungscode (sechs Zeichen).
3. In der Verwaltung unter „Bildschirme → Koppeln“ den Code eingeben. **Erwartet:** der Code verschwindet, Logo/Uhr/Datum erscheinen; in der Verwaltung wird der Bildschirm „Online“.
4. Bild und Video hochladen, Playlist zuweisen. **Erwartet:** Inhalte laufen nach kurzer Zeit; Video ruckelfrei.
5. **Netz weg:** LAN-Kabel ziehen. **Erwartet:** Wiedergabe läuft weiter, Uhrzeit-Wechsel (Einträge, Abschaltzeit) funktionieren; nach dem Einstecken wieder „Online“.
6. Strom ziehen und wieder einstecken. **Erwartet:** startet ohne Eingriff, spielt sofort den letzten Stand (auch ohne Netz).
7. Befehle „Identifizieren“, „Seite neu laden“, „Player neu starten“ aus der Verwaltung.
8. Prüfen und notieren:

| Prüfpunkt | Befehl / Vorgehen |
|---|---|
| VA-API aktiv | `vainfo`; in Chromium `chrome://gpu` („Video Decode: Hardware accelerated“) – sonst Flags in `usr/local/bin/infobildschirme-chromium` anpassen oder Plan B mpv (Spec 3.3) |
| CPU-Last und Temperatur bei 1080p-Video | `top`, Temperatur in der Verwaltung (Warnung ab 70 °C) |
| HDMI-CEC vorhanden | `ls /dev/cec*`, `cec-ctl -d /dev/cec0 --playback`, dann `--standby` / `--image-view-on`. Viele Mini-PCs haben **kein** CEC: dann `INFOBILDSCHIRME_CEC_DEVICE` in `agent.env` leeren (Bild bleibt in der Abschaltzeit schwarz) und Steuerung per LAN/RS-232 des Displays klären |
| Schreibschutz | `findmnt /` zeigt `ro`; `touch /usr/test` scheitert |
| Updates | `sudo unattended-upgrade -d` – läuft durch, danach ist `/` wieder `ro`; Kernel-Update übersteht den Neustart |
| Watchdog | `sudo pkill chromium` – der Kiosk startet neu; Oberfläche „einfrieren“ (`kill -STOP`) – nach etwa 90 Sekunden Neustart des Kiosks |
| SSH | nur aus dem VPN-Netz und nur mit Schlüssel erreichbar |
| Start bis zum ersten Bild | Zeit messen |

## Bericht: reicht `cage` aus Debian?

Debian 13 liefert `cage` 0.2.0 (mit wlroots 0.18). Für den Kiosk wird nur gebraucht: ein Fenster bildschirmfüllend, kein Cursor, Start aus einem systemd-Dienst – das kann diese Version. Ein eigener Bau ist nach jetzigem Stand **nicht nötig**. Am Gerät zu bestätigen: Ausgabe in 1080p auf 4K-Panels (cage nimmt die bevorzugte Auflösung des Displays; falls nötig per Kernel-Parameter `video=HDMI-A-1:1920x1080@60` festlegen) und Hochformat (Drehung per `wlr-randr` oder am Display).

## Offen (nicht in dieser Phase)

- **TPM:** Der Geräteschlüssel liegt als Datei in `/var/lib/infobildschirme/schluessel` (Modus 0600, eigenes Konto). Die TPM-Anbindung folgt mit echter Hardware; die Schnittstelle steht (`agent/internal/keystore`).
- Secure Boot, verschlüsselter Datenträger, USB- und BIOS-Sperre (Spec 3.3) – brauchen die Zielgeräte.
- WLAN (Spec 20: später), Updates von Agent und Oberfläche in Ringen (Etappe 3), Screenshots (`grim`, Etappe 3).
- Gleiche Maschinen-ID auf allen Geräten vermeiden: Das Image wird ohne `/etc/machine-id` ausgeliefert; bei schreibgeschützter Wurzel vergibt systemd sie je Start neu. Am Gerät prüfen, ob eine feste Kennung auf der Datenpartition nötig ist.
