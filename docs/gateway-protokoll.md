# Player-Protokoll (Version 1)

Beschreibung für den Agent auf dem Player (Etappe 1, Phase 5). Grundlage: Spec 3.2, 6.1–6.3, 6.5 und 6.7. Quelltext: `apps/server/src/lib/server/kopplung.ts`, `apps/server/src/lib/server/gateway/`.

## 1. Koppeln (HTTPS über den Reverse Proxy)

Der Agent hat noch kein Zertifikat. Er erzeugt im TPM ein Schlüsselpaar (EC P-256), eine CSR und einen Code mit 6 Zeichen aus `ABCDEFGHJKMNPQRSTUVWXYZ23456789` und zeigt den Code am Display.

### Anfrage

`POST https://signage.example.com/api/player/v1/kopplung`

```json
{
  "code": "AB3K7M",
  "csr": "-----BEGIN CERTIFICATE REQUEST-----\n…",
  "geraetekennung": "<SHA-256 des Endorsement-Schlüssels, 64 Zeichen hex>"
}
```

| Antwort | Bedeutung |
|---|---|
| `201 {"abholToken": "…", "gueltigBis": "<ISO-Zeit>"}` | Anfrage gespeichert. Der Code gilt 15 Minuten. |
| `400 {"fehler": "…", "code": "code_ungueltig" \| "kennung_ungueltig" \| "csr"}` | Eingabe prüfen |
| `409 {"code": "code_vergeben"}` | Ein anderes Gerät wartet mit diesem Code: neuen Code erzeugen, erneut senden |
| `429` | Zu viele Anfragen (je Adresse und je Gerätekennung) |
| `503` | Koppeln ist auf dem Server nicht eingerichtet |

Eine neue Anfrage desselben Geräts ersetzt seine ältere wartende Anfrage.

### Abholen

Der Agent fragt alle 5 Sekunden nach, bis die IT bestätigt hat:

`POST https://signage.example.com/api/player/v1/kopplung/abholen` mit `{"abholToken": "…"}`

| Antwort | Bedeutung |
|---|---|
| `200 {"status": "wartend"}` | Noch nicht bestätigt |
| `200 {"status": "bestaetigt", "zertifikat": "<Gerätezertifikat + Zwischen-CA, PEM>", "wurzel": "<Wurzel-Zertifikat, PEM>", "gateway": "wss://gateway.signage.example.com:8443/v1/verbinden"}` | Zertifikat (nur einmal!) speichern, dann verbinden |
| `410 {"status": "abgelaufen"}` | Code abgelaufen: neuen Code anzeigen und neu anfragen |
| `410 {"status": "abgelehnt"}` | Anfrage ersetzt oder schon abgeholt |
| `404` | Unbekanntes Token |

Das Gerätezertifikat gilt 1 Jahr, `CN` und der URI-Name `urn:infobildschirme:player:<id>` tragen die Player-ID.

Ein **gesperrtes Gerät** bekommt auf die Anfrage `403 {"code": "gesperrt"}` und keinen Code; der Agent fragt stündlich wieder.

### Erneuern

Ab 30 Tagen vor Ablauf erzeugt der Agent einen neuen Schlüssel und fragt:

`POST https://signage.example.com/api/player/v1/zertifikat` mit

```json
{ "zertifikat": "<aktuelles Gerätezertifikat, PEM>", "csr": "<CSR des neuen Schlüssels>",
  "geraetekennung": "<64 hex>", "zeit": "2027-06-01T10:00:00Z", "signatur": "<base64>" }
```

`signatur` ist ECDSA/SHA-256 (DER) mit dem **aktuellen** Schlüssel über `infobildschirme-erneuerung\n<zeit>\n<csr>`. Der Server prüft: Zertifikat von der eigenen Zwischen-CA mit `clientAuth`, aktueller und gültiger Fingerabdruck eines aktiven Players (keine Nachfrist), gespeicherte Gerätekennung, Signatur, Zeit höchstens 5 Minuten daneben, neuer Schlüssel.

| Antwort | Bedeutung |
|---|---|
| `200 {"zertifikat": "<neu + Zwischen-CA>", "gueltigBis": "…"}` | Gateway mit dem neuen Zertifikat prüfen, dann umschalten (Agent startet neu) |
| `400` | Anfrage ungültig (Zeit, CSR, gleicher Schlüssel) – später erneut |
| `403` | Abgelaufen, gesperrt, ersetzt oder unbekannt – neu koppeln |
| `429` | Ratenbegrenzung |

