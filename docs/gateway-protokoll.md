# Player-Protokoll (Version 1)

Beschreibung für den Agent auf dem Player (Etappe 1, Phase 5). Grundlage: Spec 3.2 und 6.1–6.3. Quelltext: `apps/server/src/lib/server/kopplung.ts`, `apps/server/src/lib/server/gateway/`.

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

## 2. Verbindung zum Gateway (WebSocket, mTLS)

- Adresse aus `gateway`, TLS 1.3, Client-Zertifikat = Gerätezertifikat mit Kette, Vertrauensanker = **nur** das Wurzel-Zertifikat aus der Abholung (nicht die System-CAs).
- Pfad `/v1/verbinden`. Das Gateway prüft Kette, `clientAuth`, Ablauf, Sperrliste und ob das Zertifikat zum aktiven Player gehört. Abgelehnt: HTTP 401 (kein gültiges Zertifikat) oder 403 (gesperrt, ersetzt, unbekannt).
- Nachrichten sind JSON-Textrahmen mit `"v": 1`, höchstens 64 KiB. Binärrahmen und ungültige Nachrichten werden ignoriert; nach 5 ungültigen trennt das Gateway.

### Player → Gateway

| Typ | Inhalt | Wann |
|---|---|---|
| `hello` | `{"v":1,"typ":"hello","version":"0.1.0","image":"<Image-Kennung>"}` | direkt nach dem Verbinden |
| `heartbeat` | `{"v":1,"typ":"heartbeat","messwerte":{"temperatur_c":48,"speicher_belegt_prozent":20,"signal_dbm":-55,"laufzeit_s":3600,"manifest_version":"…"}}` (alle Felder optional, keine weiteren erlaubt) | alle 30 Sekunden |
| `ack` | `{"v":1,"typ":"ack","id":"<Befehls-ID>","ok":true,"meldung":"…"}` | nach jedem Befehl |

### Gateway → Player

| Typ | Inhalt |
|---|---|
| `command` | `{"v":1,"typ":"command","id":"<uuid>","befehl":"neu_laden" \| "neu_starten" \| "identifizieren"}` |
| `manifest` | `{"v":1,"typ":"manifest","version":"…"}` (ab Phase 4) |

### Schließen

| Code | Bedeutung | Agent |
|---|---|---|
| 4001 | Neue Verbindung desselben Players | nichts tun |
| 4002 | Ungültige Nachrichten | Fehler protokollieren, neu verbinden |
| 4003 | Gesperrt | nicht neu verbinden; weiter den letzten Stand spielen |
| 4004 | Zeitüberschreitung (90 Sekunden ohne Nachricht) | neu verbinden |

Nach Verbindungsabbruch verbindet der Agent mit wachsender Pause neu (1 s bis 5 min, mit Zufall). Ohne Verbindung spielt er den letzten Stand weiter.

## 3. Status in der Verwaltung (Spec 6.2)

| Status | Bedingung |
|---|---|
| Online | Meldung in den letzten 2 Minuten, Messwerte im Rahmen |
| Warnung | Meldung vor 2 bis 5 Minuten, oder Temperatur über 70 °C, Speicher über 90 % belegt, Signal unter −80 dBm |
| Offline | keine Meldung seit mehr als 5 Minuten |
| Noch nie verbunden | gekoppelt, aber noch keine Meldung |
| Gesperrt | Zertifikat widerrufen |

Befehle ohne Ergebnis nach 60 Sekunden gelten in der Anzeige als „Nicht zugestellt“.
