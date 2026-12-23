# Player-Image

Debian 13 (trixie) minimal für die Player (Spec 3.3): `cage` + Chromium im Kiosk-Modus, Agent als systemd-Dienst, Systempartition schreibgeschützt, automatische Updates nachts.

> **Stand:** Im Betrieb auf allen Playern. Gebaut wird über den Bau-Dienst aus der Verwaltung (Verwaltung › Updates › „Paket bauen“) oder lokal mit `build.sh`; `test.sh` prüft den Dateibaum (in der CI mit shellcheck). Agent und Oberfläche sind eigens getestet (`agent/`, `e2e/player`, `e2e/tests/zusammenspiel.spec.ts`).

## Aufbau

| Teil | Umsetzung |
|---|---|
| A/B-Aufteilung | Per Installations-Stick mit „Gerät behalten“ aufspielen. `lsblk -o NAME,SIZE,PARTLABEL`: ESP 1 GB, `infobildschirme-system-<Version>` und `_empty` je 6 GB, `infobildschirme-var` mit dem Rest. `findmnt /` zeigt die Partition mit der Version. `apt-mark showhold` listet die Kernel-Pakete. `systemctl status infobildschirme-gesund`: „Keine gezählten Startversuche – nichts zu prüfen.“; `ls /run/infobildschirme/gesund` existiert, sobald die Anzeige läuft |
| Image-Update | Update-Paket bauen, signieren und per SSH einspielen (siehe „Image-Update von Hand“). Danach startet der Player neu in der neuen Version: `findmnt /` und `cat /proc/cmdline` zeigen `infobildschirme-system-<neue Version>`, `journalctl -u infobildschirme-gesund -b` „Gesund nach … s.“; `lsblk -o NAME,PARTLABEL` zeigt die vorige Version auf der anderen Systempartition. Fehlerfall: ein Update, dessen Oberfläche nicht startet → drei Neustarts, dann wieder die vorige Version |
| Drehung | Display hochkant, Bildschirm in der Verwaltung auf „Hochformat, um 90° gedreht“: nach dem nächsten Manifest startet der Kiosk neu und zeigt hochkant; Kopfstand → „270°“. `Strg+Alt+I` zeigt „Drehung 90°“. Video im Hochformat ruckelfrei? |
| Installations-Stick | optional (`--installer`): eigenes kleines Debian-Image aus `installer/`, bringt das Player-Image gepackt mit und schreibt es nach Bestätigung auf den eingebauten Datenträger (siehe „Installations-Stick“) |
| Bau | [`mkosi`](https://github.com/systemd/mkosi) aus `mkosi.conf`, Partitionen aus `repart/` (`build.sh` setzt die Version in den Namen der Systempartition und in `root=PARTLABEL=…`), Dateien aus `dateien/` und lokal aus `lokal/`; `build.sh` baut vorher Agent und Oberfläche aus diesem Repository |
| Initrd | Eigenes Teil-Image `mkosi.images/initrd` (Stick: `installer/mkosi.images/initrd`) mit dem Inhalt der eingebauten Initrd von mkosi (`Include=mkosi-initrd`), aber ohne das Entfernen von `dpkg` am Ende. Grund: Mit den aktuellen Debian-13-Paketen brach der Bau dort ab („kmod.prerm: dpkg-maintscript-helper: not found“). Wird vor dem Image gebaut und liegt als `initrd.cpio.zst` neben ihm; im Bau-Log steht „Building initrd image“ statt „Building default initrd“ |
| Partitionen | A/B (Spec 6.6): ESP (1 GB, Bootmenü und je Version ein Kernel-Paket), System A (6 GB, ext4, **schreibgeschützt eingehängt**, Name `infobildschirme-system-<Version>`), System B (6 GB, leer für das nächste Update, Name `_empty`), Daten `/var` (Partitionsname `infobildschirme-var`, über `/etc/fstab` eingehängt; `systemd-repart` vergrößert sie beim Start auf den Rest des Datenträgers, `x-systemd.growfs` das Dateisystem) |
| Updates | `unattended-upgrades` zwischen 2 und 3 Uhr, Neustart 3:30 Uhr. Für die Dauer von `dpkg` hängt apt die Systempartition schreibbar ein (`apt.conf.d/05infobildschirme-readonly`) |
| Anzeige | `infobildschirme-kiosk.service`: `cage` auf tty1 startet Chromium (`--kiosk`, Wayland, VA-API) auf `http://127.0.0.1:8173/`; Profil im flüchtigen Laufzeitverzeichnis. Drehung laut Montage in der Verwaltung: Der Agent schreibt sie nach `/var/lib/infobildschirme-anzeige/drehung`, das Startskript dreht die Ausgänge mit `wlr-randr` |
| Agent | `infobildschirme-agent.service`, eigenes Konto, Daten in `/var/lib/infobildschirme` (Schlüssel, Kopplung, Manifest, Medien), Einstellungen in `/etc/infobildschirme/agent.env` |
| Konten | `infobildschirme-agent` und `kiosk` getrennt – der Browser kann die Schlüssel nicht lesen. Der Agent darf per polkit nur neu starten, den Kiosk-Dienst neu starten, das Update einspielen lassen und ein Bildschirmfoto aufnehmen lassen (`infobildschirme-screenshot.service` läuft als `kiosk` ohne Netz, schreibt nach `/run/infobildschirme-bild`). Für die Logs in der Diagnose ist er in der Gruppe `systemd-journal` (schickt nur eine feste Auswahl). Die Gruppe `it-admin` (Wartung per SSH) darf per `sudo` ohne Passwort alles als root; jeder Aufruf steht im Journal |
| Startbild | Plymouth mit eigenem Thema (`/usr/share/plymouth/themes/infobildschirme`): weißer Grund, Logo aus `lokal/` (beim Bau als PNG), Statuszeile über `infobildschirme-startstatus`. `plymouth-quit.service` beendet es kurz vor dem Kiosk (in 0.135.2 erst nach ihm: schwarzer Bildschirm, zurückgenommen). Danach zeigt die Oberfläche denselben Startbildschirm (weiß, Logo, „Anzeige startet …“), bis der Agent antwortet. Kurz schwarz bleibt nur der Moment zwischen Start von `cage` und erstem Bild von Chromium; bei einem Startfehler mit „Startfehler – bitte IT informieren“ |
| Rechnername | `player-` und die letzten vier Hex-Stellen der MAC der ersten kabelgebundenen Netzwerkkarte, z. B. `player-1f3e` (`infobildschirme-hostname.service`, bei jedem Start vor dem Netz); ohne Netzwerkkarte `player`. DHCP setzt keinen Namen |
| WLAN | optional, wo kein Kabel liegt, auch im Dauerbetrieb (siehe „WLAN“): `iwd` mit WPA2-PSK, DHCP über systemd-networkd; Kabel hat Vorrang (Routen-Metrik 100 statt 600) |
| Netz | DHCP am LAN, DNS über systemd-resolved (`/etc/resolv.conf` → Stub, fest im Image); eingehend nur SSH aus dem VPN-Netz (`/etc/nftables.conf`, Platzhalter `10.0.0.0/24`) oder über die Schnittstelle eines VPN-Clients auf dem Player (optional, siehe „VPN-Client“), nur mit Schlüssel, nur Gruppe `it-admin` |
| Zeit | `systemd-timesyncd`; Zeitzone `Europe/Berlin` (Zeitplan und Zertifikatsprüfung brauchen die richtige Uhrzeit) |

## Bauen

### Lokale Einstellungen

Was nur euch betrifft, gehört **nicht ins Repository**, sondern nach `os-image/lokal/` (steht in `.gitignore`). Der Ordner ist ein Abbild des Geräts: `lokal/etc/…` liegt im Image unter `/etc/…` und überschreibt die Vorgaben aus `dateien/`. Einzige Ausnahme ist `bau.conf`, die nur den Bau steuert.

> Dateien mit Zeilenende **LF** speichern (unter Windows: in WSL bearbeiten oder den Editor umstellen). Mit CRLF laufen Skripte wie `anmelden` nicht.

| Datei in `os-image/lokal/` | Inhalt |
|---|---|
| `etc/infobildschirme/agent.env` | Kopie von `dateien/etc/infobildschirme/agent.env` mit eurer `INFOBILDSCHIRME_SERVER_URL` |
| `etc/nftables.conf` | Kopie von `dateien/etc/nftables.conf` mit dem VPN-Netz der IT statt `10.0.0.0/24` |
| `usr/lib/sysusers.d/it.conf` | Konto für die IT, z. B. `u it - "IT" /run/it /bin/bash`, dazu `m it it-admin` (SSH und `sudo`) und `m it systemd-journal` (Protokolle ohne `sudo` lesen) |
| `etc/ssh/authorized_keys/<Konto>` | öffentliche SSH-Schlüssel der IT für dieses Konto, je Zeile einer |
| `etc/infobildschirme/logo.svg` | optional: Logo des Geräts (siehe „Logo“) |
| `etc/infobildschirme/update-wurzel.pem` | Wurzel-Zertifikat eurer CA (`wurzel.crt.pem`, **nur das Zertifikat**, nie den Schlüssel): Damit prüft der Player Image-Updates. Ohne die Datei kann das Image keine Updates einspielen; `--update` bricht dann ab |
| `bau.conf` | nur für den Bau, kommt nicht ins Image: VPN-Client und WLAN (siehe unten) |

### VPN-Client (optional)

Der Player kann selbst Teil eures VPN sein: Dann erreicht ihn die IT per SSH von überall, und Gateway und Verwaltung können nur im VPN erreichbar sein. Welcher Client es ist, steht **nur in `os-image/lokal/`**; das Repository enthält dafür nur allgemeine Bausteine.

| Datei in `os-image/lokal/` | Inhalt |
|---|---|
| `bau.conf` | `VPN_PAKETE` (Paketnamen), `VPN_DIENSTE` (systemd-Dienste, die beim Start laufen sollen), `VPN_SCHNITTSTELLE` (Netzwerk-Schnittstelle des Clients; SSH nur darüber), `VPN_UDP_PORT` (optional: eingehender UDP-Port für direkte Verbindungen), `VPN_SERVER` (optional: Adresse des VPN-Servers, z. B. `https://vpn.example.com`; die Geräte-Info prüft damit DNS und Erreichbarkeit von außerhalb des VPN), `VPN_STATUS` (optional, ab 0.134.0: Statusbefehl des Clients mit JSON-Ausgabe; die Geräte-Info zeigt damit, ob der Server direkt oder über ein Relay erreicht wird, siehe unten), `BEHALTEN` (Daten des Clients unter `/var`, z. B. `lib/vpn-client`; der Installations-Stick übernimmt sie bei „Gerät behalten“, siehe dort. Der Bau **leert diese Pfade im Image** – samt Kopplung und Anzeige –, damit kein Gerät die Identität eines anderen bekommt, z. B. wenn das Paket des Clients beim Installieren schon einen Schlüssel anlegt; liegen sie in `lokal/var/`, bricht der Bau ab. **Mit VPN-Client Pflicht** – ist `VPN_PAKETE` gesetzt und `BEHALTEN` leer, bricht der Bau ab) |
| `etc/infobildschirme/vpn-fehler.conf` | optional: eigene Muster für den Grund einer gescheiterten Anmeldung (Vorgabe im Image: allgemeine Fehlerwörter). Je Zeile erweiterter regulärer Ausdruck, TAB, Meldung; die erste passende Zeile gewinnt |
| `etc/apt/sources.list.d/vpn.sources` | Paketquelle des Clients mit `Signed-By: /usr/share/keyrings/vpn.gpg` |
| `usr/share/keyrings/vpn.gpg` | öffentlicher Schlüssel der Paketquelle (binär, `gpg --dearmor`). Fingerabdruck mit der Angabe des Herstellers vergleichen |
| `etc/apt/apt.conf.d/53vpn-unattended` | Paketquelle für die nächtlichen Updates freigeben (siehe unten) |
| `var/lib/infobildschirme-vpn/anmelden` | Skript, das das Gerät einmalig anmeldet (Exit-Code 0 = angemeldet) |
| `var/lib/infobildschirme-vpn/…` | was das Skript braucht, z. B. der Anmeldeschlüssel als Datei |

Beispiel `bau.conf` (Platzhalter):

```sh
VPN_PAKETE="vpn-client"
VPN_DIENSTE="vpn-client.service"
VPN_SCHNITTSTELLE="vpn0"
VPN_UDP_PORT="51820"
VPN_SERVER="https://vpn.example.com"
VPN_STATUS="vpn-client status --json"
```

Beispiel `anmelden` (Platzhalter – die Befehle hängen vom Client ab):

```sh
#!/bin/sh
set -eu
exec vpn-client login --server https://vpn.example.com \
  --key-file /var/lib/infobildschirme-vpn/schluessel
```

Beispiel `etc/apt/apt.conf.d/53vpn-unattended` (Platzhalter):

```
Unattended-Upgrade::Origins-Pattern {
        "origin=<o>,archive=<a>,site=vpn-pakete.example.com";
};
```

Die Werte stehen auf einem Rechner mit eingebundener Paketquelle in `apt-cache policy` (Zeile `release o=…,a=…`). Manche Paketquellen melden als Herkunft nur den Namen ihres Hosting-Produkts; dann `origin` immer mit `archive` und `site` kombinieren, sonst passt das Muster auch auf fremde Quellen. Die Liste wird mit den Debian-Quellen des Images zusammengeführt. Am Gerät prüfen: `unattended-upgrade --dry-run --debug 2>&1 | grep -i "allowed origins"`.

Ablauf am Gerät: Der Dienst `infobildschirme-vpn-anmelden` startet nach dem Netz und nach `VPN_DIENSTE`, führt `anmelden` aus und wiederholt das jede Minute, bis es klappt. Danach löscht er `/var/lib/infobildschirme-vpn/` samt Schlüssel. Der Client selbst speichert seine Daten auf der Datenpartition und wird nachts mit aktualisiert.

**Direkt oder über Relay (`VPN_STATUS`, ab 0.134.0):** Der Dienst `infobildschirme-vpn-weg` ruft den Befehl jede Minute als root auf (ohne Shell; nur einfache Argumente, keine Anführungszeichen). Er sucht in der JSON-Ausgabe die Geräte mit einem Feld `connectionType` und nimmt das, dessen Adresse, Name oder Netz zum Gateway passt (vor der Kopplung: zur Verwaltung). Gespeichert wird nur ein Wort (`direkt` oder `relay`) unter `/run/infobildschirme-vpn-weg/`; im Journal steht jeder Wechsel (`journalctl -u infobildschirme-vpn-weg`), nie die Ausgabe des Clients. Ohne `VPN_STATUS` läuft der Dienst nicht und die Geräte-Info zeigt nur „Verbunden“.

**Zum Anmeldeschlüssel:** Er steckt in jedem gebauten Image. Deshalb einen Schlüssel nehmen, der nur für wenige Geräte und wenige Tage gilt und die Geräte automatisch einer eigenen Gruppe zuordnet. Die Freigaben im VPN so setzen, dass Player nur Gateway und Verwaltung erreichen und nur die IT die Player per SSH. Das Image nach dem Ausrollen löschen.

Die Firewall-Regel setzt der Bau an der Zeile `# VPN-REGELN` in `etc/nftables.conf` ein. Eine eigene `nftables.conf` in `lokal/` muss diese Zeile behalten.

Hinweis: Die Geräte melden sich mit ihrem Rechnernamen an (`player-` und vier Stellen der MAC, siehe oben); so lassen sie sich im VPN dem Gerät zuordnen. Die Maschinen-ID ändert sich dagegen bei schreibgeschützter Wurzel mit jedem Start (siehe „Offen“); die Kennung des Clients bleibt auf der Datenpartition erhalten.

### WLAN (optional)

Kabel ist die erste Wahl; WLAN geht auch im Dauerbetrieb, wo kein Kabel liegt. In `os-image/lokal/bau.conf`:

```sh
WLAN_SSID="Test A"
WLAN_PASSWORT="geheim-und-lang"
```

| Regel | Warum |
|---|---|
| SSID 1–32 Zeichen, nur Buchstaben, Ziffern, Leerzeichen und `_ . + -` | der Name steht im Dateinamen und in der Einstellung des Agenten; ungewöhnliche Zeichen bricht der Bau ab |
| Passwort 8–63 druckbare ASCII-Zeichen | Vorgabe von WPA2-PSK |
| nur WPA2-/WPA3-Personal, kein Enterprise (802.1X) | eigene Zertifikate je Gerät wären ein eigenes Thema |

Der Bau legt nicht das Passwort ins Image, sondern den daraus abgeleiteten Schlüssel (PSK, `/var/lib/iwd/<SSID>.psk`, bei Sonderzeichen in der SSID `=<SSID in hex>.psk` – so sucht ihn `iwd`; nur root lesbar). Mit dem Schlüssel kommt man trotzdem ins WLAN – das Image also wie beim VPN-Schlüssel behandeln. Empfehlung: ein eigenes WLAN bzw. VLAN nur für Player, das nur Gateway, Verwaltung, DNS und NTP erreicht.

Firmware für gängige WLAN-Chips liegt im Image (Intel, Realtek, MediaTek/Ralink – z. B. USB-Sticks mit `mt76x0u`). Ob ein Stick erkannt wird: `journalctl -k -b | grep -iE "firmware|mt76|rtw|iwl"`; „failed to load …“ heißt, die Firmware-Datei fehlt im Image.

Für den Dauerbetrieb (ab 0.133.2): Das Funkmodul spart keinen Strom (`PowerSaveDisable=*` in `/etc/iwd/main.conf`) – im Stromsparbetrieb verlieren manche Karten und Sticks die Beacons des Access Points und trennen die Verbindung. Beim Wechsel des Access Points behält der Player Adresse und Routen (`IgnoreCarrierLoss=3s`), VPN und Downloads laufen weiter. Prüfen nach einer Stunde Betrieb: `journalctl -u iwd --since -1h | grep -c "reason: 4"` zählt Abbrüche, die vom Gerät selbst ausgehen (keine Beacons mehr), „DHCP lease lost“ sollte beim Wechsel nicht mehr im Journal stehen. Bleiben Abbrüche bei gutem Signal, liegt es meist an der Hardware: eingebaute Karte statt USB-Stick, den Stick mit USB-Verlängerung weg vom Metallgehäuse oder einen Stick mit externer Antenne nehmen.

Kabel und WLAN dürfen gleichzeitig verbunden sein; Verkehr geht dann übers Kabel. Die Funk-Region ist fest Deutschland (`cfg80211.ieee80211_regdom=DE`). Die Geräte-Info zeigt im Schritt „Netzwerk“ Name und Signalstärke (z. B. „WLAN „Test A“ verbunden · -62 dBm“; besser als -67 dBm ist gut, schlechter als -75 dBm wackelig). Der Rechnername kommt weiter von der kabelgebundenen Karte; ein Gerät ohne Kabelkarte heißt `player`.

### Display-Steuerung: RS232 (Samsung MDC) und HDMI-CEC

Der Agent stellt einmal nach dem Start fest, wie er das Display steuern kann, und auf Wunsch wieder („Display prüfen“ in der Diagnose). Etappe 1 (0.105.0) prüft und meldet, Etappe 2 (0.108.0) schaltet ein und aus, Etappe 3 (0.110.0) hält über RS232 alle 5 Minuten Strom und Eingang und weckt das Display nach dem Start. „Display prüfen“ fragt die IDs 0, 1 und die Broadcast-ID 0xFE.

- **RS232 (Samsung MDC):** Kabel von der seriellen Schnittstelle des Players (eingebaut `/dev/ttyS*` oder USB-Adapter) zu „RS232C IN“ des Displays, beim Display über den mitgelieferten Adapter. 9600 Baud, 8N1, Display-ID 0 oder 1, „Secured Protocol“ ist nur für LAN und spielt hier keine Rolle. Der Agent fragt alle echten Schnittstellen (`/sys/class/tty/ttyS*/type` ungleich 0, `/dev/serial/by-id/*`) mit einer reinen Statusabfrage und merkt sich die gefundene in `/var/lib/infobildschirme/display-mdc`. Fest einstellen (dann keine Suche): `INFOBILDSCHIRME_MDC_PORT=/dev/ttyS0` in `agent.env`.
- **HDMI-CEC:** das Gerät aus `INFOBILDSCHIRME_CEC_DEVICE`, sonst das erste `/dev/cec*`. Antwortet das Display nicht, am Display „Anynet+ (HDMI-CEC)“ einschalten.
- Der Agent ist dafür in den Gruppen `dialout` (serielle Schnittstellen) und `video` (CEC).
- **Schalten (0.108.0):** „Display aus/an“ und die Abschaltzeit gehen zuerst über RS232 (MDC-Befehl Strom), ohne Antwort über HDMI-CEC. Einmal je Display-Modell prüfen, dass es sich nach „Display aus“ über RS232 wieder einschalten lässt; falls nicht, in den Energie-Einstellungen des Displays die Standby-Optionen prüfen (Bezeichnung je nach Modell und Firmware).

### Notfall-Konsole und Bootmenü

Für den Fall, dass weder VPN noch SSH gehen, gibt es am Gerät eine Textkonsole – geschützt durch ein **Wartungspasswort** (Spec 3.3). In `os-image/lokal/bau.conf` steht nur sein Hash, in **einfachen** Anführungszeichen (sonst wertet die Shell die `$` aus):

```sh
# Hash erzeugen (Passwort wird abgefragt, erscheint nirgends):
#   mkpasswd -m yescrypt        (Paket whois)
#   openssl passwd -6           (SHA-512, wenn mkpasswd fehlt)
WARTUNG_PASSWORT_HASH='$y$j9T$...'
```

- Das Passwort selbst gehört in den Passwort-Tresor – lang und zufällig, denn es gilt für alle Player mit diesem Image. Wechseln: neuen Hash eintragen, Image bzw. Update bauen und ausrollen.
- Ohne `WARTUNG_PASSWORT_HASH` bleibt root gesperrt; dann gibt es am Gerät keine Anmeldung.
- Der Bau nimmt nur Hashes (`$y$…`, `$6$…`) und bricht bei einem Klartext-Passwort ab.

**Benutzen:** Tastatur anschließen, `Strg+Alt+F9` → Anmeldung als `root` mit dem Wartungspasswort (deutsche Tastaturbelegung, `infobildschirme-tastatur.service` lädt sie vor der Anmeldung). Danach erscheint das **Wartungsmenü** (`/usr/local/sbin/infobildschirme-wartung`, gestartet aus `/etc/profile.d/infobildschirme-wartung.sh`, nur auf tty9): `1` Zustand, `2` Prüfkette wie `Strg+Alt+I` (`infobildschirme-agent pruefen`), `3` Protokolle, `4` Anzeige neu, `5` Agent neu, `6` VPN neu, `7` DHCP erneuern, `8` Protokolle auf einen USB-Stick (FAT32/exFAT/NTFS/ext4, eingehängt mit `nosuid,nodev,noexec`, danach ausgehängt), `9` Shell (`exit` zurück ins Menü), `D` Display (prüfen, einschalten, Schalten testen: 10 s aus, dann an; ab 0.109.0), `N`/`A` Neustart/Ausschalten nach Rückfrage, `0` zurück zum Bild. Nach 10 Minuten ohne Eingabe meldet das Menü ab und schaltet auf tty1. Jede Auswahl steht im Journal (`journalctl -t infobildschirme-wartung`); die Zeit der Anmeldung merkt sich `/var/lib/infobildschirme-wartung/anmeldung`, der Agent schickt sie mit dem Heartbeat, und die Verwaltung zeigt „An der Notfall-Konsole angemeldet“ in der Diagnose. Kein Entkoppeln, kein Löschen von Daten im Menü. Ab 0.109.0 fragt das Menü den laufenden Agent über `/run/infobildschirme/konsole.sock` (Rechte `0600`, nur Agent und root; der Kiosk erreicht ihn nicht): `infobildschirme-agent konsole stand|display-pruefen|display-an|display-aus`. Punkt `1` zeigt so zusätzlich Gerät mit BIOS, Secure Boot, Display und Abbrüche, Punkt `2` den Stand des Displays. Andere Textkonsolen (`Strg+Alt+F2` …) haben keine Anmeldung. Startet das System nicht, bleibt das Startbild mit „Startfehler – bitte IT informieren“ stehen; der Rettungsmodus dahinter verlangt ebenfalls das Wartungspasswort (am Gerät noch zu prüfen, siehe Prüfliste).

**Bootmenü:** Es bleibt verborgen und lässt sich nicht bearbeiten (`/efi/loader/loader.conf`: `timeout 0`, `editor no`, `auto-firmware no`). Damit kann niemand beim Start Kernel-Parameter wie `systemd.debug-shell=1` setzen. Geräte, die vor dieser Version installiert wurden, bekommen die Datei beim ersten Start nach dem Update (`infobildschirme-bootmenue.service`, stellt sie auch wieder her, falls sie jemand ändert).

Ganz zu ist das Gerät erst mit **Firmware-Passwort und gesperrtem Start von USB** (je Gerät im BIOS/UEFI, siehe Prüfliste) – sonst kann jemand von einem eigenen Stick starten und die Datenpartition lesen. Dazu kommen Secure Boot und die verschlüsselte Datenpartition (nächste Abschnitte).

### Secure Boot mit eigenen Schlüsseln

Mit einem eigenen Schlüssel signiert der Bau `systemd-boot` und die Kernel-Pakete (UKI) von Image und Installations-Stick. Ist Secure Boot am Gerät an und stehen in der Firmware **nur unsere Schlüssel**, startet nichts anderes mehr – kein fremder Stick, kein veränderter Kernel, auch keine von Microsoft signierten Systeme (Entscheidung 12/2026).

**Schlüssel einmal anlegen** (RSA 2048 – größere Schlüssel nehmen manche Firmware nicht an):

```sh
mkdir -p os-image/lokal/secureboot && cd os-image/lokal/secureboot
openssl req -new -x509 -newkey rsa:2048 -nodes -sha256 -days 3650 \
  -subj "/CN=Infobildschirme Secure Boot/" -keyout db.key -out db.crt
chmod 0600 db.key
```

- Beide Dateien gehören zusätzlich in den Passwort-Tresor. Ohne `db.key` lässt sich kein Update mehr signieren, das die Geräte starten; ein neuer Schlüssel heißt: alle Geräte neu eintragen (Setup-Modus, siehe unten).
- Für den Bau-Dienst liegen sie in `deploy/bau-lokal/secureboot/` (wie die übrigen lokalen Einstellungen).
- Der Bau prüft, dass Schlüssel und Zertifikat zusammenpassen, nimmt `secureboot/` aus dem Image heraus und bricht ab, wenn der Schlüssel an anderer Stelle in `lokal/` liegt. Ohne die Dateien entsteht ein unsigniertes Image (Hinweis beim Bau); dann Secure Boot am Gerät aus lassen.
- mkosi legt PK, KEK und db aus dem Zertifikat auf die Startpartition (`loader/keys/auto/`).

**Am Gerät einschalten** (je Gerät einmal, am besten zusammen mit Firmware-Passwort und USB-Sperre):

1. Gerät mit dem Installations-Stick eines **signierten** Images neu installieren („Gerät behalten“ übernimmt Kopplung und VPN). Ein Image-Update reicht nicht: Es ersetzt nur das Kernel-Paket, nicht `systemd-boot`.
2. Im BIOS/UEFI **Secure Boot ausschalten** und die vorhandenen Schlüssel löschen („Clear/Delete all keys“, „Custom Mode“, „Setup Mode“ – je nach Hersteller). Entscheidend ist, dass der **Platform Key (PK)** weg ist.
   - **AMI Aptio** (häufig bei lüfterlosen Mini-PCs): Security › Secure Boot › **Secure Boot Mode: Custom**, dann **Factory Key Provision: Disabled** (sonst spielt das BIOS die Werksschlüssel beim nächsten Start wieder ein), dann Key Management › **Reset To Setup Mode** und bestätigen; die Frage nach „Restore Factory Defaults“ mit **No** beantworten.
   - Kontrolle vor dem Neustart im BIOS: „System Mode“ bzw. „Platform Key“ zeigt **Setup** bzw. **Not installed**. Im System: `sudo bootctl status` zeigt `Secure Boot: disabled (setup)`; steht dort nur `disabled`, hat das Löschen nicht gegriffen und `systemd-boot` trägt nichts ein.
   - Secure Boot **nicht** einschalten, bevor die Schlüssel eingetragen sind – sonst meldet die Firmware ein ungültiges Zertifikat und startet nicht (zurück: Secure Boot wieder aus).
3. Neu starten: `systemd-boot` trägt unsere Schlüssel ein (`secure-boot-enroll force` in `loader.conf`) und startet neu. Danach Secure Boot im BIOS einschalten, falls es nicht von selbst an ist.
4. Prüfen (Notfall-Konsole oder SSH): `sudo bootctl status` zeigt `Secure Boot: enabled (user)`. Die Startpartition hängt unter `/boot` und ist nur für root lesbar. Die Diagnose zeigt „An“ ab Agent 0.116.1.

**Risiko:** Ohne Microsoft-Schlüssel lädt die Firmware keine von Microsoft signierten Zusatzprogramme (Option-ROMs) mehr, etwa von Grafik- oder Netzwerkkarten. Bei eingebauter Intel-Grafik ist das in der Regel kein Problem, im schlimmsten Fall bleibt das BIOS-Bild dunkel. Deshalb zuerst an **einem** Gerät testen. Zurück: im BIOS die Werkseinstellung der Schlüssel wiederherstellen.

**Zertifikat läuft ab** (Erinnerung ab 0.126.0): Der Bau nennt das Ablaufdatum von `db.crt` und weist ab 12 Monaten vorher darauf hin. Ein Update-Paket nimmt das Zertifikat als `secure-boot.pem` mit (nur das Zertifikat, nicht im signierten Inhalt); Verwaltung › Updates zeigt je Version Ablaufdatum und Fingerabdruck und ab 12 Monaten vorher einen Hinweis.

- Die Firmware prüft beim Start nur die Signatur, nicht das Datum: Auch nach Ablauf starten die Player und nehmen Updates an.
- Ein neues Zertifikat (gleicher oder neuer Schlüssel) heißt: alle Geräte neu eintragen (Setup-Modus, wie oben). Deshalb nur erneuern, wenn es einen Grund gibt – etwa ein Werkzeug, das abgelaufene Zertifikate ablehnt, oder ein bekannt gewordener Schlüssel.
- Der Fingerabdruck in der Verwaltung zeigt, mit welchem Zertifikat ein Update gebaut wurde. Er muss bei allen Versionen gleich sein, sonst starten Geräte mit dem alten Eintrag das Update nicht: `openssl x509 -in db.crt -noout -fingerprint -sha256`.

### Maschinen-ID (ab 0.124.0)

Das Image hat keine `/etc/machine-id` (sonst hätten alle Geräte dieselbe). Ab 0.124.0 nimmt systemd die ID aus der Firmware (`systemd.machine_id=firmware` in der Kernel-Kommandozeile, also die UUID des Mainboards): je Gerät verschieden, fest über Neustarts und Image-Updates. Vorher war sie je Start neu – das Journal legte je Start einen Ordner an (`infobildschirme-journal-aufraeumen.service` löscht die Ordner alter IDs beim Start), und beim DHCP meldet sich der Player deshalb mit der MAC (`ClientIdentifier=mac`, 0.123.0).

**Prüfliste für neue Hardware:** `sudo cat /sys/class/dmi/id/product_uuid` an zwei Geräten derselben Serie vergleichen. Gleiche oder Platzhalter-UUIDs (z. B. `03000200-0400-0500-0006-000700080009`) gäben allen Geräten dieselbe Maschinen-ID – dann vor dem Einsatz melden.

### Datenpartition verschlüsseln (Stufe 3b, ab 0.123.0)

`/var` (Kopplung, Geräteschlüssel, VPN-Identität, Medien) liegt verschlüsselt mit LUKS2 auf der SSD. Den Schlüssel hält der TPM 2.0 und gibt ihn nur frei, wenn Secure Boot mit unseren Schlüsseln an ist (PCR 7). Ein BIOS-Update ändert daran nichts; der Schlüssel hängt nicht an der Firmware-Version (Entscheidung 12/2026). Kein Wiederherstellungsschlüssel: Auf `/var` liegt nichts, das der Player nicht neu holen kann.

**Ablauf** (`infobildschirme-daten.service` vor dem Einhängen von `/var`, Skript `/usr/local/sbin/infobildschirme-daten`):

- `/var` ist immer `/dev/mapper/infobildschirme-daten` (fstab): verschlüsselt geöffnet oder, solange unverschlüsselt, als einfache Abbildung der Partition (`dmsetup`).
- **Verschlüsseln an Ort und Stelle:** nur auf Geräten, die mit 0.123.0 oder neuer installiert wurden (Merker `/var/lib/infobildschirme-daten/verschluesseln` aus dem Image), sobald Secure Boot an ist (nicht im Setup-Modus) und ein TPM da ist. Zuerst eine Probe an einer Testdatei in `/run` (bindet der TPM an PCR 7 und gibt wieder frei?), dann Dateisystem um 32 MiB verkleinern, `cryptsetup reencrypt --encrypt --init-only`, TPM eintragen (`systemd-cryptenroll --tpm2-pcrs=7`), verschlüsseln mit Fortschritt im Startbild, den Startschlüssel aus dem Speicher wieder austragen. Ein Stromausfall mittendrin schadet nicht: Beim nächsten Start macht das Skript mit dem TPM weiter.
- **Öffnen:** mit dem TPM (`cryptsetup open --token-only`).
- **TPM gibt nichts frei, Secure Boot an** (Hauptplatine getauscht, TPM gelöscht, andere Schlüssel): Partition neu anlegen, mit `/usr/share/infobildschirme/var-vorlage.tar.zst` (Paketstatus, Ordner aus dem Image) füllen; der Player zeigt einen Kopplungscode, VPN neu anmelden.
- **TPM gibt nichts frei, Secure Boot aus:** nichts löschen. Das Startbild meldet „Secure Boot ist aus - die Daten bleiben verschlossen“; Secure Boot wieder einschalten genügt.
- Zustand für Diagnose und Wartungsmenü: `/run/infobildschirme-daten.json` (`verschluesselt`, `grund`: `vor-0.123`, `kein-tpm`, `secure-boot-aus`, `neu-angelegt`, `fehler: …`). Protokoll: `journalctl -u infobildschirme-daten`.

**Bestehende Geräte** (vor 0.123.0 installiert) bleiben unverschlüsselt; die Flotte zeigt „Daten nicht verschlüsselt“. Verschlüsseln: Stick eines Images ab 0.123.0, „Gerät behalten“; beim nächsten Start mit Secure Boot verschlüsselt der Player. Der Stick öffnet eine schon verschlüsselte Datenpartition für „Gerät behalten“ ebenfalls mit dem TPM – das klappt nur mit Secure Boot an und einem Stick, der mit demselben Schlüssel signiert ist. Erst nur lesend; wurde das Verschlüsseln unterbrochen, öffnet er sie schreibend (cryptsetup muss den letzten Abschnitt reparieren). Geht beides nicht, nennt die Meldung nach „Grund:“ den Fehler von cryptsetup (ab 0.133.4).

Während des Verschlüsselns wartet systemd auf `/var` so lange wie der Dienst (`x-systemd.device-timeout=3h` in `/etc/fstab`). **0.133.1 bis 0.133.3 warteten nur 90 s:** Das Gerät ging danach in den Notfallmodus („Enter root password for system maintenance“), oft nach einem Absturz des Startbilds, und jeder weitere Start brach wieder ab. Betroffene Geräte mit dem Stick ab 0.133.4 neu installieren und „Gerät behalten“ wählen, oder so lange aus- und einschalten, bis das Verschlüsseln in einem Start fertig wird.

**Am ersten Gerät prüfen** (noch nicht an echter Hardware getestet):

1. Neu installieren, Secure Boot einschalten, starten: Startbild zeigt den Fortschritt, danach läuft der Player; Diagnose › Datenpartition „Verschlüsselt“. `cryptsetup luksDump /dev/disk/by-partlabel/infobildschirme-var` zeigt ein Token `systemd-tpm2` mit PCR 7 und **keinen** Passwort-Slot.
2. Neustart: öffnet ohne Eingabe. Image-Update und Zurücksetzen: öffnet weiter.
3. Secure Boot aus: Startbild „Secure Boot ist aus …“, nichts gelöscht; wieder an: Player läuft mit seinen Daten.
4. Stick „Gerät behalten“ auf dem verschlüsselten Gerät: Kopplung bleibt.
5. Strom während des Verschlüsselns ziehen (zweites Gerät): nächster Start macht weiter.
6. Dauer bei voller SSD notieren (Handbuch nennt „einige Minuten“).

### Logo

**Einfacher:** Das Logo unter **Verwaltung › Darstellung** hochladen. Es kommt mit dem nächsten Abgleich auf alle Player und gilt dort vor dem Logo des Geräts – nur das Startbild nimmt weiter das Logo aus dem Image. Die folgenden Schritte braucht es nur für das Startbild.

Das Logo erscheint auf dem Startbild, auf der Rückfall-Anzeige (wenn gerade nichts anderes läuft), im Kopf der Vorlagen „Produktion im Fokus“ und „Monatsspielplan“ und in der Fußleiste der Layouts; auf der Rückfall-Anzeige mittig über Uhrzeit und Datum auf **weißem Hintergrund**, etwa ein Fünftel der kürzeren Bildschirmseite hoch (bei 1080p rund 200 px) und höchstens 60 % breit, proportional eingepasst. Ohne Logo zeigt der Player ein neutrales Zeichen.

| Anforderung | Warum |
|---|---|
| SVG, Dateiname `logo.svg` | andere Formate zeigt der Player nicht |
| höchstens 1 MB | größere Dateien übergeht der Agent (neutrales Zeichen) |
| `viewBox` im `<svg>`-Element | sonst skaliert das Logo nicht sauber |
| Schrift in Pfade umgewandelt | der Agent liefert das Logo als Bild mit strenger CSP aus: externe Schriften und Bilder werden nicht geladen |
| keine eingebetteten oder verlinkten Rastergrafiken | aus demselben Grund (am Gerät noch zu bestätigen) |
| dunkle Farbversion, wenig Rand | weißer Hintergrund; Leerraum verkleinert das sichtbare Logo |

Skripte und Animationen laufen nicht. Ein neues Logo braucht ein neues Image (Systempartition schreibgeschützt).

### Mit Docker (ohne Debian-Rechner)

Voraussetzung ist nur Docker: unter Linux die Docker Engine, unter Windows WSL2 mit Docker (siehe unten), unter macOS Docker Desktop. Aus dem Repository:

```sh
os-image/build-im-container.sh <Version>
```

Unter Windows den Befehl in WSL ausführen (Repository innerhalb von WSL auschecken, nicht unter `/mnt/c` – das ist deutlich schneller). Das Skript baut einmalig die Bau-Umgebung (`os-image/container/`: Debian 13 mit Node 24, Go und mkosi) und startet sie mit `--privileged` – mkosi braucht Root-Rechte für die Partitionen. Im Container wird der **eingecheckte Stand** gebaut (lokale Änderungen an versionierten Dateien zählen nicht), dazu `os-image/lokal/`. Ergebnis: `os-image/ausgabe/infobildschirme-player_<Version>.raw`. Pakete, Werkzeuge und – ab dem zweiten Bau – der Stand von Player und Stick direkt nach der Paketinstallation (mkosi `Incremental`) liegen im Docker-Volume `infobildschirme-image-cache`; ein zweiter Bau geht deutlich schneller. Eigene Dateien, Agent, Oberfläche und Skripte kommen bei jedem Bau neu dazu. Damit Pakete, vor allem der Kernel (der kommt nur mit neuen Images), nicht veralten, baut der Container den Zwischenspeicher nach spätestens **7 Tagen** neu auf; sofort mit `--frisch` (z. B. vor einem Release nach einer Sicherheitsmeldung zum Kernel). Ändert sich die Paketliste (`mkosi.conf`, `VPN_PAKETE`, WLAN), baut mkosi ihn ohnehin neu.

Nach jedem Bau prüft `uki-pruefen.sh`, dass in der Startpartition genau ein Kernel-Paket (UKI) unter `EFI/Linux` liegt – ohne startet das Image nicht. Scheitert der Bau, legt der Container das Image zur Fehlersuche als `…_fehlerhaft.raw` in `os-image/ausgabe/` ab (**nicht aufspielen**). Bau ohne Container: `build.sh` braucht dafür `mtools` und `python3`.

#### Unter Windows mit WSL

1. PowerShell als Administrator: `wsl --install -d Debian`, neu starten, in „Debian“ einen Benutzer anlegen.
2. Docker in WSL – entweder die Docker Engine direkt in Debian (kostenlos):
   ```sh
   printf '[boot]\nsystemd=true\n' | sudo tee /etc/wsl.conf   # danach in PowerShell: wsl --shutdown
   sudo apt update && sudo apt install -y docker.io git curl gnupg nano
   sudo usermod -aG docker "$USER"                               # Fenster neu öffnen
   docker run --rm hello-world
   ```
   oder Docker Desktop mit aktivierter WSL-Integration für „Debian“ (für Unternehmen ab einer gewissen Größe lizenzpflichtig).
3. Repository **im WSL-Dateisystem** auschecken (`cd ~ && git clone …`), nicht unter `/mnt/c` – sonst ist der Bau sehr langsam.
4. `os-image/lokal/` anlegen (siehe oben), Dateien mit LF.
5. `os-image/build-im-container.sh <Version>`
6. Image nach Windows kopieren (`cp os-image/ausgabe/*.raw /mnt/c/Users/<name>/Downloads/` oder im Explorer `\\wsl$\Debian\…`) und mit balenaEtcher schreiben; bietet Etcher `.raw` nicht an, in `.img` umbenennen.

### Auf einem Debian-Rechner

Auf Debian 13 (oder in einem Container mit Root-Rechten) mit `mkosi` ≥ 25, `go`, `pnpm` (für den Installations-Stick zusätzlich `zstd`):

```sh
sudo os-image/build.sh 0.1.0
```

Ergebnis: `os-image/infobildschirme-player_<Version>.raw`.

Beide Wege sind auf Wiederholbarkeit angelegt (feste Paketquelle trixie, `SOURCE_DATE_EPOCH` aus dem letzten Commit, Agent mit `-trimpath`). Bitgleiche Images setzen zusätzlich einen festen Paketstand voraus (Snapshot-Spiegel) – offen.

### Installations-Stick (eMMC und Geräte ohne ausbaubaren Datenträger)

Für Geräte, deren Datenträger sich nicht ausbauen lässt (fest verlöteter eMMC), oder um ohne Schrauben neu zu bespielen: Der Bau erzeugt mit `--installer` zusätzlich einen Stick, der das Player-Image mitbringt und am Gerät schreibt.

```sh
os-image/build-im-container.sh 0.140.0 --installer
```

Ergebnis neben dem Player-Image: `os-image/ausgabe/infobildschirme-installer_0.140.0.raw` (Stick ab 8 GB; das Player-Image liegt gepackt darauf). Mit balenaEtcher auf einen USB-Stick schreiben, Player per Boot-Menü vom Stick starten. Ein Stick aus einem signierten Image startet auch mit eingeschaltetem Secure Boot (eigene Schlüssel); ein unsignierter nur mit Secure Boot aus.

Am Gerät startet ein Assistent statt einer Anmeldung:

1. Er sucht **eingebaute** Datenträger (eMMC, NVMe, SATA). Was per USB hängt – auch der Stick selbst – und die Boot-/RPMB-Bereiche des eMMC (`mmcblk0boot0` …) bietet er nie an. Bei mehreren fragt er nach der Nummer.
2. Er zeigt Gerät, Größe und Modell. Ist darauf schon ein Player eingerichtet (Datenpartition `infobildschirme-var`), fragt er:
   - **1) Gerät behalten:** Er liest von der alten Datenpartition nur die Identität – Kopplung und Geräteschlüssel (`lib/infobildschirme` ohne Medien und Manifest), die Drehung und die Pfade aus `BEHALTEN` (z. B. die Daten des VPN-Clients) – in den Arbeitsspeicher. Fehlt die Kopplung oder ein Pfad aus `BEHALTEN`, bricht er ab, **bevor** er schreibt.
   - **2) Neu einrichten:** wie ein neues Gerät.

   Geschrieben wird erst, wenn `JA` eingetippt wird. Ist das Ziel kleiner als das Image, bricht er ab.