Das bisherige Zertifikat bleibt bis zu seinem Ablauf gültig.

### Neu koppeln

Lehnt das Gateway das Zertifikat ab (`403`) oder ist es abgelaufen, fragt der Agent wie beim Koppeln an (gleiche Gerätekennung), spielt weiter und meldet `zustand: "neu_koppeln"` mit Code an die Oberfläche (klein im Sicherheitsrand). Die IT bestätigt „Neu koppeln“ am Bildschirm; der Agent holt das Zertifikat ab und startet neu.

## 2. Verbindung zum Gateway (WebSocket, mTLS)

- Adresse aus `gateway`, TLS 1.3, Client-Zertifikat = Gerätezertifikat mit Kette, Vertrauensanker = **nur** das Wurzel-Zertifikat aus der Abholung (nicht die System-CAs).
- Pfad `/v1/verbinden`. Das Gateway prüft Kette, `clientAuth`, Ablauf, Sperrliste und ob das Zertifikat zum aktiven Player gehört. Abgelehnt: HTTP 401 (kein gültiges Zertifikat) oder 403 (gesperrt, ersetzt, unbekannt; der Agent verbindet dann nicht neu).
- Nachrichten sind JSON-Textrahmen mit `"v": 1`, höchstens 64 KiB. Binärrahmen und ungültige Nachrichten werden ignoriert; nach 5 ungültigen trennt das Gateway.

### Player → Gateway

| Typ | Inhalt | Wann |
|---|---|---|
| `hello` | `{"v":1,"typ":"hello","version":"0.1.0","image":"<Image-Kennung>"}`. Ab Agent 0.107.0 zusätzlich `geraet` (`{"hersteller":"…","modell":"…","version":"…","board":"…","bios":"…","bios_datum":"JJJJ-MM-TT","cpu":"…","ram_mb":8000,"ssd_gb":128}`, alle Felder optional, Texte nur aus `A–Z a–z 0–9`, Leerzeichen und `. _ + ( ) / , : @ -`; Platzhalter der Firmware wie „To be filled by O.E.M.“ lässt der Agent weg). Der Server speichert es am Player und protokolliert ein anderes Modell oder BIOS als `geraet_geaendert` | direkt nach dem Verbinden |
| `heartbeat` | `{"v":1,"typ":"heartbeat","messwerte":{"temperatur_c":48,"speicher_belegt_prozent":20,"signal_dbm":-55,"laufzeit_s":3600,"manifest_version":"…","netz":{"art":"kabel","schnittstelle":"enp2s0","adresse":"10.0.0.23/24","router":"10.0.0.1","geschwindigkeit":"1 Gbit/s","vpn":"verbunden","vpn_adresse":"100.64.0.5/16"},"display":{"steuerbar":true,"aus":false},"wiedergabe":{"zustand":"playlist","playlist_id":"…","playlist":"Foyer","folie":2,"folien":5}}}` (alle Felder optional, keine weiteren erlaubt; dazu `netz` und `wiedergabe`). `latenz_ms` sendet der Player nicht: Das Gateway misst die Latenz selbst (Ping/Pong) und ergänzt sie. Ab Agent 0.69.0 zusätzlich `start` (`{"grund":"befehl"|"sauber"|"unerwartet"|"erststart","zeit":"<ISO>"}`), `uhr_ms` (Uhr des Players in ms seit 1970; das Gateway speichert daraus `uhr_abweichung_s` gegen die eigene Uhr, halbe Latenz abgezogen) und `hdmi` (`{"verbunden":true,"modell":"…","modus":"1920x1080"}`, Modell höchstens 13 Zeichen aus `A–Z a–z 0–9 . _ -`, sonst lässt der Agent es weg). Ab Agent 0.70.0: Startgründe `update` und `watchdog`, `wiedergabe.folie_seit` (ISO-Zeit des letzten Folienwechsels) und `gesundheit` (`{"ui_neustarts":0,"ui_fehler":0,"bilder_verworfen":0,"bild":{"zustand":"ok"|"schwarz"|"haengt"|"kein_foto","geprueft":"<ISO>"}}`, Zähler seit dem Start des Agents, `bild` erst nach der ersten Prüfung, `kein_foto` ab Agent 0.134.2). Ab Agent 0.71.0: `verbindung` (`abbrueche_24h`, `dns_ok`, `dns_ms`, `wlan_kanal`, `wlan_mhz`), `hardware` (`drosselungen`, `takt_prozent`, `dateisystem_fehler`, `io_fehler`, `wurzel_schreibgeschuetzt`, `ssd` mit `gesund`, `verschleiss_prozent`, `medienfehler`, `geprueft`) und `sync` (`letzter_abgleich`, `offen_dateien`, `offen_bytes`, `pruefsummenfehler`, `letzter_fehler` – 12 Zeichen des Hashes). `verlust_prozent` sendet der Player nicht: Das Gateway zählt unbeantwortete Pings selbst. Ab Agent 0.101.0: `wartung` (`{"anmeldung":"<ISO>"}`, letzte Anmeldung am Wartungsmenü der Notfall-Konsole; fehlt ohne Anmeldung, nie `null`). Jede neue Zeit steht einmal als `konsole_angemeldet` im Protokoll. Ab Agent 0.105.0: `display.steuerung` (`{"art":"mdc"|"cec"|"keine","modell":"…","an":true,"eingang":"HDMI 1","temperatur_c":41,"geprueft":"<ISO>"}`, Ergebnis der letzten Display-Prüfung; Modell höchstens 40 Zeichen aus `A–Z a–z 0–9 . _ -` und Leerzeichen, Eingang höchstens 20 aus Buchstaben, Ziffern, Leerzeichen). Ab Agent 0.110.0: `display.korrektur` (`{"zeit":"<ISO>","art":"an"|"standby"|"eingang","eingang":"HDMI 1","vorher":"HDMI 2"}`, letzte Korrektur des Display-Wächters; Eingänge wie bei `steuerung`). Der Server übernimmt `display.steuerung.eingang` bei `art` `mdc`, solange am Bildschirm noch kein Eingang gesetzt ist. Ab Agent 0.108.0: `display.steuerbar` ist auch mit RS232 (MDC) wahr, nicht nur mit HDMI-CEC. Ab Agent 0.107.0: `verbindung.abbrueche_2h` (Abbrüche der letzten zwei Stunden, ohne geplante Trennungen). Ab Agent 0.106.0: `hardware.secure_boot` (`an`, `aus` oder `setup` aus den UEFI-Variablen `SecureBoot`/`SetupMode`; fehlt ohne UEFI) | alle 30 Sekunden |
| `ack` | `{"v":1,"typ":"ack","id":"<Befehls-ID>","ok":true,"meldung":"…"}` | nach jedem Befehl |
| `update_stand` | `{"v":1,"typ":"update_stand","version":"0.13.0","zustand":"laedt","meldung":"…"}` (beim Laden zusätzlich `"bytes":…,"gesamt":…`: geladene Bytes auf dem Datenträger und Gesamtgröße; der Server speichert sie nur, wenn `bytes` ≤ `gesamt`) – `zustand`: `wartet`, `laedt`, `bereit`, `einspielen`, `aktuell`, `fehler`, `zurueckgesetzt`; läuft die neue Version schon, ist ihre Gesundheitsprüfung aber noch offen, bleibt es bei `einspielen` (ab Agent 0.140.0; der Server zeigt „Wird geprüft“); `meldung` optional (höchstens 300 Zeichen); `art`: `image` (Vorgabe, wenn das Feld fehlt) oder `agent` für das Agent-Paket aus `agent_update` | wenn das Manifest ein Update nennt: nach dem Verbinden und bei jeder Änderung: mit dem Heartbeat und zusätzlich alle 5 Sekunden, wenn sich etwas geändert hat (Fortschritt beim Laden alle 2 Sekunden gemessen) |

### Gateway → Player

| Typ | Inhalt |
|---|---|
| `command` | `{"v":1,"typ":"command","id":"<uuid>","befehl":"neu_laden" \| "neu_starten" \| "identifizieren" \| "screenshot" \| "logs" \| "testbild" \| "display_aus" \| "display_an" | "update_jetzt" \| "update_erneut" \| "selbsttest" \| "prozesse" \| "display_pruefen"}` (`display_pruefen`, ab Agent 0.105.0: stellt fest, ob das Display über RS232 – Samsung MDC – oder HDMI-CEC steuerbar ist, nur lesende Abfragen; `ack` mit ✓/✗-Zeilen wie beim Selbsttest, `ok`, wenn mindestens ein Weg geht; `selbsttest`: prüft DNS des Servers, Zeit-Sync, freien Speicher, HDMI-Signal, Zertifikat und Inhalte, das `ack` trägt eine Zeile mit ✓/✗ je Prüfung, `ok` nur, wenn alles stimmt; `update_jetzt`: lädt und spielt das freigegebene Update sofort ein statt im Nacht-Fenster, `ack` mit Grund, wenn nicht möglich; `update_erneut` (ab Agent 0.122.0): vergisst Fehler oder Zurücksetzen der freigegebenen Version und versucht sie erneut, `ack` mit Grund, wenn dort kein Fehler vermerkt ist; `testbild`, `display_aus`/`display_an`; `screenshot` und `logs`: Der Agent lädt erst hoch, dann kommt das `ack`) |
| `manifest` | `{"v":1,"typ":"manifest","version":"<32 Hex-Zeichen>"}` – direkt nach `hello` (aktueller Stand) und bei jeder neuen Version. Weicht die Version vom geladenen Manifest ab: Manifest holen (Abschnitt 3) |