3. Schreiben, danach Prüfsumme vom Datenträger gelesen (nicht aus dem Zwischenspeicher) gegen die beim Bau berechnete. Bei „Gerät behalten“ legt er danach die Identität in die neue Datenpartition und löscht den Anmeldeschlüssel des neuen Images – das Gerät meldet sich nicht noch einmal im VPN an und muss nicht neu gekoppelt werden. Medien und Manifest lädt der Player beim Start neu; die Eigentümer der übernommenen Dateien setzt `systemd-tmpfiles` beim Start. Die neue Datenpartition findet er über ihren Namen in der gerade geschriebenen Partitionstabelle. Danach liest er sie noch einmal vom Datenträger und prüft, ob Kopplung und alle übernommenen Pfade dort liegen; nur dann meldet er „Kopplung und VPN übernommen“, sonst „ACHTUNG: Kopplung und VPN wurden NICHT übernommen“ mit dem Schritt und dem Grund (Partition nicht gefunden, Einhängen, Kopieren oder fehlender Pfad).
4. „Fertig … geschrieben und geprüft“: Stick abziehen, Enter schaltet aus. Bei jedem Fehler steht da, dass bzw. ob etwas geschrieben wurde.

Der Stick wird nie verändert und lässt sich für beliebig viele Geräte nutzen. Er enthält dasselbe wie das Player-Image – **auch den VPN-Anmeldeschlüssel und ggf. den WLAN-Schlüssel**: wie das Image behandeln und nach dem Ausrollen löschen. Mit „Neu einrichten“ meldet sich ein Gerät beim ersten Start neu an und muss gekoppelt werden; mit „Gerät behalten“ nicht. Fällt zwischen Schreiben und Übernahme der Strom aus, ist die Identität verloren (dann neu koppeln und im VPN neu anmelden).