### Schließen

| Code | Bedeutung | Agent |
|---|---|---|
| 4001 | Neue Verbindung desselben Players | nichts tun |
| 4002 | Ungültige Nachrichten | Fehler protokollieren, neu verbinden |
| 4003 | Gesperrt | nicht neu verbinden; weiter den letzten Stand spielen |
| 4004 | Zeitüberschreitung (90 Sekunden ohne Nachricht) | neu verbinden |
| 1012 | Server startet neu (ab 0.107.0) | neu verbinden; zählt nicht als Verbindungsabbruch |

Der Agent wartet höchstens 90 Sekunden auf **irgendeinen** Rahmen; jeder Rahmen, auch der Ping des Gateways alle 15 Sekunden, startet die Wartezeit neu (ab 0.107.0; vorher endete eine ruhige Verbindung nach 90 Sekunden und zählte als Abbruch). Als Abbruch zählt jedes Ende einer Verbindung außer 1001, 1012 und Sperre; `verbindung.abbrueche_2h` nennt die der letzten zwei Stunden.

Nach Verbindungsabbruch verbindet der Agent mit wachsender Pause neu (1 s bis 30 s, dazu bis zu 50 % Zufall; ab 0.135.1, vorher bis 5 min). Ohne Verbindung spielt er den letzten Stand weiter.

## 3. Manifest holen (HTTPS, mTLS)

`GET https://gateway.signage.example.com:8443/v1/manifest` – gleiche TLS-Einstellungen und Zertifikatsprüfung wie beim WebSocket.

| Antwort | Bedeutung |
|---|---|
| `200` mit Umschlag (unten), `ETag: "<version>"` | Aktuelles Manifest |
| `304` | Unverändert (Anfrage mit `If-None-Match: "<version>"`) |
| `404 {"code":"kein_manifest"}` | Für den Bildschirm gibt es noch kein Manifest: Rückfall zeigen |
| `401` / `403` | Zertifikat ungültig / gesperrt, ersetzt oder unbekannt |

### Umschlag

```json
{
  "version": "0123456789abcdef0123456789abcdef",
  "erstellt_am": "2027-01-13T10:00:00.000Z",
  "inhalt": "{\"abschaltzeit\":…}",
  "signatur": "<base64, ECDSA P-256 / SHA-256, DER>",
  "zertifikat": "-----BEGIN CERTIFICATE-----\n… (Signatur-Zertifikat, dann Zwischen-CA)"
}
```

### Prüfen, bevor umgeschaltet wird

1. Kette: erstes Zertifikat von der Zwischen-CA signiert, Zwischen-CA von der **Wurzel-CA aus der Kopplung**, beide gültig; Zwischen-CA ist eine CA; das erste Zertifikat hat den Verwendungszweck `codeSigning` (1.3.6.1.5.5.7.3.3).
2. Signatur über die UTF-8-Bytes von `inhalt` (genau diese Bytes, nicht neu formatieren).
3. `version` = erste 32 Hex-Zeichen von SHA-256(`inhalt`).
4. `inhalt` parsen und gegen das Schema prüfen (`packages/manifest`, `manifestSchema`).
5. Alle Dateien aus `dateien` laden und ihre SHA-256 prüfen, erst dann umschalten. Schlägt etwas fehl: alten Stand behalten.

### Inhalt (Schema 1)

| Feld | Bedeutung |
|---|---|
| `schema` | `1` |
| `bildschirm` | `id`, `kuerzel` (`S-01`), `name`, `ausrichtung` (`quer`/`hoch`), `aufloesung` (`breite`, `hoehe` in Pixeln, bei hoch gedreht), `zeitzone` (`Europe/Berlin`) |
| `layout` | Etappe 1: `{"art":"vollbild","zonen":[{"id":"haupt"}]}` |
| `abschaltzeit` | `{"aus_ab":"23:00","an_um":"06:00","wochenende":false}` oder `null`; optional `"verlaengern":true` (bei Vorstellungen ab Einlass bis 30 Minuten nach Ende an); dazu `spielstaetten` (nur deren Vorstellungen zählen) |
| `zeitplan` | Standard-Einträge: `id`, `art` `"standard"`, `modus` `"fest"`, `playlist_id`, `tage` (1 = Montag … 7 = Sonntag), `von`, `bis` (`HH:MM`, `bis` auch `24:00`; Ende vor Beginn = über Mitternacht), `gueltig_ab`, `gueltig_bis` (`JJJJ-MM-TT` oder `null`). Außerdem `modus` `"spielplan"` (ohne `von`/`bis`) und Sonder-Einträge: `id`, `art` `"sonder"`, `playlist_id`, `datum`, `von`, `bis` (am selben Tag) |
| `vorstellungen` | optional: `beginn`, `ende` (ISO 8601) der Vorstellungen in den Spielstätten der Einträge „Bei Vorstellung“ und der verlängerten Abschaltzeit, ab gestern, je mit `spielstaette`; ohne Ende in der API 3 Stunden |
| Filter je Folie | Einträge `"modus":"spielplan"` tragen `spielstaetten`; Vorlagen-Folien `fokus` tragen optional `spielstaetten`, `monat` optional `spielstaetten` und `sparten` (fehlt oder leer = alle) |
| `einlass_minuten` | optional: Einlass vor Beginn (Einstellung des Bereichs) |
| `ausnahmen` | optional: `id`, `von`, `bis` (`JJJJ-MM-TT`, ganze Tage), `wirkung` (`aus`/`rueckfall`/`wochenplan`), `gruppe` (nur für die Gruppe dieses Bildschirms; geht einer für den Bereich vor) |
| `playlists` | `id`, `name`, `folien`: `id`, `art` (`bild`/`video`), `dauer_ms`, `datei` (SHA-256 der Fassung für diese Ausrichtung); auch `art` `"kampagne"` mit `kampagne` (ID in `kampagnen`) statt `datei` |
| `kampagnen` | optional: `id`, `ab` (ISO 8601, ab wann), `von`, `bis` (`JJJJ-MM-TT`, `bis` auch `null`), `tageszeit` (`ganztags`/`ab16`/`vor_vorstellung`), `inhalt` (`{"art":"bild"\|"video","datei":"<sha256>"}` oder `{"art":"fokus","folie":{…Fokus-Folie…}}`), `einblendung` (`{"art":"text","text":"…"}`, `{"art":"termine","kartenstatus":true}` oder `null`), `termine` (`beginn`, `terminart`, `kartenstatus` der kommenden Vorstellungen). Der Agent prüft nur die Verweise; ob eine Kampagne gerade läuft, rechnet die Player-Oberfläche (`kampagneLaeuft`) |
| `dateien` | `sha256`, `groesse` (Bytes), `mime` (`image/webp`, `video/mp4`) |
| `update` | optional: Umschlag des Image-Updates für diesen Bildschirm (gleicher Aufbau wie der Manifest-Umschlag; `inhalt` mit `art` `"infobildschirme-update"`, `version`, `system` und `kernel` mit `sha256` und `groesse`). Der Agent prüft ihn gegen das Wurzel-Zertifikat **im Image** (Spec 6.6) |
| `agent_update` | optional: Umschlag eines Agent-Updates (gleicher Aufbau; `inhalt` mit `art` `"infobildschirme-agent-update"`, `version`, `basis` (Mindeststand des Images) und `paket` mit `datei` `"agent.tar.gz"`, `sha256`, `groesse`). Geprüft wie `update` (Spec 6.6). Nur für Player, deren Image das Feld kennt: Ältere Oberflächen lehnen das Manifest sonst ab. Der Server sendet es deshalb erst, wenn das Gerät ein Image ab 0.135.0 meldet, das älter als das Paket ist. |

Was gerade läuft, rechnet der Player mit `aufloesen(planAus(manifest), jetzt)` aus `packages/schedule` und `packages/manifest` (Spec 9.2): Notfall → Einblendung; Sonder-Eintrag → Playlist (auch in der Abschaltzeit); Ausnahme am Tag → aus oder Rückfall; Abschaltzeit (außer bei Verlängerung durch eine Vorstellung) → aus; Eintrag aus dem Spielplan während einer Vorstellung ab Einlass → Playlist; fester Eintrag → Playlist; sonst Rückfall.