### Image-Update über das Gateway

Das Bauen geht auch ohne eigenen Rechner direkt aus der Verwaltung (Verwaltung › Updates › „Paket bauen“, Bau-Dienst siehe [`deploy/README.md`](../deploy/README.md#bau-dienst-update-und-stick-aus-der-verwaltung)); `build.sh` bleibt für Tests und ohne Bau-Dienst.

Der Player holt sich freigegebene Updates selbst. `build.sh --update` legt dafür zusätzlich `infobildschirme-update_<Version>.tar` an und gibt dessen Prüfsumme aus. Dieses Paket in der Verwaltung unter **Verwaltung › Updates** hochladen: Der Server prüft und signiert es, die Prüfsumme steht zum Abgleich daneben. Dort auch freigeben (erst Ring 0, dann 1 und 2), Ring je Bildschirm setzen und den Stand sehen.

Ohne Browser geht dasselbe im Worker-Container auf dem Server (im Ordner mit `docker-compose.yml`; der Paketordner liegt z. B. unter `/opt/infobildschirme-updates/`):

```sh
cli() { docker compose run --rm --no-deps -T -v /opt/infobildschirme-updates:/updates:ro worker node build-dienste/update-cli.js "$@"; }
cli hochladen /updates/infobildschirme-update_0.12.1   # prüfen, signieren, ablegen (noch nicht freigegeben)
cli ring S-03 0                                        # Staging-Bildschirm in Ring 0 (Vorgabe: Ring 2)
cli freigeben 0.12.1 0                                 # erst Ring 0, später 1 (Pilot) und 2 (alle)
cli stand                                              # Ring, Version und Rückmeldung je Bildschirm
cli freigeben 0.12.1 zurueck                           # Freigabe zurückziehen
```

Der Player lädt und spielt nachts zwischen 1 und 3 Uhr ein (vor dem nächtlichen Neustart). Für das Staging-Gerät in `lokal/etc/infobildschirme/agent.env` `INFOBILDSCHIRME_UPDATE_SOFORT=1` setzen: dann sofort. Es geht auch einzeln aus der Verwaltung: Diagnose › Wiedergabe › „Update … jetzt einspielen“ oder Flotte › Sammelaktion „Update jetzt einspielen“. Die Verwaltung bzw. `cli stand` zeigt je Bildschirm `wartet`, `laedt`, `bereit`, `einspielen`, `aktuell`, `fehler` (mit Meldung) oder `zurueckgesetzt`. Eine Version, die fehlschlug oder zurückgesetzt wurde, versucht der Player nicht noch einmal – Fehler beheben und eine neue Version bauen.

### Agent-Update ohne Image

Der Player kann Agent und Oberfläche getrennt vom Betriebssystem aktualisieren (Spec 6.6), ab Image 0.135.0. Bauen über die Verwaltung („Paket bauen“, Agent-Paket) oder selbst:

```sh
os-image/build-im-container.sh <Version> --agent   # nur das Agent-Paket, ohne Image
```

Ergebnis: `os-image/ausgabe/infobildschirme-agent_<Version>.tar`, unter **Verwaltung › Updates** hochladen und freigeben wie ein Image. Im Worker-Container geht es ebenso: `cli hochladen /updates/infobildschirme-agent_<Version>`, dann `cli freigeben <Version> 0 agent`. Das Paket enthält nichts aus `lokal/`. Neue Debian-Pakete, Dienste, Rechte und der Kernel kommen weiter nur mit einem Image.

- **`dateien/usr/lib/infobildschirme/basis`** ist die Schnittstelle zwischen Image und Agent. Erhöhe die Zahl um 1, wenn der Agent etwas Neues vom Image braucht (Dienst, polkit-Regel, Programm, Datei).
- Laufende Version: `infobildschirme-agent version-aktiv`; Version im Image: `infobildschirme-agent -version`.
- Verlauf: `journalctl -u infobildschirme-agent-einspielen -u infobildschirme-agent-bestaetigen`.
- Zurück zum Agent des Images: als root `/var/lib/infobildschirme-agentpaket/stand.json` löschen und den Agent neu starten.

### Image-Update von Hand

Ohne Gateway (z. B. ein Gerät, das das Gateway nicht erreicht) spielt die IT ein Update von Hand per SSH ein.

1. **Bauen** (Version höher als auf dem Gerät: drei Zahlen, zusammen höchstens 13 Zeichen):
   ```sh
   os-image/build-im-container.sh <Version> --update
   ```
   Ergebnis: Ordner `os-image/ausgabe/infobildschirme-update_<Version>/` mit `system.raw.zst`, `kernel.efi` und `inhalt.json` (Prüfsummen, noch nicht signiert). Ohne `/var` – also ohne VPN-Anmelde- und WLAN-Schlüssel.
2. **Signieren** auf dem Server, im Worker-Container (dort liegt das Manifest-Zertifikat). Den Ordner auf den Server kopieren, dann im Ordner mit `docker-compose.yml`:
   ```sh
   docker compose run --rm --no-deps -T -v /pfad/infobildschirme-update_<Version>:/update:ro \
     worker node build-dienste/update-cli.js signieren /update > /pfad/infobildschirme-update_<Version>/update.json
   ```
   Das prüft Prüfsummen und das entpackte System und gibt „Signiert: Update <Version> …“ aus. Ohne gültige Prüfsummen wird nichts signiert.
3. **Aufs Gerät** (per SSH als IT-Konto über das VPN):
   ```sh
   tar -C /pfad/infobildschirme-update_<Version> -cf - update.json system.raw.zst kernel.efi \
     | ssh it@player-1f3e 'sudo tar -C /var/lib/infobildschirme-update -xf -'
   ssh it@player-1f3e 'sudo infobildschirme-agent update-pruefen && sudo systemctl start infobildschirme-update'
   ```
   `update-pruefen` prüft Signatur (gegen `update-wurzel.pem`) und Prüfsummen, ohne etwas zu schreiben. Der Dienst schreibt in die freie Systempartition (dauert einige Minuten), prüft sie vom Datenträger und startet den Player neu. Bei einem Fehler startet er **nicht** neu: `journalctl -u infobildschirme-update`.
4. **Nach dem Neustart** prüft `infobildschirme-gesund` die neue Version (bis 10 Minuten). Ab 0.138.0 gehört dazu ein Bildschirmfoto, das ein Bild zeigt; `journalctl -u infobildschirme-agent | grep "Prüfung nach dem Update"` zeigt das Ergebnis. Klappt das nicht, startet der Player neu; nach drei Versuchen nimmt das Bootmenü die vorige Version. Das Paket danach löschen: `sudo rm /var/lib/infobildschirme-update/*`.

Abgelehnt wird: falsche Signatur oder fremde Wurzel, veränderte Dateien, dieselbe Version wie die laufende, ein Gerät ohne A/B-Aufteilung, und solange die laufende Version noch nicht bestätigt ist (Gesundheitsprüfung nach dem letzten Update läuft).

## Prüfliste für neue Hardware

1. Image auf einen USB-Stick oder direkt auf die SSD schreiben: `sudo dd if=infobildschirme-player_<Version>.raw of=/dev/sdX bs=4M conv=fsync status=progress` (oder zuerst in einer VM: `mkosi qemu`). Unter Windows mit einem Werkzeug, das Abbilder 1:1 schreibt, z. B. balenaEtcher.
2. Mini-PC per LAN und HDMI anschließen, starten. **Erwartet:** nach dem Start erscheint ohne Anmeldung der Kopplungscode (sechs Zeichen).
3. In der Verwaltung unter „Bildschirme → Koppeln“ den Code eingeben. **Erwartet:** der Code verschwindet, Logo/Uhr/Datum erscheinen; in der Verwaltung wird der Bildschirm „Online“.
4. Bild und Video hochladen, Playlist zuweisen. **Erwartet:** Inhalte laufen nach kurzer Zeit; Video ruckelfrei.
5. **Netz weg:** LAN-Kabel ziehen. **Erwartet:** Wiedergabe läuft weiter, Uhrzeit-Wechsel (Einträge, Abschaltzeit) funktionieren; nach dem Einstecken wieder „Online“.
6. Strom ziehen und wieder einstecken. **Erwartet:** startet ohne Eingriff, spielt sofort den letzten Stand (auch ohne Netz).
7. Befehle „Identifizieren“, „Seite neu laden“, „Player neu starten“ aus der Verwaltung.
8. Prüfen und notieren (per SSH als IT-Konto; `sudo` ohne Passwort):

| Prüfpunkt | Befehl / Vorgehen |
|---|---|
| VA-API aktiv | `vainfo`; in Chromium `chrome://gpu` („Video Decode: Hardware accelerated“) – sonst Flags in `usr/local/bin/infobildschirme-chromium` anpassen oder Plan B mpv (Spec 3.3) |
| CPU-Last und Temperatur bei 1080p-Video | `top`, Temperatur in der Verwaltung (Warnung ab 70 °C) |
| Display-Steuerung | Kabel RS232 an „RS232C IN“, Player neu starten: nach etwa 20 s im Journal `Display prüfen: ✓ Display per RS232 (MDC) an ttyS…` (`journalctl -u infobildschirme-agent -b | grep Display`); Diagnose › System zeigt „RS232 (Samsung MDC)“ mit Modell und Eingang. Kabel ab, „Display prüfen“: „✗ Kein Display per RS232“. Player ohne serielle Schnittstelle: „✗ Keine serielle Schnittstelle“. Mit CEC-Display: „✓ Display per CEC“. In der Diagnose „Display aus“: Meldung „Display aus per RS232 …“, das Display geht in den Standby; „Display an“ weckt es wieder. Bleibt es aus: Standby-Einstellung am Display prüfen |
| HDMI-CEC vorhanden | `ls /dev/cec*`, `cec-ctl -d /dev/cec0 --playback`, dann `--standby` / `--image-view-on`. Viele Mini-PCs haben **kein** CEC: dann `INFOBILDSCHIRME_CEC_DEVICE` in `agent.env` leeren (Bild bleibt in der Abschaltzeit schwarz) und Steuerung per LAN/RS-232 des Displays klären |
| Schreibschutz | `findmnt /` zeigt `ro`; `touch /usr/test` scheitert |
| Updates | `sudo unattended-upgrade -d` – läuft durch, danach ist `/` wieder `ro`; Kernel-Update übersteht den Neustart; mit VPN-Client erscheint dessen Paketquelle unter „Allowed origins“ |
| Watchdog | `sudo pkill chromium` – der Kiosk startet neu; Oberfläche „einfrieren“ (`kill -STOP`) – nach etwa 90 Sekunden Neustart des Kiosks |
| Installations-Stick | Stick am Gerät mit eMMC starten: Assistent zeigt nur `/dev/mmcblk0` (nicht den Stick, nicht `boot0`/`boot1`), Größe und Modell stimmen. Etwas anderes als `JA` → „Abgebrochen. Nichts geschrieben.“. Mit `JA`: Fortschritt, dann „geschrieben und geprüft“. Stick ab, Player startet vom eMMC. Gerät mit eingebauter SSD und eMMC → Auswahl per Nummer |
| WLAN | Image mit `WLAN_SSID`/`WLAN_PASSWORT`, Kabel ziehen: nach wenigen Sekunden „Online“ über WLAN, Geräte-Info „Netzwerk ✓ WLAN „…“ verbunden · -NN dBm“. Falsches Passwort → „Netzwerk ✗ kein Kabel, WLAN „…“ nicht verbunden“. Kabel wieder einstecken → Verkehr übers Kabel (`ip route`: Metrik 100 vor 600) |
| Netztests | Per SSH oder in der Shell der Notfall-Konsole (ab 0.134.0): `sudo ping -c 3 -M do -s 1472 <Router>` (großes Paket, unzerteilt) und `sudo tracepath -n <Server>` (MTU auf dem Weg) laufen |
| Geräte-Info | Tastatur anschließen, `Strg+Alt+I`: Prüfkette von Netzwerk bis Gateway. Kabel ziehen (ohne WLAN) → „Netzwerk ✗ kein Netzwerkkabel erkannt“, Rest „nicht geprüft“. Falscher Anmeldeschlüssel → „VPN-Anmeldung ✗ fehlgeschlagen: Anmeldedaten ungültig oder abgelaufen (n Versuche)“. TCP zum VPN-Server in der Firewall sperren → „VPN-Server ✗ Zeitüberschreitung“ mit Hinweis auf die Firewall. NTP sperren → „Uhrzeit !“. Mit `VPN_STATUS`: „VPN-Verbindung ✓ Verbunden (…), direkt zum Server“ bzw. „über Relay zum Server“. `T` prüft sofort neu; schließt mit `Esc` und nach einer Minute. `Strg+Shift+I` öffnet **keine** Entwicklerwerkzeuge |
| Notfall-Konsole | Image mit `WARTUNG_PASSWORT_HASH`: `Strg+Alt+F9` zeigt eine Anmeldung, root mit dem Wartungspasswort klappt, falsches Passwort nicht; `Strg+Alt+F2` zeigt keine Anmeldung; `Strg+Alt+F1` führt zurück zum Kiosk. Ohne Hash: Anmeldung als root scheitert. `systemctl rescue` in der Notfall-Konsole: Der Rettungsmodus fragt nach dem Wartungspasswort |
| Bootmenü | Beim Start eine Taste halten (z. B. Leertaste): Das Menü erscheint, `e` öffnet **keinen** Editor; kein Eintrag „Reboot into Firmware“. `loader/loader.conf` auf der Startpartition enthält `editor no`. Datei auf einem alten Gerät löschen → nach dem nächsten Start wieder da |
| Secure Boot | Image und Stick mit `lokal/secureboot/` bauen (Meldung „Secure Boot: Image und Stick werden signiert.“). Ein Gerät neu installieren, im BIOS alle Schlüssel löschen, neu starten: Gerät startet ein zweites Mal von selbst, `bootctl status` zeigt `Secure Boot: enabled (user)`. BIOS-Bild bleibt sichtbar. Fremder Stick (z. B. ein Linux-Live-System) startet nicht, auch bei erlaubtem USB-Start. Image-Update auf diesem Gerät startet weiter. Unsignierter Stick startet nicht |
| Firmware-Sperre | Im BIOS/UEFI ein Passwort setzen, nur von der internen Platte starten, Start von USB aus; danach startet ein fremder Stick nicht. Für den Installations-Stick die Sperre kurz aufheben |
| Tastatur | Schon im Passwortfeld der Notfall-Konsole (`Strg+Alt+F9`) deutsch: Ein Passwort mit `y`/`z` klappt. In der Shell: `y`/`z`, `ß`, `-` und `/` liegen wie auf einer deutschen Tastatur; `systemctl status infobildschirme-tastatur` ist `active (exited)` ohne Fehler; `sudo dumpkeys -C /dev/tty9 | grep -m1 '^keycode  21'` zeigt `z` (US-Layout: `y`); `cat /etc/vconsole.conf` (Verweis auf `/etc/default/keyboard`) zeigt `KEYMAP="de-latin1-nodeadkeys"` |
| Wartungsmenü | Nach der Anmeldung auf tty9 erscheint das Menü (keine Shell). `2` zeigt die Prüfkette wie `Strg+Alt+I`; `4` startet die Anzeige neu (Bild kommt nach wenigen Sekunden wieder); `8` mit FAT32-Stick: Ordner mit `journal.txt` u. a., „Der Stick kann jetzt ab.“; ohne Stick Hinweis. `9` öffnet eine Shell, `exit` führt ins Menü zurück. `N` und dann `n`: kein Neustart. 10 Minuten nichts tippen → zurück zum Bild. In der Diagnose des Bildschirms steht „An der Notfall-Konsole angemeldet“; mit gezogenem Kabel anmelden, Kabel wieder einstecken → Eintrag kommt nach, mit der Uhrzeit der Anmeldung. Rettungsmodus (`systemctl rescue`) zeigt weiter eine Shell, kein Menü |
| Rechnername | `hostname` zeigt `player-` und die letzten vier Stellen der MAC (`ip link`); gleicher Name im VPN und beim DHCP-Server |
| Kiosk ohne Browser-Leisten | keine Übersetzungs-Leiste, keine Anmelde- oder Passwort-Abfragen (Richtlinien in `/etc/chromium/policies/managed/`) |
| Startbild | nach dem BIOS-Logo weißer Grund mit Logo und Statuszeile, ohne schwarze Lücke bis zum Kiosk; Logo scharf und nicht verzerrt (Hoch- und Querformat) |
| Datenpartition | `findmnt /var` zeigt die Partition `infobildschirme-var` (beschreibbar); `df -h /var` nach dem zweiten Start etwa so groß wie der freie Rest des Datenträgers |
| SSH | nur aus dem VPN-Netz bzw. über die Schnittstelle des VPN-Clients und nur mit Schlüssel erreichbar; `sudo -n true` klappt ohne Passwort, `journalctl -b` zeigt ohne `sudo` alle Protokolle |
| VPN-Client | Gerät erscheint nach dem ersten Start im VPN; `/var/lib/infobildschirme-vpn/` ist danach gelöscht |
| Start bis zum ersten Bild | Zeit messen |

## Bericht: reicht `cage` aus Debian?

Debian 13 liefert `cage` 0.2.0 (mit wlroots 0.18). Für den Kiosk wird nur gebraucht: ein Fenster bildschirmfüllend, kein Cursor, Start aus einem systemd-Dienst – das kann diese Version. Ein eigener Bau ist **nicht nötig**; der Kiosk läuft im Betrieb damit. Bei neuen Displays prüfen: Ausgabe in 1080p auf 4K-Panels (cage nimmt die bevorzugte Auflösung des Displays; falls nötig per Kernel-Parameter `video=HDMI-A-1:1920x1080@60` festlegen).

## Offen

- **TPM:** Der Geräteschlüssel liegt als Datei in `/var/lib/infobildschirme/schluessel` (Modus 0600, eigenes Konto). Die TPM-Anbindung folgt mit echter Hardware; die Schnittstelle steht (`agent/internal/keystore`).
- Verschlüsselte Datenpartition: noch nicht an echter Hardware geprüft (Prüfliste unten im Abschnitt Verschlüsselung).