### Dateien laden

`GET https://gateway.signage.example.com:8443/v1/dateien/<sha256>` – nur Dateien aus dem aktuellen Manifest des Bildschirms.

| Antwort | Bedeutung |
|---|---|
| `200` | ganze Datei, `ETag: "<sha256>"`, `Accept-Ranges: bytes` |
| `206` mit `Content-Range` | Rest ab einer Stelle (Anfrage mit `Range: bytes=<start>-`), zum Fortsetzen |
| `416` | Start hinter dem Dateiende: Teil-Datei verwerfen, neu laden |
| `404` | nicht im Manifest dieses Bildschirms oder unbekannt |
| `429` | zu viele Anfragen (600 je Player und Minute), `Retry-After` beachten |

Ebenso die beiden Dateien des Updates, das `update` nennt (`application/octet-stream`).

Der Agent lädt in `<sha256>.part`, setzt nach einem Abbruch dort fort, prüft Größe und SHA-256 der ganzen Datei und benennt erst dann um. Stimmt etwas nicht, wird die Datei verworfen. Umgeschaltet wird erst, wenn alle Dateien des neuen Manifests da sind.

## 4. Der Agent auf dem Player

Umsetzung in `agent/` (Go, nur Standardbibliothek). Auf `127.0.0.1:8173` bedient er den Kiosk – nur von diesem Gerät erreichbar (Loopback und lokaler `Host`):

| Pfad | Zweck |
|---|---|
| `GET /` | Player-Oberfläche (`apps/player-web`) |
| `GET /api/status` | `zustand` (`koppeln`, `bereit`, `gesperrt`), `code`, `manifest_version`, `neu_laden` (Zähler), `identifizieren_bis`, `testbild_bis`, `logo`, `agent` |
| `GET /api/manifest` | Inhalt des aktiven, geprüften Manifests |
| `GET /medien/<sha256>` | Datei aus dem aktiven Manifest (mit `Range`) |
| `GET /logo` | eigenes Logo vom Gerät, falls vorhanden |
| `POST /api/lebenszeichen` | `{"zustand":"playlist"\|"rueckfall"\|"aus"\|"koppeln"\|"notfall","playlist_id":"…","playlist":"…","folie":2,"folien":5}` alle 15 Sekunden und bei jedem Wechsel des Zustands: Watchdog, Display aus/an und Wiedergabe für die Diagnose; geprüft: Zustand fest, Playlist-ID als UUID, Name höchstens 80 Zeichen ohne Steuerzeichen, Folie ≤ Folien ≤ 500 |

Verhalten: Nach HTTP 403 oder Schließen mit 4003 verbindet der Agent nicht neu und spielt den letzten Stand weiter. Meldet sich die Oberfläche 90 Sekunden nicht, startet der Agent den Kiosk neu. In der Abschaltzeit (`zustand: "aus"`) schaltet er das Display aus, danach wieder an.

## 5. Status in der Verwaltung (Spec 6.2)

| Status | Bedingung |
|---|---|
| Online | Meldung in den letzten 2 Minuten, Messwerte im Rahmen |
| Warnung | Meldung vor 2 bis 5 Minuten, oder Temperatur über 70 °C, Speicher über 90 % belegt, Signal unter −80 dBm |
| Offline | keine Meldung seit mehr als 5 Minuten |
| Noch nie verbunden | gekoppelt, aber noch keine Meldung |
| Gesperrt | Zertifikat widerrufen |

**Hochladen zu einem Befehl (HTTPS mit mTLS):** `POST /v1/screenshot` (JPEG, höchstens 5 MB) und `POST /v1/logs` (JSON `{"zeilen":[{"t":"<RFC 3339>","p":0–7,"q":"<Dienst oder kernel>","m":"<Meldung, höchstens 400 Zeichen>"}]}`, höchstens 3.000 Zeilen, 2 MB), jeweils mit Kopf `X-Befehl: <Befehls-ID>`. Angenommen nur für einen gesendeten Befehl genau dieser Art an den Bildschirm des Players, jünger als 10 Minuten, einmal: `204`; sonst `409`, ungültig `400`, kein JPEG `415`, zu groß `413`. Logs: Journal der letzten Stunde der eigenen Dienste und der VPN-Dienste, vom Kernel nur Warnungen und schlimmer.

Befehle ohne Ergebnis nach 60 Sekunden gelten in der Anzeige als „Nicht zugestellt“.
