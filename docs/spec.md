# Infobildschirme – Spezifikation

Stand: Version 0.6 vom 05.12.2026 (Player: Schreibschutz ohne Overlay, Nacht-Fenster vorerst aus; davor 0.5: Medien, Manifest-Signatur) · Grundlage: klickbarer Entwurf, Architektur-Whiteboard, Design-Bausteine und die Entscheidungen aus der Planung.
Diese Datei ist die Quelle der Wahrheit für den Funktionsumfang. Was hier nicht steht, wird nicht gebaut, ohne vorher nachzufragen. Offene Entscheidungen stehen in Abschnitt 20.

Alle Beispiele in diesem Repository verwenden **Platzhalter** (Standort A, B, …, Mandant A, B, …, Produktion X, `example.com`, `10.0.0.0/24`). Echte Namen von Unternehmen, Personen, Standorten, Domains oder Adressen gehören nicht ins Repository.

---

## 1. Ziel und Umfang

- Eigene Anwendung zur Steuerung von Infobildschirmen: mehrere öffentliche Bildschirme (Foyer, Kasse, Eingänge), dazu Bildschirme für das Intranet (Kantine, Flure, Personaleingang) und für einen weiteren Bereich C mit eigener Redaktion.
- Inhalte: Trailer und Marketing-Videos **ohne Ton**, Plakate, Spielplan-Daten aus einer API, Intranet-News, Pläne aus Excel- und PDF-Dateien (Bereich C), Hinweise von Hand.
- Randbedingungen vor Ort: unterschiedliche Display-Größen und Ausrichtungen (quer und hoch), teils **wenig Lüftung**, teils **schlechtes WLAN**. Daraus folgt: lüfterlose Player, alles wird vorab geladen und lokal abgespielt, ohne Netz läuft der letzte Stand weiter.
- Nicht im Umfang (v1): Touch und Interaktion, Ton, Abspielnachweis (siehe 20), Anbindung an weitere Tools der IT, Verzeichnis-Synchronisation über SCIM.

## 2. Begriffe

| Begriff | Bedeutung |
|---|---|
| Bereich | Oberste Trennung der Inhalte: **Öffentlich**, **Intern**, **Bereich C**. Rechte, Inhalte, Bildschirme und Protokoll sind je Bereich getrennt (Row Level Security). |
| Mandant | Unterteilung im Bereich Intern. Jeder interne Bildschirm gehört einem Mandanten. |
| Gruppe | Bildschirme mit gleichem Zweck und gleichem Zeitplan, z. B. „Foyer“, „Kantine“. Zeitpläne und Layouts gelten je Gruppe. |
| Bildschirm | Ein Display mit genau einem Player, Ausrichtung quer oder hoch; die **Montage** sagt zusätzlich, um wie viel Grad der Player das Bild dreht (Hochformat 90° oder 270°, Querformat 0° oder 180°). |
| Player | Lüfterloser Mini-PC am Bildschirm mit Debian, Agent und Player-Oberfläche. |
| Folie | Ein Element einer Playlist: Video, Bild, Dynamisch (Daten), Vorlage oder PDF-Seite, mit Dauer. |
| Playlist | Geordnete Liste von Folien eines Bereichs. |
| Vorlage | Im Code definierte Folienart mit festen Feldern und Gestaltungsregeln, z. B. „Produktion im Fokus“. |
| Layout | Aufteilung des Bildschirms in Zonen, je Gruppe. |
| Kampagne | Trailer/Plakat einer Produktion mit Zeitraum, Einblendung und Häufigkeit; belegt Plätze in Standard-Playlists. |
| Zeitplan-Eintrag | Regel, wann welche Playlist in einer Gruppe läuft (Standard oder Sonder). |
| Ebene | Rangfolge der Zeitpläne: Notfall > Sonder > Standard > Rückfall. |
| Ausnahme | Kalendertage mit abweichender Regel, z. B. Feiertage, Spielpause. |
| Abschaltzeit | Zeit, in der die Displays aus sind. |
| Rückfall | Logo, Uhr und Datum – wenn sonst nichts gilt. Nie ein schwarzer Bildschirm außer in der Abschaltzeit. |
| Manifest | Vom Server erzeugtes Paket je Bildschirm mit allem, was der Player zum Abspielen braucht. |

## 3. Architektur

```
Browser (Verwaltung) ──HTTPS──▶ Server (SvelteKit) ──▶ PostgreSQL (RLS)
                                   │      │
                                   │      └─▶ Jobs (pg-boss) ─▶ Medien-Worker (ffmpeg, sharp, poppler, SheetJS)
                                   │                          ─▶ Spielplan-API, Intranet
                                   ▼
                          Player-Gateway (WebSocket, mTLS)
                                   ▲  ausgehend vom Player
                                   │
             Player: Agent (Go) ── lokaler Server ── Chromium-Kiosk (cage) ── Display (HDMI, CEC/LAN/RS-232)
```

### 3.1 Server
- **SvelteKit + TypeScript** auf **Node 24 LTS**, eine Anwendung für Verwaltungsoberfläche und API.
- **PostgreSQL 19** mit **Row Level Security** für Bereiche und Mandanten. Jede Anfrage setzt die Rolle und die erlaubten Bereiche der Sitzung; Abfragen ohne diese Werte liefern nichts.
- **pg-boss 12** für Hintergrundaufträge (Abschnitt 15.3), läuft im eigenen Worker-Container mit demselben Code.
- **Medien-Worker:** ffmpeg (Video prüfen, Ton entfernen, umrechnen), sharp/libvips (Bilder, Ausschnitte), poppler (PDF → Bilder), SheetJS Community Edition (Excel; Bezug von `cdn.sheetjs.com`, nicht aus npm).
- **Dateien:** Docker-Volume, abgelegt nach SHA-256 (gleiche Datei = ein Objekt). Optional S3-kompatibler Object Storage des Hosters, einstellbar.
- **Messwerte:** Endpunkt im Prometheus-Format für das Monitoring (Player-Status, Abrufe, Jobs, Sicherung). Umgesetzt (0.30.0): `/metrics` mit Bearer-Token (`METRICS_TOKEN`, ohne Token aus): Bildschirme nach Verbindung, Geräte mit Kopplung nötig oder (bald) abgelaufenem Zertifikat, letzter Spielplan-Abruf, letzte erfolgreiche Sicherung, fehlgeschlagener Lauf, Kopie außer Haus. Jobs folgen.
- **Betrieb:** Docker beim Cloud-Hoster, fertige Images aus der Container-Registry, Konfiguration über Umgebungsvariablen und Docker-Secrets.

### 3.2 Player-Gateway
- WebSocket über TLS mit **gegenseitiger Zertifikatsprüfung (mTLS)**. Die Zertifikate stellt eine **eigene CA** der Anwendung beim Koppeln aus.
- Das Gateway ist ein **eigener Dienst mit eigenem TLS-Port** (Vorgabe 8443, gleiches Image wie der Server). Sein Serverzertifikat stammt aus der eigenen Zwischen-CA; die Player vertrauen nur der eigenen Wurzel. Der Reverse Proxy ist am Gateway nicht beteiligt (Port direkt offen oder Weiterleitung auf Schicht 4 ohne TLS-Ende). Entscheidung 12/2026.
- Das Gateway nutzt nur eigene Datenbankfunktionen (`gateway_*`), keinen direkten Tabellenzugriff. Befehle und Sperren erreichen es per `LISTEN/NOTIFY`; in v1 läuft genau eine Gateway-Instanz.
- Protokoll im Detail: `docs/gateway-protokoll.md`.
- **Nur der Player baut die Verbindung auf**, ausgehend über das Internet. Kein eingehender Port am Player.
- Nachrichten (JSON, versioniert): `hello` (Player meldet Version, Image, Speicher), `manifest` (neue Version verfügbar), `command` (Befehl mit ID), `ack` (Ergebnis), `heartbeat` (alle 30 s, mit Messwerten), `screenshot` (Bild hochladen), `log` (Auszug auf Anforderung).
- Gesperrte Zertifikate stehen in einer Sperrliste, die das Gateway bei jeder Verbindung prüft.
- **CA-Aufbau:** Wurzel-CA mit 10 Jahren Laufzeit, Schlüssel **offline** im Passwort-Tresor (nur zum Signieren einer neuen Zwischen-CA). Zwischen-CA mit 3 Jahren Laufzeit, Schlüssel als Docker-Secret auf dem Server; sie signiert die Gerätezertifikate sowie das Zertifikat des Gateways und das der Manifest-Signatur. Der Wechsel der Zwischen-CA wird 6 Monate vor Ablauf vorbereitet; die neue Kette kommt per Update auf die Player, bevor sie benutzt wird. Ab 6 Monaten vor Ablauf zeigt die Übersicht der Verwaltung eine Warnung.
- **Automatische Erneuerung der Server-Zertifikate** (Entscheidung 12/2026): Gateway-Zertifikat (397 Tage, Hostname aus `GATEWAY_URL`) und Zertifikat der Manifest-Signatur (397 Tage) stellt der Worker selbst mit der Zwischen-CA aus – beim ersten Start und danach 30 Tage vor Ablauf (Auftrag `zertifikate.pruefen`). Neu ausgestellt wird auch, wenn eine Datei fehlt, nicht zum Schlüssel passt, der Hostname sich geändert hat oder eine neue Zwischen-CA eingesetzt wurde. Schlüssel und Zertifikate liegen in einem eigenen Volume (Worker schreibt, Gateway liest); sie gehören nicht in die Sicherung, weil sie jederzeit neu entstehen. Das Gateway übernimmt ein neues Zertifikat ohne Neustart; der Worker signiert danach alle Manifeste neu. Jede Erneuerung und jeder Fehler steht im Protokoll; ab 14 Tagen vor Ablauf ohne Erneuerung zeigt die Übersicht der Verwaltung eine Warnung.

### 3.3 Player
- **Hardware:** lüfterloser Mini-PC mit Intel N150/N355 (VA-API), 8 GB RAM, SSD, TPM 2.0, LAN (WLAN nur als Notlösung: WPA2-PSK aus den lokalen Bau-Einstellungen, Kabel hat Vorrang; Entscheidung 12/2026), Ausgabe in 1080p auch auf 4K-Panels. Pilot: zwei Geräte unterschiedlicher Hersteller.
- **Installation:** Image per balenaEtcher auf den ausgebauten Datenträger oder – bei fest verlötetem eMMC und zum Neubespielen vor Ort – mit einem **Installations-Stick** aus demselben Bau: startet vom USB-Stick, bietet nur eingebaute Datenträger an, schreibt erst nach Eingabe „JA“ und prüft das Geschriebene per Prüfsumme (Entscheidung 12/2026).
- **Betriebssystem:** Debian 13 minimal, Systempartition schreibgeschützt eingehängt (apt hängt sie nur für Updates schreibbar ein; veränderliche Daten auf eigener Partition), `unattended-upgrades` mit Neustart zwischen 3 und 4 Uhr, Secure Boot, verschlüsselter Datenträger, USB und BIOS gesperrt.
- **Anzeige:** `cage` (Wayland-Kiosk) mit Chromium im Kiosk-Modus, Videowiedergabe per VA-API. Plan B, falls Videos ruckeln: mpv für Video-Zonen.
- **Agent (Go, systemd-Dienst):**
  - Verbindung zum Gateway, Kopplung, Zertifikat im TPM.
  - Synchronisation von Manifest und Dateien mit Prüfsummen, fortsetzbar; große Dateien im Nacht-Fenster.
  - Lokaler HTTP-Server (nur `localhost`) liefert Player-Oberfläche, Manifest und Medien an Chromium.
  - Display-Steuerung: HDMI-CEC, wo verfügbar LAN oder RS-232 des Displays.
  - Screenshots (`grim`), Logs (journald), Messwerte (Temperatur, Speicher, Netz, Signal), Watchdog (startet Chromium neu, wenn die Oberfläche hängt).
- **Player-Oberfläche (Svelte, `apps/player-web`):** spielt aus dem lokalen Manifest; berechnet Ebene, Playlist und Folie selbst – auch ohne Netz.
- **Geräte-Info:** `Strg+Alt+I` blendet über jeder Anzeige ein Infofeld für die IT vor Ort ein: Rechnername, Uhrzeit mit NTP-Abgleich und eine **Prüfkette** – Netzwerk (Kabel oder WLAN mit Name und Signalstärke), IP-Adresse, Router, DNS, Uhrzeit, (mit VPN-Client) VPN-Server, VPN-Anmeldung, VPN-Verbindung, dann Verwaltung, Kopplung, Gateway. Der erste fehlgeschlagene Schritt beendet die Kette und nennt, was zu tun ist; eine nicht abgeglichene Uhr ist nur eine Warnung. Aktive Tests (DNS-Abfrage, TCP zum VPN-Server, HTTPS zur Verwaltung) beim Öffnen, mit `T` und alle 30 s. Dazu der Verlauf der letzten Ereignisse und die Versionen. Ohne Geheimnisse und ohne Rohtexte von Fehlern; schließt mit derselben Kombination, `Esc` oder nach einer Minute (Entscheidungen 12/2026).
- **Rechnername:** `player-` und die letzten vier Hex-Stellen der MAC-Adresse der ersten kabelgebundenen Netzwerkkarte (z. B. `player-1f3e`), bei jedem Start vor dem Netz gesetzt; damit sind die Geräte im VPN und beim DHCP-Server unterscheidbar (Entscheidung 12/2026).
- **Startbild:** Vom Ende des BIOS-Logos bis zum ersten Bild des Kiosks zeigt der Player ein Startbild wie die Rückfall-Anzeige (weißer Grund, Logo) mit einer Statuszeile („System startet …“, „Netzwerk wird verbunden …“, „VPN-Anmeldung …“, „Anzeige startet …“). Bei einem Startfehler bleibt es mit „Startfehler – bitte IT informieren“ stehen. Beim Herunterfahren und Neustarten zeigt es „Wird heruntergefahren …“ bzw. „Neustart …“. Ohne Bewegung; nie ein stummer schwarzer Bildschirm (Entscheidung 12/2026).
- **Fernzugriff:** SSH nur über das VPN und nur für die IT. Der Player ist selbst Teil des VPN (Entscheidung 12/2026): Den Client, seine Paketquelle und die einmalige Anmeldung bringt der Bau aus lokalen Einstellungen mit, die nicht im Repository stehen. Beim ersten Start meldet sich das Gerät mit einem kurzlebigen Anmeldeschlüssel an, der danach vom Gerät gelöscht wird; SSH ist dann nur über die VPN-Schnittstelle erreichbar. Ohne VPN-Client gilt: SSH nur aus dem VPN-Netz der IT. Für die Wartung darf die Gruppe `it-admin` per `sudo` ohne Passwort Befehle als root ausführen (Anmeldung nur mit Schlüssel, Konten ohne Passwort; Entscheidung 12/2026).

## 4. Bereiche, Mandanten, Rollen und Rechte

### 4.1 Bereiche
| Bereich | Bildschirme (Beispiel) | Inhalte | Datenquelle |
|---|---|---|---|
| Öffentlich | Foyer, Kasse, Eingänge | Kampagnen, Playlists, Vorlagen | Spielplan-API |
| Intern | Kantine, Flure, Personaleingang | Intranet-News, Playlists, Vorlagen | Intranet |
| Bereich C | Gruppe C1, Gruppe C2 | Pläne & Dateien, Playlists, Vorlagen | Upload (Excel, PDF) |

- **Leitplanke:** Inhalte aus dem Intranet laufen nur auf Bildschirmen im Bereich Intern. Der Server lehnt jede Zuweisung an andere Bereiche ab.
- **Mandanten (Intern):** Ein interner Bildschirm zeigt die News seines Mandanten und die zentralen News „für alle“.
- **Umgesetzt (0.61.0, Bereiche selbst anlegen, nach Mockup):** **Verwaltung › Bereiche** (nur IT): Liste (Funktionen, Bildschirme, SSO-Gruppen, Stand; Filter Aktiv/Archiviert), *Bereich anlegen* (Name, Kürzel – fest nach dem Anlegen, Vorschlag aus dem Namen –, Beschreibung, Funktionen), *Bereich bearbeiten*. Die drei Bereiche oben sind nur noch die Vorgabe beim ersten Start.
  - **Funktionen je Bereich:** Medien und Playlists hat jeder Bereich; einschaltbar sind Seiten, Wegweiser, Kampagnen, „Produktion im Fokus“, „Produktionen im Fokus (automatisch)“, Monatsspielplan und (ab 0.76.0) Hinweise. Menüs, Playlist-Seite und Anlegen zeigen nur Eingeschaltetes; der Server lehnt das Anlegen in einem Bereich ohne die Funktion ab. **Abschalten löscht nichts:** Die Inhalte bleiben, laufen aber nicht mehr (Manifest lässt sie aus); läuft etwas, fragt das Speichern mit der Liste nach. Bestehende Bereiche haben nach dem Update alle Funktionen, Kampagnen nur „Öffentlich“ (wie bisher). Intranet-News, Excel-Pläne und PDF sind noch nicht gebaut und deshalb noch keine Schalter. **Kein Farbschema je Bereich** (abgestimmt): Die Darstellung gilt für alle.
  - **Anmeldung:** Der Bereich zeigt seine SSO-Gruppen (Pflege wie bisher unter Verwaltung › SSO-Gruppen); ohne Gruppe weist er darauf hin.
  - **Archivieren** nur ohne Bildschirme: Der Bereich verschwindet aus Rechten, Auswahl und Menüs, seine Daten bleiben, er lässt sich wieder aktivieren. **Löschen** nur archiviert und nur, wenn er nie benutzt wurde (keine Inhalte, Gruppen, Protokolleinträge); SSO-Gruppen und Rollen des Bereichs gehen mit.
- **Übersicht (0.62.0):** Unter „Braucht Aufmerksamkeit“ sieht die IT aktive Bereiche ohne SSO-Gruppe (Marke „Anmeldung“, Links „SSO-Gruppe hinzufügen“ und „Bereich öffnen“).
- **Umgesetzt (0.61.0, Mitnutzung, abgestimmt):** Ein Bildschirm hat einen **Haupt-Bereich** (über seine Gruppe); der bestimmt Rechte, Zeitplan, Abschaltzeit und Notfall. Auf der Seite des Bildschirms erlaubt die Verwaltung anderen Bereichen, **eine Playlist im Zeitfenster mitlaufen zu lassen** (Tage, von–bis, jede 2., 3. oder 5. Folie zwischen den eigenen Folien; mehrere Bereiche möglich). Der Player mischt selbst, auch offline; außerhalb des Fensters, im Rückfall, im Wegweiser, im Notfall und in der Abschaltzeit läuft nichts davon. Die Redaktion des mitnutzenden Bereichs sieht an ihrer Playlist, auf welchen Bildschirmen sie mitläuft (nur Name und Zeit), ändert aber nichts am Bildschirm. Nur Player ab 0.61.0.
- **Umgesetzt (0.75.0, In anderen Bereich, abgestimmt):** Auf den Seiten von Medium, Seite, Playlist und Wegweiser kann die IT das Objekt in einen anderen Bereich **kopieren** oder **verschieben**. Eine Kopie nimmt mit, was gebraucht wird (Playlist: Folien, Medien, Seiten; Seite: Medien; Wegweiser: Ebenen, Symbole, Zeitpläne, ohne Abweichungen je Bildschirm) und ist danach unabhängig; Dateien liegen nach Inhalt, Kopien kosten keinen Speicher. Gleicher Playlist-Name im Ziel bekommt „(Kopie)“. Verschieben = Kopie plus Entfernen des Originals und ist gesperrt, solange der alte Bereich es nutzt (Playlist: Zeitplan, Mitnutzung; Medium: Playlists, Seiten, Kampagnen; Seite: Playlists; Wegweiser: Bildschirme) – die Karte nennt, was im Weg steht; Kopieren geht trotzdem. Was das Original genutzt hat, bleibt im alten Bereich. Das Kürzel ändert sich. Der Zielbereich braucht die nötigen Funktionen. Protokoll im Ziel (Kopie) bzw. in beiden Bereichen (Verschieben). Echtes Teilen eines Objekts zwischen Bereichen gibt es bewusst nicht (Rechte und Protokoll blieben sonst nicht eindeutig); fürs Anzeigen über Bereichsgrenzen gibt es die Mitnutzung.

### 4.2 Rollen
Rollen werden je Bereich vergeben. Personen mit Firmenkonto erhalten sie über Gruppen des Identity Providers, lokale Konten über die Einladung.

| Rolle | Geltung | Darf |
|---|---|---|
| Verwaltung (IT) | alle Bereiche | Alles: Bildschirme koppeln und steuern, Layouts, Datenquellen, Feldzuordnung, Benutzer und Rollen, Protokoll vollständig, Datensicherung. |
| Bildschirme pflegen | je Standort | Bildschirme des Standorts steuern (Befehle, Display aus), Inhalte zuweisen. |
| Redaktion / Marketing | je Bereich | Inhalte, Kampagnen, Playlists, Zeitpläne des Bereichs; Medien hochladen. |
| Notfall auslösen | je Bereich | Nur den Notfall-Knopf für die Bildschirme des Bereichs. |
| Wegweiser schalten (ab 0.74.0) | je Bereich | Nur die Wegweiser des Bereichs: Symbole von Hand schalten (für alle oder einen Bildschirm, angleichen) und ihre Zeitpläne pflegen. Kein Anlegen, kein Aufbau, keine Abschaltzeit, keine Zuordnung, kein Löschen. Auf dem Handy bedienbar. |
| Hinweise schreiben (ab 0.76.0) | je Bereich | Nur Hinweise (Titel, Text, Symbol, „gilt bis“) in Playlists, die die Redaktion dafür freigegeben hat: anlegen, ändern, löschen. Keine anderen Folien, keine Playlists, Medien, Zeitpläne oder Bildschirme. Auf dem Handy bedienbar. |
| Lokale Redaktion (Bereich C, extern) | ein Bereich | Wie Redaktion, nur im eigenen Bereich; lokales Konto mit zweitem Faktor. |

- Bearbeiten-Knöpfe erscheinen nur mit dem passenden Recht (weggelassen, nicht ausgegraut).
- Der Server prüft jedes Recht selbst; die Oberfläche ist keine Sicherheitsgrenze.
- Rollenänderungen wirken sofort, auch in laufenden Sitzungen, und stehen im Protokoll (vorher/nachher).
- **Ansicht als … (ab 0.65.0):** Die IT kann die App nur lesend so sehen, wie ein anderes Konto oder eine Rolle sie sieht (Verwaltung › Ansicht als …, oder auf der Seite eines Kontos). Zugriff, Navigation, Bereiche und Row Level Security kommen dann aus den Rollen des Ziels; jede Änderung (alles außer Lesen) lehnt der Server ab, nur „Ansicht beenden“, Abmelden und die Bereichswahl bleiben. Ein fester Balken oben nennt Ziel, Rollen, Bereiche und das Ende. Konten der IT und das eigene Konto lassen sich nicht so ansehen; Konten mit Firmenkonto zeigen die Rollen ihrer letzten Anmeldung. Die Ansicht hängt an der Sitzung, endet nach 30 Minuten, mit „Ansicht beenden“ oder beim Abmelden. Beginn und Ende stehen im Protokoll.

## 5. Anmeldung und Konten

- **Umgesetzt (0.74.0, „Wegweiser schalten“):** Rolle je Bereich, auch über SSO-Gruppen, Einladung und „Ansicht als“. Wer nur diese Rolle hat, sieht im Menü nur „Wegweiser“ (die Übersicht leitet dorthin) und auf der Seite eines Wegweisers nur Schalten, Zeitpläne, Vorschau und Bildschirme. Geprüft auf dem Server je Aktion und in der Datenbank: eigener Kontext `app.schalt_bereiche`, der nur Wegweiser des Bereichs (mit der Funktion „Wegweiser“) und deren Bildschirme lesen lässt; schreiben nur den Schaltzustand eines Symbols (Trigger), Abweichungen je Bildschirm, Zeitpläne und die zugehörigen Protokolleinträge.
- **Umgesetzt (0.76.0, „Hinweise schreiben“, abgestimmt):** Rolle je Bereich, auch über SSO-Gruppen, Einladung und „Ansicht als“. Wer nur diese Rolle hat (allein oder mit „Wegweiser schalten“), sieht im Menü nur „Hinweise“ (und „Wegweiser“); die Übersicht leitet dorthin. Geprüft auf dem Server je Aktion und in der Datenbank: eigener Kontext `app.hinweis_bereiche`; die Rolle sieht nur freigegebene Playlists und schreibt nur Folien der Vorlage „Hinweis“. Die Lücke nach dem Löschen schließt eine Datenbankfunktion, die nur Positionen neu zählt.

### 5.1 Firmenkonto (SSO)
- OpenID Connect (Authorization Code mit PKCE) gegen den Identity Provider; Rollen und Bereiche aus Gruppenmitgliedschaften. Die Gruppen kommen aus einem Claim des ID-Tokens (Vorgabe `groups`, einstellbar), nicht über eine API des Identity Providers (Entscheidung 12/2026).
- Die Zuordnung „Gruppe → Rolle und Bereich/Standort“ pflegt die Verwaltung auf der Seite „Verwaltung › SSO-Gruppen“. Änderungen wirken sofort, auch in laufenden Sitzungen (anhand der Gruppen der letzten Anmeldung). Eine Gruppe aus der Einrichtung (`OIDC_VERWALTUNG_GRUPPE`) ergibt immer die Rolle Verwaltung.
- **Gruppensuche (ab 0.78.0, abgestimmt, Variante A):** Ist `OIDC_GRUPPENSUCHE` gesetzt (Adresse von Microsoft Graph), kann die IT auf „Verwaltung › SSO-Gruppen“ Gruppen im Verzeichnis nach Namen suchen und eine Kennung mit „Übernehmen“ in „Neue Zuordnung“ eintragen. Die Suche nutzt ein **delegiertes** Token der IT-Person (`GroupMember.Read.All`): nur auf Anforderung („Mit dem Verzeichnis verbinden“ = erneute Anmeldung beim Identity Provider über dieselbe Weiterleitungsadresse), nur für dieselbe Person (gleicher `sub` wie im Konto), nur im Arbeitsspeicher des Servers, an die Sitzung gebunden, höchstens eine Stunde. Ohne Einstellung, mit lokalem Konto oder in „Ansicht als …“ gibt es keine Suche; die Kennung wird wie bisher von Hand eingetragen. Die Anmeldung selbst liest Gruppen weiter nur aus dem ID-Token.
- Ohne passende Gruppe keine Anmeldung („Deinem Konto ist keine Rolle zugewiesen“).
- Den zweiten Faktor prüft der Identity Provider.

### 5.2 Lokale Konten
- Nur per **Einladung** durch die Verwaltung (Link 7 Tage gültig, nur einmal nutzbar), für Bereich C und externe Partner. Die App verschickt keine E-Mails: Die Verwaltung kopiert den Link und gibt ihn selbst weiter (Entscheidung 12/2026).
- Passwort und erster zweiter Faktor werden gemeinsam gespeichert; ein Konto ohne zweiten Faktor kann sich nicht anmelden.
- Passwort mit **Argon2id**, **zweiter Faktor Pflicht**: Passkey (WebAuthn, SimpleWebAuthn) oder TOTP (otplib v13).
- Nach 3 Fehlversuchen beim zweiten Faktor Sperre für 15 Minuten; jeder Fehlversuch im Protokoll.
- „Passwort vergessen“: In v1 setzt die IT den Zugang zurück („Zugang zurücksetzen“: Passwort, Passkeys, TOTP und Sitzungen werden gelöscht, neuer Link zum Einrichten).
- Felder mit `autocomplete` (`username`, `current-password`, `one-time-code`), Einfügen erlaubt (WCAG 3.3.8).

### 5.3 Sitzungen
- Sitzungs-Cookie `HttpOnly`, `Secure`, `SameSite=Lax`, serverseitig gespeichert (nur der Hash des Tokens).
- Gültig bis 30 Minuten ohne Aktivität, höchstens 8 Stunden (Entscheidung 12/2026).
- Läuft die Sitzung ab, erscheint die Anmeldeseite mit „Erneut anmelden“ und führt nach der Anmeldung auf dieselbe Seite zurück.
- Nach dem Abmelden: „Du bist abgemeldet“ mit Hinweis, dass die Anmeldung beim Identity Provider bestehen bleibt.

### 5.4 Anmeldeseite
Nach dem Baustein „Anmeldung“ der Design-Bausteine: links dunkle Fläche mit Bild (Querbildschirm an Deckenseilen, Stele auf Standfuß) und Bereichs-Symbolen, rechts die Karte mit „Mit Firmenkonto anmelden“ als Primärknopf; lokale Konten hinter „Mit lokalem Konto anmelden“. Das Bild wechselt weich die Folie, bei „Bewegung reduzieren“ steht es still. Bewusste Ausnahme zu WCAG 2.2.2 (kein Pause-Knopf), in der Checkliste geführt.

## 6. Bildschirme und Player

### 6.1 Koppeln, Erneuern, Neu koppeln, Gerät tauschen

**Erstkopplung**
1. Ein neuer Player ohne Zertifikat zeigt am Display einen **Kopplungscode** (6 Zeichen aus `ABCDEFGHJKMNPQRSTUVWXYZ23456789`, ohne verwechselbare Zeichen) und erzeugt im TPM ein Schlüsselpaar (EC P-256).
2. Der Agent meldet sich am Kopplungs-Endpunkt (TLS nur serverseitig) mit Code, Zertifikatsanfrage (CSR) und der **Gerätekennung des TPM** (Hash des Endorsement-Schlüssels).
3. Die Verwaltung gibt den Code ein und legt Name, Standort, Gruppe, Montage (Ausrichtung und Drehung) und ggf. Mandant fest. Montage und Gruppe lassen sich am Bildschirm später ändern (IT; eine Gruppe eines anderen Bereichs nimmt den Bildschirm in diesen Bereich mit, Protokoll „Gruppe geändert“); vor der Kopplung zeigt der Player ungedreht. Die Seite Zeitpläne nennt je Gruppe ihre Bildschirme.
4. Der Server signiert die CSR mit der Zwischen-CA (Gültigkeit **1 Jahr**), speichert die Gerätekennung am Bildschirm und der Agent verbindet sich danach per mTLS. Der Agent holt Zertifikat, Wurzel-Zertifikat und Gateway-Adresse mit einem Abhol-Token ab, das er bei der Anfrage erhalten hat; das Zertifikat wird nur einmal ausgegeben.

**Automatische Erneuerung**
1. Der Agent prüft täglich das Ablaufdatum. Ab **30 Tagen vor Ablauf** erzeugt er im TPM ein neues Schlüsselpaar und sendet eine CSR über die bestehende, noch gültige mTLS-Verbindung.
2. Der Server signiert nur, wenn der Player nicht gesperrt ist und die Gerätekennung zur gespeicherten passt.
3. Der Agent prüft die Verbindung mit dem neuen Zertifikat und schaltet erst dann um; das alte bleibt bis zu seinem Ablauf gültig.
4. Jede Erneuerung steht im Protokoll. Ist ein Zertifikat 14 Tage vor Ablauf noch nicht erneuert, erscheint der Bildschirm unter „Braucht Aufmerksamkeit“ und das Monitoring meldet es.
- **Keine Nachfrist:** Ein abgelaufenes Zertifikat wird nicht mehr zur Erneuerung angenommen. Der Player muss neu gekoppelt werden.
- **Umgesetzt (0.29.0):** Erneuerung, Neu koppeln und Gerät tauschen wie hier beschrieben. Abweichungen (Entscheidung 12/2026): Der Agent erneuert über den Server (Besitznachweis mit Signatur des aktuellen Schlüssels) statt über die mTLS-Verbindung, weil nur der Server die Zwischen-CA hat; die Gerätekennung bleibt mit neuem Schlüssel gleich (`device.id`, mit TPM der Endorsement-Schlüssel). Frische Anmeldung = Sitzung höchstens 15 Minuten alt, sonst „Neu anmelden“ mit Rückkehr zur Seite. „Braucht Aufmerksamkeit“ auf der Übersicht (IT). Die Meldung ans Monitoring folgt mit dem Messwerte-Endpunkt (3.2).

**Neu koppeln (gleiches Gerät, aus der Ferne)**
1. Lehnt das Gateway das Zertifikat ab (abgelaufen, nach CA-Wechsel), wechselt der Agent in den Kopplungsmodus. Der Player **spielt dabei den letzten Stand weiter** und zeigt den Kopplungscode klein innerhalb des Sicherheitsrands.
2. Der Agent meldet sich am Kopplungs-Endpunkt mit neuer CSR, Gerätekennung und Code.
3. Der Bildschirm erscheint in der Verwaltung als **„Kopplung nötig“** (auch unter „Braucht Aufmerksamkeit“). „Neu koppeln“ zeigt das wartende Gerät mit dem Hinweis „gleiche Hardware wie bisher“, Zeitpunkt und Netz der Anfrage.
4. Die IT bestätigt mit frischer Anmeldung; der Server stellt ein neues Zertifikat aus. Name, Gruppe, Layout und Verlauf bleiben erhalten. Protokoll: „Player neu gekoppelt (gleiche Hardware)“.
- Ein gesperrter Player kann nicht neu gekoppelt werden, solange die Sperre nicht bewusst aufgehoben ist.

**Gerät tauschen (anderes Gerät, vor Ort)**
- Passt die Gerätekennung nicht (neuer Mini-PC, neue Hauptplatine), gibt es am bestehenden Bildschirm „Gerät tauschen“: Code vom Display des neuen Geräts eingeben, mit frischer Anmeldung bestätigen. Das alte Zertifikat wird gesperrt, das neue Gerät übernimmt alle Einstellungen. Protokoll: „Gerät getauscht“ mit alter und neuer Kennung.

**Sperren und Ausmustern**
- **Sperren:** Zertifikat widerrufen (Sperrliste); das Gerät kann sich nicht mehr verbinden. **Ausmustern:** Eintrag archivieren (umgesetzt 12/2026, nur Verwaltung, mit Bestätigung): das aktive Gerät wird gesperrt (Grund „ausgemustert“), der Bildschirm verschwindet aus Listen, Gruppen, Zeitplänen und Manifesten; nichts wird gelöscht, damit Protokoll und Verlauf ihren Bezug behalten. Kein Zurückholen in der Oberfläche; ein neues Gerät wird als neuer Bildschirm gekoppelt.

**Regeln**
- Kein Gerät koppelt sich ohne Bestätigung durch die IT, auch nicht bei gleicher Hardware.
- Kopplungscodes verfallen nach 15 Minuten; Versuche sind begrenzt (Ratenbegrenzung je Gerät und IP). Wartende Geräte ohne Bestätigung verschwinden nach 24 Stunden.
- Das Detail eines Bildschirms zeigt „Gerät und Zertifikat“: gültig bis, Beginn der automatischen Erneuerung, Gerätekennung (gekürzt), gekoppelt am; dazu „Gerät tauschen“ und bei Bedarf „Neu koppeln“.

### 6.2 Status
| Status | Bedingung |
|---|---|
| Online | Heartbeat innerhalb der letzten 2 Minuten, Messwerte im Rahmen |
| Warnung | online, aber z. B. Temperatur über Schwelle (Vorschlag 70 °C), Speicher fast voll, Signal schwach |
| Offline | kein Heartbeat seit mehr als 5 Minuten; Alarm ans Monitoring nach 15 Minuten während der Sendezeit |
| Kopplung nötig | Zertifikat abgelaufen oder abgelehnt; der Player wartet auf „Neu koppeln“ |

### 6.3 Befehle
Seite neu laden, Player neu starten, Display aus/an, Testbild, Identifizieren (Name groß auf dem Display), Screenshot anfordern, Logs anfordern. Jeder Befehl hat eine ID, ein Ergebnis (`ack`) und steht im Protokoll. Befehle an mehrere Bildschirme (Flotte) zeigen vorher die Anzahl.

### 6.4 Seiten
- **Bildschirme:** Liste mit Filter nach Gruppe und Umschalter **Liste | Wand**. Wand: Kacheln im richtigen Format mit Status und aktuellem Inhalt.
- **Detail:** Status, Vorschau, Fakten (Auflösung, Ausrichtung, Verbindung, Signal, Temperatur, Speicher, letzte Meldung, Mandant), Befehle, „Diagnose öffnen“, **„Großansicht“**.
- **Großansicht:** bildschirmfüllend im richtigen Format; Umschalter **Vorschau** (Soll: Player-Oberfläche im Browser mit dem Manifest des Bildschirms, wechselt automatisch) und **Screenshot** (Ist: Standbild vom Player mit Uhrzeit, „Neuen Screenshot anfordern“). Seitenleiste: was läuft (Ebene, Playlist, Folie x von n), als Nächstes, Hinweise (übersprungene Folien ohne Hochformat, Temperatur, offline). Blättern zum vorigen/nächsten Bildschirm.
- **Umgesetzt (0.32.0, Großansicht und Wand):** Großansicht unter „Bildschirm › Großansicht“ für alle, die den Bildschirm sehen. Vorschau = Player-Oberfläche mit dem aktuellen, gespeicherten Manifest des Bildschirms (inklusive Notfall); Dateien nur aus diesem Manifest; die Oberfläche lädt jedes neue Manifest von selbst. Screenshot nur für die IT (wie in der Diagnose). Seitenleiste: „Läuft jetzt“ (Ebene und Inhalt aus dem Manifest berechnet wie auf dem Player, Folie x von n aus der letzten Meldung), „Als Nächstes“ (nächster Wechsel heute oder morgen), Hinweise (Status, Offline, übersprungene Folien ohne passendes Format). Blättern zum vorigen/nächsten Bildschirm in der Reihenfolge der Liste, mit Gruppenfilter. Wand: Umschalter „Liste | Wand“ auf der Seite Bildschirme; Kacheln im Format des Bildschirms mit Name, Status und dem zuletzt gemeldeten Inhalt (Playlist, Folie x von n) als Text, Link zur Großansicht.
- **Umgesetzt (0.46.0, Liste und Wand nach dem Entwurf):** Liste mit den Spalten Bildschirm (Kürzel, Standort), Gruppe, Format, Status, Läuft gerade, Temperatur, Verbindung; ein Klick auf eine Zeile zeigt rechts (am Handy darunter) eine Seitenleiste mit Inhalt im Format, Fakten, Großansicht, Seite neu laden, Player neu starten (mit Bestätigung), Display aus/an (IT, nur mit HDMI-CEC), Diagnose (IT) sowie Gerät und Zertifikat. Gruppe, Montage, Neu koppeln, Gerät tauschen, Ausmustern und Befehlsverlauf bleiben auf der Seite des Bildschirms („Alle Einstellungen ›“, abgestimmt). Wand: dunkle Fläche im Format mit „Jetzt“, „Letzter Stand“ (ohne Meldung) oder „Notfall“, darunter Name, Status, Kürzel, Gruppe, Format; die ganze Kachel öffnet die Großansicht.
- **Umgesetzt (0.48.0, Live-Vorschau):** Meldet ein Bildschirm und hat er ein Manifest, zeigt die Seitenleiste der Liste statt der dunklen Fläche die echte Player-Oberfläche mit seinem Manifest (Soll, wie in der Großansicht), die Wand je Kachel ebenso – dort mit stehenden Videos (erstes Bild, Wechsel nach der Dauer), damit viele Kacheln den Browser nicht auslasten. Ein Rahmen läuft nur, solange er im sichtbaren Bereich ist. Offline bleibt „Letzter Stand“. Ist-Bilder (regelmäßige Screenshots) bewusst nicht (abgestimmt).
- **Umgesetzt (0.68.0, Liste für die Redaktion, Flotte für die IT; nach Mockups abgestimmt):** *Bildschirme* beantwortet „Was zeigen meine Bildschirme?“: je Gruppe eine Karte mit dem, was der Zeitplan jetzt und danach sagt (Knopf „Zeitplan öffnen“ mit Recht Inhalte), darin je Bildschirm eine Kachel mit Bild (Live-Standbild oder dunkle Fläche; öffnet die Großansicht), Name (öffnet den Bildschirm), Kürzel und Format, Status in Alltagssprache („Zeigt Inhalte“, „Aus“ mit „bis … Uhr“, „Nur Logo“, „Gestört“, „Gesperrt“, „Notfall“, „Nicht eingerichtet“), was läuft (Playlist, Folie x von n) oder was fehlt, und was danach kommt. Gestört: „Die IT sieht die Störung in der Flotte.“ Lücke im Zeitplan: Knopf „Eintrag hinzufügen“ (mit Recht Inhalte). Keine Technik (Temperatur, Speicher, Version, Verbindung); Filter nach Gruppe und „Nur mit Problem“; die Wand bleibt. Die Seitenleiste mit Befehlen entfällt – Befehle stehen auf der Seite des Bildschirms. *Flotte* beantwortet „Ist die Technik in Ordnung?“: Kennzahlen (Player, online, offline, mit Hinweisen, Update bereit), „Braucht Aufmerksamkeit“ (offline zuerst, höchstens 5, je „Diagnose öffnen“), Filter (Alle, Offline, Mit Hinweisen, Update bereit, Standort), Tabelle mit Player, Zustand, Software · Inhalte, Messwerten als kleine Balken (Temperatur, Speicher, ab Agent 0.68.0 RAM und CPU-Last; Grenzwerte mit „hoch“ als Wort) samt freiem Speicher in GB, Latenz und Laufzeit, letzter Meldung. Sammelaktion über Haken in der Tabelle und eine Leiste darunter (Aktion wählen, „Weiter“), dann Bestätigung mit Anzahl und Namen.
- **Umgesetzt (0.80.0, Display-Rahmen, Variante A des Mockups):** Vorschauen in Liste, Wand und Großansicht stehen in einem dunklen Rahmen (Komponente `Geraet`) mit Statuslicht unten mitte (grün: meldet sich, rot: meldet sich nicht; nur zusätzlich zum Wort). Im Vollbild ohne Rahmen. Tooltips von Symbol-Knöpfen am rechten Rand mit `data-tip-seite="links"` bündig zum Knopf.
- **Umgesetzt (0.82.0, Großansicht und Rückfragen):** Großansicht mit einer Titelzeile (Name, Kürzel/Format, Status, Umschalter, Vollbild, „Bildschirm öffnen“), Seitenleiste 13–15rem, Vorschau-Höhe = Fenster − 15rem (vorher 21rem). Vorlagen-Vorschau im Display-Rahmen. Rückfragen (`Bestaetigen`): Felder über der Knopfzeile; `art` „gefahr“ (rot, Vorgabe) oder „normal“ (blau) für Speichern/Freigeben; optionale `warnung` als Hinweis über den Knöpfen; bei „Freigabe ändern“ folgen Wirkung und Warnung dem gewählten Ring.
- **Umgesetzt (0.83.0, Rahmen überall, Hinweis zum Neuladen):** Display-Rahmen (`Geraet`) auch in Playlist › Prüfen, Zeitreise, Seiten- und Wegweiser-Editor, Notfall-Vorschau und an Screenshots (Großansicht, Diagnose; mit Statuslicht). Nicht bei Medien, Folien-Vorschaubildern, Logo und Kampagnen-Leiste (kein ganzer Bildschirm). Neue Version: SvelteKit prüft jede Minute `/_app/version.json` (`version.pollInterval`, Name bleibt der Bauzeitpunkt – keine Versionsnummer für Fremde); das App-Layout zeigt dann einen bleibenden Hinweis mit „Neu laden“ (schließbar), ohne selbst neu zu laden.
- **Umgesetzt (0.69.0, Diagnose Teil 1):** Der Agent meldet den Grund seines Starts (Neustart durch die IT, normaler Neustart, unerwartet – Absturz oder Stromausfall, nicht unterscheidbar –, erster Start; über Merker im Datenverzeichnis), seine Uhr und das HDMI-Signal (verbunden, Modell aus der EDID, Auflösung). Ein neuer Start steht als Ereignis „Gerät“ mit Grund im Protokoll des Bildschirms (unerwartet als Fehler). Das Gateway berechnet die Uhr-Abweichung; ab 30 s zeigt die Flotte „Uhr weicht um … s ab“, ohne Signal „Kein Bildschirm-Signal (HDMI)“ (nicht, wenn die IT das Display ausgeschaltet hat). Die Diagnose zeigt im Reiter System Arbeitsspeicher, Uhr, Bildschirm-Signal und letzten Start. Fernaktion „Selbsttest“: DNS, Zeit-Sync, freier Speicher (ab 1 GB), HDMI, Zertifikat (mehr als 14 Tage), Inhalte – Ergebnis als Zeile mit ✓/✗ unter „Letzte Befehle“.
- **Umgesetzt (0.70.0, Diagnose 2a):** Verläufe wahlweise über 24 Stunden oder 7 Tage (Tabelle dann je Tag); Erreichbarkeit als Streifen (je Stunde bzw. je 6 Stunden) mit Anteil in 7 Tagen und 24 Stunden – Lücken über 12 Minuten zählen als nicht erreichbar, beobachtet ab der Kopplung des aktiven Geräts; Pausen als Ereignisse über 7 Tage. Die Flotte zeigt unter 95 % in 7 Tagen (nach mindestens einem Tag) einen Hinweis. Wiedergabe-Gesundheit (Agent 0.70.0): letzter Folienwechsel; Bildprüfung alle 10 Minuten am Bildschirmfoto auf dem Player (schwarz; hängt, wenn die Oberfläche eine neue Folie meldet, das Bild aber gleich bleibt, oder bei mehreren Folien 30 Minuten kein Wechsel) – nicht in der Abschaltzeit und nicht bei von der IT ausgeschaltetem Display, die Bilder verlassen den Player nicht; Neustarts der Oberfläche durch den Watchdog, Skriptfehler und verworfene Video-Bilder seit dem Start des Agents. Ereignisse: Neustart der Oberfläche, Bild schwarz/hängt/wieder in Ordnung. Neue Startgründe: nach Update (nur wenn danach eine andere Version läuft) und Watchdog (Boot-Status des Hardware-Watchdogs).
- **Umgesetzt (0.71.0, Diagnose 2b):** *Netz:* Paketverlust (das Gateway zählt unbeantwortete Pings, letzte 40 ≈ 10 Minuten), Verbindungsabbrüche in 24 Stunden, Namensauflösung des Servers (alle 5 Minuten, mit Dauer), WLAN-Kanal und Band (`iw`). *Inhalte:* letzter Abgleich, noch zu ladende Dateien und Größe, verworfene Dateien mit falscher Prüfsumme (seit dem Start, mit Anfang des Hashes), Zeitpunkt eines neuen, noch nicht übernommenen Stands. *Hardware:* Drosselung der CPU durch Hitze (Zähler seit dem Start, Takt jetzt), SSD aus dem SMART-Bericht (Zustand, Verschleiß, Medienfehler; eigener Dienst als root ohne Netz, alle 6 Stunden), Lese-/Schreibfehler der Datenträger, Fehler der Dateisysteme, Schreibschutz des Systems. Hinweise in der Flotte: Paketverlust über 5 %, ab 5 Abbrüchen in 24 Stunden, DNS fehlgeschlagen, neuer Stand seit über 24 Stunden nicht übernommen, SSD-Fehler, Verschleiß ab 80 %, Medien-, Lese-/Schreib- oder Dateisystemfehler, System nicht schreibgeschützt, verworfene Dateien. Ereignisse: Drosselung (höchstens einmal je Stunde), Datei mit falscher Prüfsumme.
- **Umgesetzt (0.72.0, Diagnose 2c, abgestimmt):** Keine Alarme und keine Grenzwert-Seite in der App – Alarme richtet die IT in ihrem Monitoring (Zabbix) ein. Dafür liefert `/metrics` die Diagnose **je Bildschirm** (Labels Kürzel, Name, Gruppe; nicht gemeldete Werte fehlen) und `deploy/README.md` beschreibt die Einbindung in Zabbix mit den Grenzen der Hinweise. Behoben: Der Endpunkt fragte ohne Bereiche ab und lieferte deshalb bei den Bildschirmen immer 0.
- **Umgesetzt (0.79.0, Diagnose aufgeräumt, nach Mockup):** Oben „Auf einen Blick“ (Erreichbar, Anzeige, Inhalte, Netz, Hinweis – Zustand immer auch als Wort). Jeder Reiter in Abschnitte gegliedert (System: Gerät, Hardware jetzt, Verlauf; Netzwerk: Verbindung, Qualität · 24 Stunden, Kopplung, Verlauf; Wiedergabe: Jetzt, Inhalte, Update). Werte mit Einheit und absolut (Speicher „18,2 von 29,5 GB belegt (62 %)“, Arbeitsspeicher aus der gemeldeten Größe, CPU-Last mit Zahl der Kerne – Agent meldet `ram_gesamt_mb` und `cpu_kerne`, die Stichproben speichern zusätzlich Arbeitsspeicher und CPU-Last). Fehlende Werte heißen „noch nicht gemeldet“ mit Grund (Agent zu alt mit nötiger Version, sonst noch keine Meldung). Hinweis, wenn der Agent älter ist als das Image (Image aus altem Stand gebaut). WLAN-Signal mit Wort (gut ab −67 dBm, schwach unter der Warngrenze). Verläufe mit y-Achse in der Einheit (Prozent fest 0–100), Zeitachse (alle 6 Stunden bzw. je Tag), schraffierten Lücken „keine Meldung“ und Wert unter Zeiger oder Pfeiltasten (Schieberegler-Muster); dazu Arbeitsspeicher und CPU-Last. Ereignisse mit Filter (Alle, Fehler, Befehle, Verbindung, mit Anzahl) und Art als Chip. Fernaktionen gruppiert in Prüfen und Eingreifen, „Player neu starten“ mit Bestätigung; letzter Selbsttest als Liste; Befehle, die der Agent nicht kennt, als „Nicht unterstützt – braucht Agent ab …“.
- **Umgesetzt (0.81.0, größte Programme):** Befehl `prozesse` (Agent ab 0.81.0): der Agent liest `/proc` zweimal im Abstand von 2 Sekunden, fasst Prozesse gleichen Namens zusammen (alle `chrom*` als „Chromium“), sortiert nach dem größeren Anteil an Arbeitsspeicher oder CPU und antwortet mit den 5 größten („Name ×Anzahl: MB, %“, höchstens 300 Zeichen). Die Diagnose zeigt die letzte Antwort als Tabelle (System › Größte Programme). Liegen Arbeitsspeicher oder CPU 5 Minuten über 90 %, misst der Agent einmal von selbst (danach höchstens einmal je Stunde) und schickt die Liste im Heartbeat (`prozesse`); `gateway_heartbeat` legt sie als Ereignis `hohe_last` ins Protokoll. Prozessnamen sind technische Programmnamen, keine Personendaten.
- **Flotte & Diagnose (IT):** Übersicht aller Player mit Version, Ring, Messwerten; Diagnose je Player mit Reitern System, Netzwerk, Wiedergabe, Ereignisse & Logs; Verläufe als Diagramme. Kennzahlen (Player, online, mit Hinweisen, offline), Filter „Nur mit Hinweisen“, Export als Excel. Verlauf aus einer Stichprobe des Heartbeats alle 5 Minuten, 24 Stunden angezeigt, 14 Tage gespeichert; Pausen ohne Meldung erscheinen als Ereignis. Netzwerk: Verbindung (Kabel/WLAN), Adresse, Router, VPN, Latenz (vom Gateway gemessen); Wiedergabe: was die Oberfläche zeigt, Playlist, Folie x von n. Screenshot und Logs der letzten Stunde auf Anforderung, nur für die IT. Testbild (60 Sekunden) auch am Bildschirm; Display aus/an nur mit HDMI-CEC am Gerät, „aus“ hält bis „an“ oder Neustart des Agents. Sammelaktion in der Flotte: alle, mit Hinweisen oder eine Gruppe; Seite neu laden, Identifizieren, Testbild, Player neu starten; vor dem Senden mit Anzahl und Namen (Entscheidung 12/2026).
- **Layouts & Zonen:** Layout je Gruppe (Abschnitt 7.3).

### 6.5 Synchronisation
- Ändert sich etwas, baut der Server das Manifest der betroffenen Bildschirme neu und meldet die neue Version über das Gateway.
- Der Agent lädt Manifest und fehlende Dateien (nach SHA-256), prüft Prüfsummen und schaltet erst um, wenn alles vollständig ist.
- Große Dateien (Videos) im **Nacht-Fenster 1–5 Uhr**, auf Wunsch sofort. Kleine Datenpakete (Termine, News) sofort. Bis die Verwaltung „sofort“ anbietet, ist das Nacht-Fenster am Gerät abgeschaltet: alles lädt sofort.
- Abgebrochene Downloads werden fortgesetzt. Nicht mehr benötigte Dateien löscht der Agent nach 7 Tagen oder wenn der Speicher knapp wird.
- **Ohne Netz** spielt der Player den letzten Stand weiter und blendet vergangene Termine selbst aus.

### 6.6 Updates
- Debian-Pakete über `unattended-upgrades` (nachts) in die aktive Systempartition – außer Kernel und Bootloader (für apt gesperrt; die kommen nur mit Image-Updates).
- **Image-Updates A/B** (Entscheidung 12/2026, Umsetzung vorgezogen vor Etappe 2c): Der Datenträger hat zwei Systempartitionen (A, B, je 6 GB, ext4, schreibgeschützt eingehängt), ein Bootmenü mit einem Kernel-Paket (UKI) je Version und die Datenpartition `/var` mit der Identität des Geräts. Ein Update schreibt nur in die unbenutzte Systempartition und ins Bootmenü – Kopplung, VPN-Identität und Inhalte bleiben.
  1. Die IT baut lokal (`build.sh --update`) ein Update-Paket (Systempartition und Kernel-Paket, komprimiert, mit Prüfsummen; ohne `/var`, also ohne Anmelde- und WLAN-Schlüssel) und lädt es in der Verwaltung hoch (Verwaltung › Updates, nur IT; eine tar-Datei `infobildschirme-update_<Version>.tar`, Grenze `UPDATE_MAX_MB`, Vorgabe 4.096). Der Worker prüft Aufbau, Prüfsummen (auch das entpackte System) und Version und **signiert** es mit dem Manifest-Zertifikat aus der Zwischen-CA; die Prüfsumme des hochgeladenen Pakets steht zum Abgleich mit dem Bau in der Verwaltung.
  2. Freigabe **in Ringen**: Ring 0 (Staging-Gerät), Ring 1 (Pilot), Ring 2 (alle); Warnung, wenn der vorige Ring noch nicht lange genug ohne Zurücksetzen läuft (umgesetzt: Ring übersprungen, vorige Freigabe jünger als 24 Stunden, oder ein Bildschirm eines früheren Rings meldet für diese Version Fehler oder Zurücksetzen). Ring je Bildschirm in Verwaltung › Updates (Vorgabe Ring 2).
  3. Das Manifest nennt das Ziel (`update`: der signierte Umschlag der höchsten Version, die für den Ring des Bildschirms freigegeben ist; nur für Player, die Updates kennen). Der Agent prüft Signatur und Prüfsummen gegen die Wurzel-CA **aus dem Image** (`/etc/infobildschirme/update-wurzel.pem`; nicht aus der Kopplung, die auf der beschreibbaren Datenpartition liegt), lädt die Dateien über das Gateway (`/v1/dateien/<sha256>`, mTLS, fortsetzbar) und lässt einen eigenen Dienst als root (`infobildschirme-update.service`, `infobildschirme-agent update-einspielen`) die Systempartition in die freie Partition schreiben, vom Datenträger prüfen, nach der Version benennen und das Kernel-Paket mit drei Startversuchen ins Bootmenü legen. Laden und Einspielen im Fenster 1–3 Uhr (vor dem nächtlichen Neustart; `INFOBILDSCHIRME_UPDATE_SOFORT=1` für Staging und Tests). **Update jetzt** (0.26.0, Entscheidung 12/2026): Die IT kann ein freigegebenes, auf das Fenster wartendes Update in der Diagnose oder als Sammelaktion in der Flotte sofort einspielen lassen (Befehl `update_jetzt`, mit Bestätigung; öffnet das Fenster für diese Version zwei Stunden); nur Agents ab 0.26.0, keine Ringe überspringen, keine gescheiterten Versionen. Nur eine höhere Version als die laufende; die laufende muss bestätigt sein. Eine Version, die fehlschlug oder zurückgesetzt wurde, versucht der Player nicht noch einmal (dafür eine neue Version bauen). Rückmeldung je Player über das Gateway (`update_stand`: wartet, lädt, bereit, einspielen, aktuell, fehler, zurückgesetzt). (`systemd-sysupdate` liefert Debian 13 nicht mit – Entscheidung 12/2026.) Hochladen, Freigeben und Ring je Bildschirm in Verwaltung › Updates; dort auch **Löschen** (0.26.0) nicht freigegebener Versionen, die auf keinem Player laufen oder geladen werden, und fehlgeschlagener Prüfungen; `update-cli` im Worker-Container kann dasselbe (ohne Browser).
  4. **Gesundheitsprüfung:** Der Start gilt als gut, wenn binnen 10 Minuten die Oberfläche ein Lebenszeichen sendet und der Agent das Gateway erreicht oder ohne Netz das letzte Manifest abspielt (nicht: VPN verbunden – eine Netzstörung soll kein Update zurücksetzen). Dann wird die Version als gut markiert (`systemd-bless-boot`).
  5. **Zurücksetzen:** Nach drei erfolglosen Starts startet das Bootmenü die vorige Version; die Verwaltung zeigt „zurückgesetzt“ mit Version und Grund.
  - **Aufbau ab 0.56.0** (nach Mockup): oben „Paket hochladen“ als Knopf mit aufklappender Fläche (offen, solange keine Version da ist oder gerade hochgeladen/geprüft wird; Prüfsummen gekürzt mit „Kopieren“). Karte **„Im Rollout“** für die jüngste freigegebene Version mit Live-Punkt: je Ring Bildschirme aktuell/gesamt, Stufen (aktuell, bereit, lädt mit Prozent, Fehler, zurückgesetzt) als geteilter Balken, „Für Ring n freigeben“ am nächsten Ring; ein Klick auf einen Ring filtert die Tabelle; Fehler und Zurücksetzen als Hinweis mit Bildschirmnamen. **Versionen** kompakt (Prüfsumme gekürzt, „x von y aktuell“ mit Balken, Freigabe ändern, Löschen). **Stand je Bildschirm** mit Filtern (Alle, Ring 0/1/2, Lädt, Fehler) mit Anzahl, Version als „läuft → Ziel“, Ring ändern über Anhaken und „Ring ändern (n)“ statt Auswahlfeld mit Knopf je Zeile.
  - **Umgesetzt (0.41.0, live):** Die Seite Verwaltung › Updates zeigt alles in (fast) Echtzeit über Server-Sent Events: Hochladen mit Ablagefläche, Version aus dem Dateinamen, Fortschritt mit MB, Geschwindigkeit und Restzeit; danach die Prüfung als Schritte (Hochgeladen → Prüfsumme und Signatur → Bereit zur Freigabe). Je Bildschirm der Weg Wartet → Lädt → Bereit → Spielt ein und startet neu → Aktuell (oder Fehler/Zurückgesetzt), beim Laden mit Balken, Prozent, Geschwindigkeit und Restzeit (Agent ab 0.41.0 meldet den Fortschritt alle 5 Sekunden).
  - **Umgesetzt (0.84.0, Bau aus der Verwaltung; Entscheidungen: gleicher Docker-Host, Stick 24 Stunden, Bau auf Knopfdruck):** Karte „Image bauen“ unter Verwaltung › Updates: Update-Paket und/oder Installations-Stick für die Version des Servers. Ein eigener Container (`bau`, Profil `bau`, `privileged`) mit dem Quellstand seiner Version holt Aufträge mit `BAU_TOKEN` über `/api/bau/v1` (Abfrage alle 15 s, keine eingehenden Verbindungen), meldet Protokollzeilen (höchstens 200 kB je Auftrag) und das Ergebnis; Auftrag für eine andere Version lehnt er ab. Höchstens ein offener Auftrag; ohne Rückmeldung nach 3 Stunden Fehler. Ergebnisse im gemeinsamen Volume (`BAU_AUSGABE`): das Update-Paket geht in die übliche Prüfung (`update.pruefen`, danach nicht freigegeben), der Stick bleibt 24 Stunden zum Download (nur Verwaltung, Anmeldung höchstens 15 Minuten alt, Protokoll `stick_heruntergeladen`), dann löscht ihn der Worker (`bau.aufraeumen`, stündlich). Lokale Einstellungen der IT (`deploy/bau-lokal/`) nur lesend im Bau-Dienst, nie in der Verwaltung.
  - Der Umstieg auf die A/B-Aufteilung geschieht einmal mit dem Installations-Stick und „Gerät behalten“ (ohne neue Kopplung und VPN-Anmeldung).
  - Der Server liefert jedem Player nur Felder und Folienarten, die dessen gemeldete Version kennt („Manifest je Player-Version“), damit ein Server-Update keinen Player bricht, der noch auf sein Image-Update wartet.
  - **Geändert (0.44.0):** „Update jetzt einspielen“ für einen Bildschirm steht unter Verwaltung › Updates in der Zeile des Bildschirms (Server prüft: freigegeben, wartend oder bereit, Agent ab 0.26.0); die Diagnose verweist dorthin und nimmt den Befehl nicht mehr an. Mehrere Player: Sammelaktion der Flotte.
  - **Umgesetzt (0.42.0, Hinweis für ältere Player):** Beim Bauen der Manifeste vergleicht der Worker je Bildschirm, was der Player bekommt, mit dem, was ein aktueller Player bekäme (Playlists und Zeitplan). Fehlt etwas, speichert er die nötige Version, die Zahl der ausgelassenen Folien und Einträge und ob nur der Rückfall bleibt. Flotte und Diagnose zeigen es unter „Hinweise“ (z. B. „1 Folie nicht gezeigt: braucht Player ab 0.40.0“), die Playlist-Seite nennt die betroffenen Bildschirme. Ein neues Manifest entsteht dadurch nicht.

### 6.7 Manifest
JSON je Bildschirm, versioniert und signiert:
- Bildschirm (ID, Ausrichtung, Auflösung, Zeitzone `Europe/Berlin`, Drehung nur wenn nicht 0°), Layout mit Zonen.
- Abschaltzeit, Zeitplan-Einträge, Ausnahmen mit konkreten Daten für die nächsten 60 Tage.
- Playlists mit Folien (Art, Dauer, Datei-Referenzen mit SHA-256, Vorlage und Felder, Hochformat ja/nein); ab 0.38.0 Kampagnen-Folien und `kampagnen` (Abschnitt 7.5).
- Daten-Schnappschüsse für dynamische Folien (Termine der nächsten 30 Tage, News), mit Zeitstempel. Umgesetzt: `spielplan` mit den Terminen, die die Folien des Bildschirms zeigen (ab 0.73.0 nach den Spielstätten und Sparten der Folien, vorher nach den Anzeigegruppen der Gruppe), und den nötigen Produktionen; nur vorhanden, wenn eine Vorlage eingeplant ist.
- Notfall-Zustand.
Der Player berechnet daraus selbst, was gerade gilt (Abschnitt 9.2).
- **Signatur:** ECDSA P-256 über den Manifest-Text mit einem eigenen Zertifikat aus der Zwischen-CA (Verwendungszweck codeSigning); der Player prüft gegen die Wurzel-CA aus der Kopplung. Der Agent holt das Manifest über das Gateway (mTLS). Format und Prüfschritte: `docs/gateway-protokoll.md`.

## 7. Inhalte

### 7.1 Folienarten
| Art | Quelle | Hinweise |
|---|---|---|
| Video | Upload | ohne Ton (Tonspur wird entfernt), H.264 1080p als Abspielformat |
| Bild | Upload | Ausschnitte quer/hoch über Fokuspunkt |
| Dynamisch | Datenquelle | z. B. „Spielplan heute“, „Diese Woche“, „News für Bildschirme“ |
| Vorlage | Formular oder Datenquelle | Abschnitt 7.4 |
| Seite | Raster mit Zonen | Abschnitt 7.3 (ab 0.54.0) |
| PDF | Upload | je Seite eine Folie (in Bilder umgewandelt) |

- **Hochladen (0.34.0):** Mehrere Dateien auf einmal, per Auswahl oder Hineinziehen (das Dateifeld bleibt sichtbar und per Tastatur bedienbar). Je Datei eine Zeile mit Name (aus dem Dateinamen vorbelegt), Art, Größe, Fehlern und Hinweisen, vor dem Hochladen: falsche Art, zu groß, leer; bei Bildern „zu klein für Quer-/Hochformat“ und „schmaler Ausschnitt, Fokuspunkt prüfen“; bei Videos, dass sie nur im eigenen Format laufen. Hochgeladen wird nacheinander mit Fortschritt je Datei; eine fehlerhafte Datei bleibt mit Meldung stehen, die anderen laufen weiter. Abbrechen stoppt den laufenden Upload und die übrigen. Solange etwas hochlädt, fragt der Browser vor dem Verlassen der Seite.
- **Vorschau und Dubletten (0.35.0):** Je Datei ein kleines Vorschaubild (bei Videos das erste Bild); aus den Maßen des Videos der Hinweis, in welchem Format es läuft. Dateien bis 100 MB prüft der Browser vorab per SHA-256 gegen die Medien des gewählten Bereichs (bei Wechsel des Bereichs erneut); der Server prüft beim Hochladen immer. Gibt es die Datei im Bereich schon, steht „Schon vorhanden als ‚…‘“ mit Link zum Medium, und sie wird nicht noch einmal angelegt. In einem anderen Bereich ist dieselbe Datei keine Dublette.
- **Umgesetzt (0.85.0, Medien überarbeitet, nach Mockup):** *Übersicht:* Suche nach Name oder Kürzel (`M-12`, `12`), Filter mit Anzahl (Alle, Bilder, Videos, Unbenutzt, Prüfen = Fehler, in Arbeit oder „Nutzbar bis“ vorbei), Sortierung (neueste, Name, Größe, Verwendung), Raster mit Vorschaubildern oder Liste (höchstens 5 Spalten); alles in der Adresse, also teil- und verlinkbar. Je 40 Medien, „Weitere anzeigen“ lädt nach. Kopfzeile mit Anzahl und Speicher; Hochladen liegt hinter „Dateien hochladen“ (offen, solange es noch keine Medien gibt). Auswahl über Haken, Sammelaktion „Löschen“ mit Rückfrage (unbenutzte werden gelöscht, verwendete bleiben, der Toast sagt es) und für die IT „Kopieren“/„Verschieben“ in einen anderen Bereich. Ein Klick irgendwo auf die Kachel öffnet das Medium. *Details:* Vorschau je Format im Display-Rahmen mit Umschalter Querformat / Hochformat / Fokuspunkt und dem Anteil, der beim Zuschnitt wegfällt; „Verwendet in“ mit Playlist (Folie n), Seite (Zone n) und Kampagne (bis Datum) als Links; Angaben *Name*, *Bildnachweis* (optional, für den eigenen Nachweis, wird nicht auf den Bildschirmen gezeigt) und *Nutzbar bis* (optional): Ab dem Tag danach lassen die Manifeste das Medium in Playlists, Seiten und Kampagnen weg, 14 Tage vorher und wenn eine Kampagne länger läuft gibt es einen Hinweis. *Datei:* Format, Pixel und Größe des Originals (trägt der Worker ab 0.85.0 nach), Fassungen mit Größe, Prüfsumme, hochgeladen von/am. *Hinweise:* starker Zuschnitt (ab 30 %), Original kleiner als 1920 px, Nutzbar-Datum. „Original herunterladen“ (Dateiname aus dem Namen) und „Datei ersetzen …“ (gleiche Art; das Medium bleibt überall, wo es verwendet wird, Fokuspunkt wird zurückgesetzt, Umrechnung startet neu, protokolliert). Löschen nur, solange es nirgends verwendet wird (auch nicht in Kampagnen).

Folienarten haben feste Farben (Design-Bausteine: KindTag).

### 7.2 Playlists
- Assistent in vier Schritten: **Grunddaten** (Name, Ausrichtung quer/hoch/beides, leer oder Kopie einer bestehenden Playlist) → **Folien** (aus Kampagnen, Medien, Vorlagen, Dynamisch hinzufügen; Reihenfolge mit Pfeil-Knöpfen, kein Ziehen nötig) → **Zuweisen** (Gruppen; Standard mit Tagen und Zeitfenster, Sonder-Zeitplan mit Termin, oder ohne Zuweisung als Entwurf) → **Prüfen** (Zusammenfassung, Hinweise, Vorschau quer/hoch).
- Eine Zuweisung legt die passenden Zeitplan-Einträge an (Abschnitt 9). Überschneidungen zeigt die Zeitplan-Prüfung.
- **Umgesetzt (0.25.0, Assistent):** „Playlist anlegen“ startet immer den Assistenten (abgestimmt). *Grunddaten:* Name, Ausrichtung, Bereich, leer oder Kopie einer Playlist desselben Bereichs (Folien werden kopiert, Änderungen betreffen nur die Kopie). *Folien:* die Seite der Playlist (Medien und Vorlagen; Kampagnen und „Dynamisch“ folgen, wenn es sie gibt – abgestimmt); solange die Playlist ein Entwurf ist, zeigt sie die Schritte. *Zuweisen:* mehrere Gruppen des Bereichs auf einmal, jede Eintragsart, Tage (täglich, Mo–Fr, Sa–So oder einzeln), alles oder nichts – bei einer Überschneidung wird nichts gespeichert und die Meldung nennt die Gruppe; oder ohne Zuweisung als Entwurf. *Prüfen:* Zusammenfassung, Hinweise (keine Folien, Umrechnung, falsches Format oder fehlende Fassung mit den betroffenen Bildschirmen, Entwurf) und die echte Player-Oberfläche quer/hoch, die die Playlist in Schleife spielt. Tage sind jetzt auch auf der Seite Zeitpläne wählbar.
- Folien ohne Hochformat-Fassung werden auf Hochformat-Bildschirmen übersprungen; die Prüfung nennt die betroffenen Bildschirme.
- **Umgesetzt (0.88.0, Fußleisten, Entscheidung 12/2026, Variante B):** Eigene Sammlung **Inhalte › Fußleisten** je Bereich (Kürzel `F-xx`): Name und drei Plätze *Links · Mitte · Rechts*, je einer von *Logo*, *Uhr und Datum*, *Nächste Vorstellung*, *Web-Adresse mit QR-Code* oder *Leer*; jeder Inhalt höchstens einmal, mindestens ein Platz gefüllt (Fehler am Platz). Vorgabe Logo · Nächste Vorstellung · Uhr. Kopieren, Löschen nur ohne Verwendung (mit Bestätigung), Liste mit Verwendung. In den **Einstellungen der Playlist** wählt man „Fußleiste“ (Keine oder eine des Bereichs); sie steht auf dem Player **unter allen Folien** (quer 128, hoch 160 Design-Pixel) und bleibt beim Folienwechsel stehen, die Folien spielen darüber. Links steht links, Mitte mittig, Rechts rechts; kein Umbruch, keine Bewegung. *Nächste Vorstellung nie leer:* die nächste von heute, sonst die nächste danach („Morgen 18:00“, „Sa 16.1. 19:00“); weggelassen wird, was die Folie schon zeigt (ihre Produktion; heutige Vorstellungen, wenn sie „Heute“, „Woche“ oder den Monatsspielplan zeigt). Steht eine Fußleiste unter der Playlist, lassen „Fokus“ und „Monatsspielplan“ ihre eigene Web-Adresse weg. Notfall, Abschaltzeit und Rückfall bleiben ohne Fußleiste. Eine kopierte Playlist behält die Fußleiste; in einen anderen Bereich kopiert oder verschoben startet sie ohne. Nur Player ab 0.88.0; ältere spielen ohne Fußleiste.
- **Umgesetzt (0.89.0, Texte in der Fußleiste, nach Mockup abgestimmt):** *Aufteilung* „Drei Plätze“ (der Platz *Texte* bekommt die halbe Leiste, die anderen je ein Viertel) oder „Ganze Leiste“ (Texte über die ganze Breite, rechts klein die Uhr). Bis zu **drei Texte** (je höchstens 80 Zeichen) mit Symbol (Information, Achtung, Einlass, Beginn / Pause, Kasse / Karten, Garderobe, Gastronomie, Bar, WC, Aufzug, Treppe, Barrierefrei, Handy aus, Fotografieren verboten) und optional „Gilt bis“ (einschließlich, danach fällt der Text heraus). Sie **wechseln nach der Uhr** in fester Dauer (8, 10, 15 oder 20 s, Vorgabe 10), unabhängig von den Folien – alle Bildschirme zeigen gleichzeitig denselben; harter Wechsel, klein „1/3“ daneben. **Wichtig:** höchstens ein Text, „Gilt bis“ Pflicht; er steht allein als Band über der ganzen Leiste in der Farbe *Wichtig* (Token `screen-important`, unter Verwaltung › Darstellung änderbar, weiße Schrift mindestens 4,5 : 1), Symbol im Kreis, kein Wechsel, keine Bewegung. **Länge:** Texte brechen nie um; zu lange werden in drei Stufen kleiner. Der Editor prüft beim Tippen je Format (Querformat; Hochformat, sobald eine Playlist mit Hochformat die Fußleiste nutzt) mit einer Schätzung der Breite (etwas zu lang gerechnet) und lässt zu lange Texte nicht speichern; auch das Wählen an einer Playlist und eine Änderung prüfen die Formate der Playlists. **Lauftext** nur, wenn die Fußleiste ihn erlaubt (für Innenräume): Texte, die auch klein nicht passen, bis zur doppelten Breite laufen einmal durch (3 s stehen, 120 Design-Pixel je Sekunde bis zum Ende, 3 s stehen, ausblenden), im Takt der Uhr; der Text behält so viele Takte, wie er braucht. Wichtige Texte laufen nie. Passt ein gespeicherter Text auf dem Player doch nicht, kürzt er als Notbremse mit „…“. Die Liste nennt Inhalt, Zahl der Texte und „Wichtig bis …“. Nur Player ab 0.89.0; ältere zeigen die Plätze ohne Texte (ganze Leiste: nur die Uhr).

### 7.3 Seiten (früher: Layouts und Zonen)
- **Umgesetzt (0.54.0, Seiten, nach Mockup abgestimmt):** Eigene Sammlung **Inhalte › Seiten** je Bereich (Kürzel `SE-xx`). Eine Seite hat einen Namen, ein **Raster** und eine Dauer (3–600 s, mit einem Video in einer Zone so lang wie das Video). Raster: *Vollbild*, *Haupt + Fuß*, *Haupt + Seite*, *Halb / halb*, *Haupt + Seite + Fuß*. Quer: Seitenleiste rechts 32 %, Halb je 50 %, Fußleiste 12 %; hochkant stehen die Zonen untereinander (Fußleiste 9 %). Je Zone eins von:
  - *Medium* (Bild oder Video des Bereichs; der Server nimmt die Fassung, die zur Form der Zone passt – eine halbe Querfläche ist hochkant –, sonst die andere, die der Player zuschneidet; der Editor nennt fehlende Fassungen),
  - *Text* (Oberzeile, Titel, Text bis 400 Zeichen, Hinweiszeile; lange Titel werden kleiner, nie abgeschnitten),
  - *Baustein* aus dem Spielplan, live auf dem Player berechnet (auch offline): **Produktion** (Bild, Titel, Termine; quer mit Bild links), **Termine** (kommende Vorstellungen, wahlweise je Spielstätte, Sparte, Produktion, mit oder ohne Kartenstatus; was nicht passt: „+ N weitere“), **Nächste Premiere** (der Server wählt die nächste Premiere – bis 0.72 der Anzeigegruppen des Bildschirms –, wahlweise einer Sparte, auch nach den 30 Tagen; der Player zählt die Tage, nichts läuft), **Heute** (wie die frühere Vorlage; im Vollbild in deren Gestaltung; ohne Vorstellungen Hinweis oder Seite überspringen), **Woche** (diese ab heute oder nächste, Mo–So, spielfreie Tage stehen da).
  - Die *Fußleiste* nimmt nur kleine Inhalte auf: nächste Vorstellung heute, Uhr und Datum, Web-Adresse mit QR-Code, Logo (mindestens eins). **Entfallen (0.88.0):** Seiten haben keine Fußleiste mehr, Raster sind nur noch *Vollbild*, *Haupt + Seite* und *Halb / halb*; die Fußleiste gehört zur Playlist (Abschnitt 7.2). Das Update macht aus jeder Fußzone eine benannte Fußleiste ihres Bereichs („Fußleiste von <Seite>“, gleiche zusammengelegt; Inhalte in der Reihenfolge Logo, Uhr, Vorstellung, Adresse auf die Plätze verteilt), die Seite wird *Vollbild* bzw. *Haupt + Seite*, und jede Playlist ohne Fußleiste übernimmt die häufigste ihrer Seiten. Hatten ihre Seiten verschiedene, zeigt die Playlist „Bitte Fußleiste prüfen“ bis zur Wahl oder „Passt so“.
- Seiten kommen über **„Seite hinzufügen“** auf der Seite der Playlist dazu (nur Seiten desselben Bereichs) und stehen dort wie ein Medium; die Dauer stellt man an der Seite ein. Änderungen an einer Seite wirken in allen Playlists. Eine Seite in einer Playlist lässt sich nicht löschen; ein Medium in einer Seite auch nicht.
- Editor (ab 0.55.0, nach Mockup Variante B): **ein Schritt** – „Seite anlegen“ öffnet gleich den Editor mit Name, Raster und Zonen, gespeichert wird erst mit „Seite anlegen“; links Formular (Zonen aufklappbar mit Kurzfassung, Fehler an der Zone, die Zone mit Fehler öffnet sich), rechts groß und mitlaufend die **Live-Vorschau des Entwurfs** mit Umschalter Quer/Hochkant. Der Editor schickt den Entwurf eine halbe Sekunde nach jeder Änderung; noch nicht gefüllte Zonen zeigt die Vorschau als „… – noch leer“ und nennt sie, bei anderen Problemen bleibt der letzte vollständige Stand stehen (so beschriftet). Ein Klick auf eine Zone in der Vorschau öffnet ihre Felder (nur wo jede Zone mindestens 24 px hoch ist; sonst über die Überschriften). Stand „Ungespeicherte Änderungen“ / „Alles gespeichert“. Liste mit Stand (*Bereit*, *Nicht verwendet*, *Fassung fehlt*).
- Die Vorlage **„Heute im Spielplan“ entfällt**; die Migration macht aus jeder solchen Folie eine Seite *Vollbild* mit dem Baustein *Heute* an derselben Stelle. Eine „Hinweis“-Folie ist eine Seite mit Text. Nur Player ab 0.54.0; ältere bekommen eine reine Heute-Seite als die frühere Vorlage, andere Seiten lassen sie aus.

Bis 0.52.0 (entfallen):

| Layout | Zonen | Zweck |
|---|---|---|
| Vollbild + Fußleiste | Haupt, Fuß | Trailer fast bildschirmfüllend, unten Uhr und Laufband |
| Haupt + Seitenleiste | Haupt, Seite, Fuß | rechts dauerhaft Infos, z. B. „Heute im Spielplan“ |
| Medien + Infos | Haupt, Seite, Fuß | halb Bild/Video, halb Infos – gut für Stelen |
| Vollbild | Haupt | nur die Playlist, z. B. am Premierenabend |
- Je Layout eine Fassung für quer und hoch. Layout je Gruppe; die Vorschau zeigt alle betroffenen Bildschirme.
- **Entfallen (0.53.0, Entscheidung 12/2026):** Layouts und Zonen je Gruppe sind entfernt (Seite „Bildschirme › Layouts“, Spalten der Gruppen, Zonen im Player). Alle Gruppen spielen Vollbild. Zonen gehören künftig zur neuen Folienart **„Seite“** (Raster mit Zonen für Medium, Text und Bausteine, eigene Sammlung unter Inhalte, in Playlists wie ein Medium); Vorlagen aus der API laufen immer im Vollbild. Das Manifest schickt weiter `layout: vollbild`, weil Player 0.47.0 bis 0.52.0 das Feld verlangen.
- **Umgesetzt (0.47.0, Layouts und Zonen):** Seite **Bildschirme › Layouts** (nur IT): je Gruppe eines der vier Layouts, Seitenleiste mit *Heute im Spielplan*, *Uhr und Datum* oder *Nächste Vorstellungen der Woche* (höchstens 6 Einträge, dann „+ N“), Fußleiste mit beliebiger Auswahl aus *Uhr und Datum*, *Nächste Vorstellung heute*, *Web-Adresse mit QR-Code* und *Logo* (mindestens eins; kein Laufband, siehe Entscheidungen); Vorschau quer und hoch mit der echten Player-Oberfläche. Quer: Seitenleiste rechts (32 % bzw. halb), Fußleiste 12 %; hoch: untereinander, Fußleiste 9 %. Die Hauptzone spielt die Playlist; Vorlagen rechnen mit der Größe der Zone, „Medien + Infos“ dreht die Hauptzone (quer → hochkant, hoch → quer), Medien- und Produktionsbilder kommen in der Fassung der Zone. Steht die Web-Adresse in der Fußleiste, lassen Vorlagen ihre weg. Notfall, Abschaltzeit und Rückfall bleiben bildschirmfüllend. Nur Player ab 0.47.0; ältere spielen Vollbild, Flotte und Diagnose zeigen den Hinweis.

- **Umgesetzt (0.86.0, Ausrichtung, abgestimmt; Fußleisten-Teil entfallen mit 0.88.0):** *Text-Zone:* „Ausrichtung“ Links (Vorgabe) · Mitte · Rechts und „Senkrecht“ Oben · Mitte (Vorgabe) · Unten, für den ganzen Block; die Akzentlinie der Hinweiszeile steht bei Mitte oben, bei Rechts rechts. *Fußleiste:* „Anordnung“ Links · Mitte · Rechts · Verteilt (Logo links, Uhr Mitte, Adresse rechts; ein einzelner Inhalt steht dann in der Mitte); neue Fußleisten sind verteilt, bestehende bleiben links. *Nächste Vorstellung:* Zeigt eine andere Zone „Heute“ oder „Woche“, lässt der Server sie aus der Fußleiste weg (wirkt auf allen Playern); gehört sie zur Produktion einer anderen Zone (Produktion, Termine einer Produktion, nächste Premiere), lässt der Player sie weg (ab 0.86.0). Der Editor sagt das am Haken. Ausrichtung und Anordnung bekommen nur Player ab 0.86.0; ältere zeigen links wie bisher.

### 7.4 Vorlagen
- **Vorlagen baut die Entwicklung**, nicht die Redaktion. Jede Vorlage ist eine Svelte-Komponente in `apps/player-web` mit einer Felddefinition:
  ```ts
  export const fokus = defineVorlage({
    name: "Produktion im Fokus",
    formate: ["quer", "hoch"],
    quelle: "produktion",
    felder: {
      titel:      { typ: "text", pflicht: true, maxZeilen: 3, stufen: [112, 92, 72] },
      untertitel: { typ: "text", maxZeilen: 2 },
      team:       { typ: "liste", von: "leitung", max: 4 },
      termine:    { typ: "termine", max: [3, 5] },
      bild:       { typ: "bild", fokuspunkt: true, nachweis: "pflicht" },
    },
  });
  ```
- Vorlagen kennen nur das **eigene Datenmodell** (Abschnitt 8.2), nie die API direkt.
- Vorlagen v1: Produktion im Fokus, Nächste Premiere (Countdown), Heute im Spielplan, Diese Woche, Hinweis (Titel und Text von Hand) – Premiere, Heute, Woche und Hinweis sind seit 0.54.0 Bausteine einer Seite (7.3) – Intranet-News, Tagesplan (Excel), PDF-Aushang. Die Gestaltungsregeln stehen in den Design-Bausteinen (Abschnitt 13).
- Die Redaktion wählt Vorlage, Produktion und Optionen (Anzahl Termine, Bild an/aus, Spielstätte, was bei leeren Terminen geschieht) und kann einzelne Felder überschreiben.
- Jede Vorlage hat E2E-Tests für Grenzfälle: längster Titel, kein Bild, keine Termine, Hochformat.
- **Umgesetzt (Etappe 2b):** „Produktion im Fokus“ (Produktion, Anzahl Termine 0–5, Bild an/aus, ohne Termine überspringen oder zeigen, eigener Titel/Untertitel) und „Heute im Spielplan“ (Spielstätte oder alle, ohne Vorstellungen Hinweis oder überspringen; seit 0.54.0 Baustein einer Seite). Einzelheiten und Abweichungen: Entscheidungen 12/2026.
- **Umgesetzt (0.28.0, neue Fokus-Vorlage nach den gedruckten Tafeln):** Querformat: Bild links über die volle Höhe (Nachweis senkrecht im Rand daneben), daneben oben der Kopf (Logo zwischen zwei Wörtern je Sparte), Titel, Untertitel, Leitungsteam als Blöcke, Besetzung „Mit …“ (je Folie abschaltbar; bis 0.49.0 höchstens 4 Zeilen, ab 0.50.0 siehe unten) und rechts eine Spalte mit Spielstätte und Terminen (Hinweis wie „Premiere“ über dem Termin, mehrere Spielstätten am Termin); unten rechts die Web-Adresse. Hochformat: Bild oben, Termine zweispaltig unter dem Text. Termine: „alle kommenden“ (Vorgabe für neue Folien) – so viele passen, dann „+ N“; dafür bekommt das Manifest für Produktionen auf Fokus-Folien alle kommenden Termine (höchstens 60), unabhängig vom 30-Tage-Fenster. Farbe je Produktion zufällig, aber fest, aus den Farben der IT. Aussehen in **Verwaltung › Darstellung** (nur IT): Farben (Kontrast mindestens 4,5 : 1 auf Weiß), Kopf je Sparte (Sparten aus dem Spielplan, „Allgemein“ als Rückfall, „|“ trennt Wörter mit Abstand), Web-Adresse, eigene Schriften (WOFF2, Titel und Text). Nur für Player ab 0.28.0; ältere zeigen weiter die bisherige Fassung mit höchstens 5 Terminen. Reihe und Störer siehe unten (0.33.0).
- **Umgesetzt (0.33.0, Reihe und Störer):** Beide kommen aus der API und hängen am Termin; die Fokus-Tafel nimmt je Produktion den Wert des nächsten kommenden Termins, an dem das Feld gefüllt ist. **Reihe** = erste Reihe des Termins (Liste der Reihen/Festivals), als Zeile über dem Titel. **Störer** = Werbezeile des Termins, ohne eine solche der Hinweis des Termins; als Feld in der Farbe der Produktion (weiße Schrift) oben in der Terminspalte, ohne Terminspalte über dem Titel. Ist der Hinweis eines Termins schon der Störer, steht er dort nicht noch einmal. Hochformat: Besetzung höchstens 2 Zeilen (die Zeile ist doppelt so breit), damit Platz für Termine bleibt. Abdeckung der beiden Felder auf der Seite Datenquelle. Nur für Player ab 0.33.0.
- **Umgesetzt (0.36.0, „Produktionen im Fokus (automatisch)“):** Eigene Vorlage einer Playlist. Einstellungen: Spielstätten und Sparten (keine gewählt = alle), höchstens N Produktionen (1–20, Vorgabe 10), nächste Vorstellung innerhalb von 7, 14 oder 30 Tagen (Fenster des Schnappschusses), Produktionen ausschließen, dazu wie bei „Fokus“ Anzahl der Termine je Folie, Bild und Besetzung. Beim Bau des Manifests wählt der Server **je Bildschirm** die Produktionen mit Terminen in den gewählten Spielstätten und Sparten (bis 0.72 zusätzlich nur in den Anzeigegruppen des Bildschirms), sortiert nach der nächsten Vorstellung, und setzt für jede eine normale Fokus-Folie an die Stelle der Auswahl (feste, aus Folie und Produktion abgeleitete ID) – der Player braucht dafür nichts Neues. Die Auswahl erneuert sich mit jedem Bau (nach Änderungen im Spielplan und täglich nach Mitternacht). Findet eine Auswahl in einer Gruppe nichts, nennen Playlist, Assistent und Prüfung der Gruppe das.
- **Umgesetzt (0.40.0, „Monatsspielplan“):** nach dem gedruckten Monatsplan. Alle Vorstellungen (ab 0.73.0 der gewählten Spielstätten und Sparten, keine gewählt = alle) von heute bis zum Monatsende; ab 7 Tagen vor Monatsende bis zum Ende des nächsten Monats (abgestimmt; der Schnappschuss reicht dann 40 statt 30 Tage; seit 0.45.0 ersetzt durch das Auffüllen, siehe unten). Spalten: quer 3, hoch 2 (abgestimmt), getrennt durch eine Linie; Monatskopf bei jedem Monat und auf jeder Seite; je Termin Tag (nur beim ersten Termin des Tags, am Wochenende fett), Uhrzeit, Sparte, Preis rechts, Zeile über dem Titel (Reihe, sonst Werbezeile, sonst Hinweis), Titel, Untertitel, Spielstätte und Einführung (abgestimmt). Was nicht passt, kommt auf die nächste Seite (abgestimmt, nie scrollen); die Dauer der Folie gilt je Seite, die Folie bleibt so lange, wie ihre Seiten brauchen. Kopf und Fuß aus der Darstellung (allgemeine Zeile). Nur Player ab 0.40.0.
- **Geändert (0.49.0, ruhiger Monatsspielplan, nach Mockup abgestimmt):** Hochformat einspaltig (statt zwei Spalten): je Termin Tag, Uhrzeit, Titel mit Untertitel und Spielstätte, rechts Sparte und Preis in einer festen Spalte ohne Umbruch. Untertitel und Spielstätte klein in normaler Schreibweise, Hinweise wie „Zum letzten Mal …“ klein in der Akzentfarbe über dem Titel, Linie nur zwischen Tagen. Querformat bleibt dreispaltig mit derselben Gliederung (Sparte und Preis in der Zeile der Uhrzeit). Fuß in einer Linie: Seitenkreis mit „4 / 7“ links, Web-Adresse klein und grau ohne „https://“ und „www.“ rechts, daneben ein kleiner QR-Code. Die Adresse auf Fokus-Folien und in der Fußleiste der Layouts sieht genauso aus.
- **Umgesetzt (0.51.0, Logo aus der Verwaltung, abgestimmt):** Unter **Verwaltung › Darstellung** (nur IT) lädt die IT ein Logo hoch: SVG, PNG oder WebP, höchstens 900 KB, am Inhalt geprüft (SVG ohne DOCTYPE und Entitäten). Der Worker rechnet es in ein verlustfreies WebP mit Transparenz um (lange Seite 1.024 px; SVG wird aus dem Speicher gezeichnet und kann keine anderen Dateien nachladen); bis dahin zeigt die Seite „Wird umgerechnet …“, danach eine Vorschau, bei einer unlesbaren Datei die Fehlermeldung. Die Bildschirme bekommen das Bild über das Manifest (`darstellung.logo`) und zeigen es im Kopf von „Produktion im Fokus“ und „Monatsspielplan“, in der Fußleiste der Layouts und auf der Rückfall-Anzeige – vor dem Logo des Geräts (`/etc/infobildschirme/logo.svg`), das ohne Logo der Verwaltung weiter gilt. Das Startbild (vor dem Kiosk) zeigt weiter das Logo aus dem Image. Entfernen mit Bestätigung; alles im Protokoll. Nur Player ab 0.51.0; ältere zeigen das Logo des Geräts.
- **Geändert (0.59.0, Logo größer):** Das Logo im Kopf von „Produktion im Fokus“ und „Monatsspielplan“ ist 100 px hoch (statt 68 px, bezogen auf 1.080 px), etwa das 1,6-Fache der Kopfschrift. Der Worker schneidet beim Umrechnen transparente oder einfarbige Ränder ab, damit jedes Logo diese Höhe auch füllt; ein schon hochgeladenes Logo wird einmal neu umgerechnet. Ohne Logo bleibt der Kopf so hoch wie bisher.
- **Geändert (0.66.1, Logo nach Form, Umlaute):** Die Höhe des Logos folgt dem Bild (höchstens 100 px); ein breites Logo lässt keinen leeren Streifen mehr. Ohne Kopfwörter darf es bis 60 % der Breite nutzen (sonst 30 %); Verwaltung › Darstellung weist darauf hin, die Kopfwörter leer zu lassen, wenn das Logo schon Wörter enthält. In „Produktion im Fokus“ schneidet die Textspalte nicht mehr hart ab (`overflow: clip` mit Rand), damit die Punkte von Ä, Ö, Ü über der ersten Titelzeile sichtbar bleiben; das Layout bleibt gleich.
- **Geändert (0.90.0, Darstellung überarbeitet, nach Mockup abgestimmt):** Zwei Spalten: links die Einstellungen (Logo, Farben der Produktionen, Kopfzeile je Sparte, Web-Adresse, Wichtig in der Fußleiste, Schriften), rechts eine **Vorschau** mit Platzhaltern in den Standardschriften (Produktion im Fokus, Folie mit Fußleiste, Fußleiste mit wichtigem Text, Ersatzbild; quer und hoch), die dem Getippten sofort folgt. **Ein „Speichern“** oben mit Stand („Alles gespeichert“ / „Ungespeicherte Änderungen“) für Farben, Kopf, Adresse und Wichtig; Logo und Schriften wirken wie bisher gleich nach dem Hochladen. **Farben als Kacheln** mit Kontrast; ein Klick zeigt die Farbe in der Vorschau, „Farbe hinzufügen“ öffnet Farbwahl des Browsers und Feld für #rrggbb mit Kontrastprüfung beim Tippen. Ist eine Farbe zu hell, schlägt die Seite eine dunklere im selben Farbton vor (in OKLCH abgedunkelt bis 4,5 : 1) und übernimmt sie mit einem Klick; dasselbe für die Farbe „Wichtig“ (weiße Schrift). Auch die Fehlermeldung des Servers nennt den Vorschlag. Kontrastwerte werden abgerundet angezeigt.
- **Geändert (0.50.0, Besetzung nutzt den Platz, abgestimmt):** Im Querformat hat die Besetzung keine feste Zeilengrenze mehr: Sie füllt die Textspalte bis unten. Passt sie nicht ganz, wird nach ganzen Namen gekürzt (Namen kommen mit Komma getrennt) und „u. a.“ angehängt – nie mitten im Namen; ein Name bricht nicht um (bis 28 Zeichen). Im Hochformat bleibt es bei höchstens 2 Zeilen, damit die Termine Platz behalten. Auf der Seite Vorlagen nennt der Hinweis „Besetzung gekürzt“ die Zahl der fehlenden Namen. Ohne Kommas kürzt der Player wie bisher am Zeilenende mit „…“. Ältere Player zeigen weiter höchstens 4 Zeilen.
- **Umgesetzt (0.45.0, Monatsspielplan und Fokus):**
  - *Auffüllen* (abgestimmt, statt der 7-Tage-Regel): Der Plan zeigt bis Monatsende. Ist die einzige oder letzte Seite weniger als zu zwei Dritteln gefüllt, kommen ganze Tage des Folgemonats (mit Monatskopf) dazu, bis die Seite voll ist; nie eine eigene Seite dafür, nie ein geteilter Tag. Ohne Termine im Monat füllt der Folgemonat die Seite. Der Schnappschuss reicht dafür 62 Tage.
  - *Seitenanzeige* (abgestimmt, bewusste Ausnahme von „keine Bewegung außer Folienwechsel“): neben „Seite 1 von 3“ ein kleiner Kreis, der sich in der Zeit einer Seite gleichmäßig füllt und mit der nächsten Seite neu beginnt.
  - *QR-Code* (abgestimmt): unter Verwaltung › Darstellung einschaltbar (nur mit Web-Adresse); auf „Produktion im Fokus“ und „Monatsspielplan“ links neben der Web-Adresse, schwarz auf weiß mit Ruhezone, vom Player selbst erzeugt (offline). Nur Player ab 0.45.0. Auf Fokus-Folien kostet er etwas Höhe: Termine und Besetzung bekommen entsprechend weniger Platz.
  - *Titel der Fokus-Folie:* Eine Zahl am Anfang bleibt beim nächsten Wort („6. Philharmonisches …“). Passt ein einzelnes Wort auch mit 72 px nicht in die Breite, stuft der Titel weiter auf 64 bzw. 56 px ab, statt das Wort zu umbrechen. Gemessen wird erst, wenn die eigenen Schriften geladen sind.
- **Umgesetzt (0.39.0, Seite „Inhalte › Vorlagen“):** Jede Vorlage mit der echten Player-Oberfläche durchspielen, ohne etwas zu speichern. Einstellungen wie in der Folie, dazu Ansicht (eine Gruppe oder alle Gruppen eines Bereichs – bestimmt die Termine) und Format. „Produktion im Fokus“ blättert durch alle Produktionen mit kommenden Vorstellungen (die der Ansicht zuerst, nach nächster Vorstellung), „automatisch“ durch das, was die Auswahl in der Ansicht findet; „Vorherige“/„Nächste“ und „Automatisch weiter“ (8 s). Hinweise je Produktion: aus den Daten (kein Bild, kein Bildnachweis, keine Termine in der Ansicht) und von der Player-Oberfläche gemessen (kleinste Titelstufe, Besetzung gekürzt, nicht alle Termine passen); Filter „nur mit Hinweisen“. „In Playlist übernehmen“ legt die Folie mit genau diesen Einstellungen in einer Playlist des Bereichs an.
- **Umgesetzt (0.27.0, Warnung):** Eine Fokus-Folie bekommt nur Termine in den nächsten 30 Tagen (ab 0.73.0: ihrer Spielstätten); ohne solche wird sie übersprungen (oder erscheint ohne Termine). Die Prüfung der Gruppe, der Schritt „Prüfen“ des Assistenten und die Seite der Playlist nennen das je Gruppe.
- **Umgesetzt (0.73.0, Spielstätten je Folie):** Fokus, Auswahl und Monatsspielplan wählen ihre **Spielstätten** (Auswahl und Monat auch **Sparten**) an der Folie; keine gewählt = alle. Neben jeder Spielstätte stehen ihre Termine der nächsten 30 Tage. Folien, deren Spielstätten beim Umstieg aus den früheren Anzeigegruppen übernommen wurden, zeigen „Bitte prüfen“ (an der Folie und in den Hinweisen), bis sie gespeichert werden. Nur Player ab 0.73.0 filtern selbst; ältere bekommen die Folien ohne Filter.
- **Umgesetzt (0.76.0, „Hinweis“ vom Personal, abgestimmt):** Kurze Hinweise des Personals vor Ort (z. B. „Garderobe oben geschlossen“) zwischen den übrigen Folien, ohne Freigabe. *Ort:* Die Redaktion gibt eine Playlist unter „Einstellungen“ **für Hinweise frei** (Funktion „Hinweise“ des Bereichs); neue Hinweise kommen ans Ende dieser Playlist und laufen, wo sie läuft. *Inhalt:* Titel (höchstens 80 Zeichen), Text (freiwillig, höchstens 300), Symbol (freiwillig, aus dem Symbolsatz der Wegweiser) und **„gilt bis“** (Pflicht, heute bis ein Jahr). *Anzeige:* 10 s, Symbol links mit Akzentlinie (Hochformat oben), Titel stuft ab statt zu kürzen; der Player zeigt den Hinweis bis einschließlich „gilt bis“ (Datum des Bildschirms) und überspringt ihn danach – auch ohne Netz; nur Player ab 0.76.0. *Pflege:* **Inhalte › Hinweise** (Redaktion und Rolle „Hinweise schreiben“, 4.2): je freigegebener Playlist die Hinweise mit „gilt bis“ bzw. „abgelaufen“, „Hinweis anlegen“, Bearbeiten und Löschen (mit Bestätigung). Auf der Seite der Playlist erscheint ein Hinweis als Folie „Hinweis: …“ mit Link. Abgelaufene Hinweise bleiben in der Liste, bis jemand sie löscht. Ab 0.86.0 mit „Ausrichtung“ (Links · Mitte · Rechts) und „Senkrecht“ (Oben · Mitte · Unten) wie die Text-Zone; im Querformat bewegt sich Symbol und Text als Gruppe.
- **Umgesetzt (0.77.0, Einstellungen geordnet, nach Mockup abgestimmt):** Die Seite „Inhalte › Vorlagen“ und die Vorlagen-Folie einer Playlist ordnen die Einstellungen in Abschnitte (Ansicht/Produktion · Spielstätten und Sparten · Format, Umfang und Darstellung · Filter und „Anzeigen“). **Spielstätten** stehen auf der Seite nur als Zusammenfassung („3 von 23 gewählt“, gewählte als Pillen mit „Entfernen“); „Spielstätten wählen“ öffnet einen Dialog mit Suche, nach Haus gruppiert (Name vor dem ersten Komma, ab zwei Räumen; sonst „Einzelne Spielorte“; ohne Häuser flach), mit Haken für das ganze Haus und den Terminen der nächsten 30 Tage je Ort. Gruppen mit gewählten Orten sind aufgeklappt, die Suche klappt Treffer auf; „Übernehmen“ setzt die Auswahl, „Abbrechen“/Esc verwirft sie. Ein ganzes Haus erscheint als eine Pille („Haus A – alle 9“). **Sparten** sind Pillen zum An- und Abschalten; bei Automatisch und Monatsspielplan sagt ein Satz, dass Spielstätte **und** Sparte passen müssen.

### 7.5 Kampagnen (Bereich Öffentlich; ab 0.61.0 jeder Bereich mit der Funktion)
Assistent in fünf Schritten:
1. **Produktion** aus der Spielplan-API wählen (Hinweis, wenn es schon eine Kampagne gibt oder nur noch heute gespielt wird). **Start** und **Ende**; Vorschlag „bis zur letzten Vorstellung“ – verlängert sich, wenn Termine dazukommen.
2. **Material:** Querformat (Pflicht) hochladen; Prüfung von Auflösung, Codec, Länge, Ton wird entfernt, Umrechnung ins Abspielformat. Hochformat: eigene Datei, Ausschnitt aus dem Querformat, Vorlage „Produktion im Fokus“ oder nicht zeigen (mit Liste der betroffenen Bildschirme). **Rechte bis** (Pflicht); Bildnachweis aus der API.
3. **Einblendung** über dem Video: aus den Termindaten (z. B. „Premiere 23.01. · Tickets an der Kasse“), eigener Text (höchstens 60 Zeichen) oder keine; automatischer Wechsel laut Kartenstatus („Restkarten“, „Ausverkauft“, „Heute zum letzten Mal“) an/aus.
4. **Wo und wie oft:** Bildschirmgruppen, Häufigkeit (jede 2., 3. oder 5. Folie), Tageszeiten (ganztags, ab 16 Uhr, 2 Stunden vor Vorstellungsbeginn).
5. **Prüfen:** Zusammenfassung und Hinweise (Fehlendes rot, Hochformat/Rechte gelb/blau); Verteilung im Nacht-Fenster oder sofort; **Veröffentlichen**.
- Die Kampagne endet automatisch bei der letzten Vorstellung oder am Rechte-Ende, je nachdem, was früher ist.
- Eine Kampagne ist keine eigene Playlist: Sie belegt Plätze in den Standard-Playlists der gewählten Gruppen. Sonderprogramm und Notfall gehen vor.
- Die Liste zeigt je Kampagne Zeitraum, Fassungen, Rechte, Warnungen und den Verteilungsstand („bereit auf 17 von 18“).
- **Umgesetzt (0.37.0, Verwaltung):** Menü „Inhalte › Kampagnen“ (nur Bereich Öffentlich) mit Liste (Produktion, Zeitraum, Fassungen, Rechte, Stand) und dem Assistenten in fünf Schritten. Einblendung als **Leiste unter dem Bild**, nie darüber (abgestimmt); Hochformat auf vier Wegen, „Ausschnitt“ aus einem Video rechnet der Worker; Hinweise rot/gelb/blau mit Link zum Schritt; Veröffentlichen sofort oder ab der nächsten Nacht 1 Uhr; Beenden von Hand mit Bestätigung, Entwürfe löschen. Der Worker beendet stündlich nach dem letzten Tag (früheste aus eigenem Ende, letzter Vorstellung, Rechte-Ende) und protokolliert das.
- **Umgesetzt (0.38.0, Bildschirme):** Der Server setzt Kampagnen-Folien in die Playlists der **Standard-Einträge** der gewählten Gruppen (jede 2., 3. oder 5. Folie, mindestens einmal je Runde, gleichmäßig verteilt); Sonder-Einträge bleiben frei. Der Player zeigt eine Kampagne nur, solange sie läuft (ab Veröffentlichen bzw. der Nacht danach, vom Start bis zum letzten Tag, zur Tageszeit) und überspringt die Folie sonst – auch offline. Bild 10 s, Video in seiner Länge; die Leiste unter dem Bild rechnet der Player aus den Terminen. Hochformat: eigene Datei, Ausschnitt, Fokus-Folie der Produktion (12 s) oder keine Folie. „Produktionen im Fokus (automatisch)“ überspringt Produktionen mit Kampagne in der Gruppe. Die Liste zeigt „bereit auf X von Y Bildschirmen“ (Player spielt das aktuelle Manifest mit der Kampagne). Nur Player ab 0.38.0; ältere bekommen weder Kampagnen noch die Ausnahme in der Auswahl.

### 7.6 Intranet-News (Bereich Intern)
- News mit dem Häkchen „auf Bildschirmen zeigen“ werden übernommen, mit Bild und Mandant („für alle“ oder ein Mandant).
- Nur freigegebene Inhalte, nie personenbezogene Daten.

### 7.7 Pläne und Dateien (Bereich C)
- **Excel-Import:** Datei hochladen; beim ersten Mal Spalten zuordnen (nicht benötigte Spalten, z. B. Freitext mit Begründungen, werden verworfen); Vorschau mit Gültigkeitsdatum und nicht lesbaren Zeilen; „Übernehmen“. Kürzel von Personen sind personenbezogen und nur auf Bildschirmen in Räumen für Beschäftigte erlaubt.
- **PDF:** wird je Seite in ein Bild umgewandelt, mit Gültigkeitszeitraum.
- Später möglich: überwachter Cloud-Ordner statt Upload.


### 7.8 Wegweiser (ab 0.57.0)
- **Umgesetzt (0.57.0, nach Mockup abgestimmt):** Eigene Sammlung **Inhalte › Wegweiser** je Bereich (Kürzel `W-xx`), für einzelne Bildschirme eines bestehenden Bereichs – kein eigener Rechte-Bereich. Ein Wegweiser hat einen Namen, eine optionale Kopfzeile links/rechts (z. B. „Ebene“ / „Level“) und 1–12 **Ebenen** von oben nach unten (Titel bis 60 Zeichen, optional auf Englisch). Je Ebene Symbole **links**, **Mitte** oder **rechts**: Garderobe, Gastronomie, Bar, Information, WC, Aufzug (eigene Piktogramme). Links und rechts zeigt ein Pfeil die Richtung (bis 0.57.0).
- **Anzeige:** Die Verwaltung wählt auf der Seite des Bildschirms unter „Anzeige“ *Zeitpläne der Gruppe* oder einen Wegweiser desselben Bereichs. Ein Wegweiser läuft **dauerhaft, ohne Folienwechsel**, statt der Playlists. **Notfall und Abschaltzeit gehen weiter vor** (Abschnitt 9.2).
- **Schalten** (Recht Inhalte im Bereich): je Symbol *An* oder *Aus* sofort, bis jemand zurückschaltet (schlägt den Zeitplan), oder *Zeitplan* (folgt wieder den Zeitplänen). **Gilt für** alle Bildschirme des Wegweisers oder einen Bildschirm: Abweichungen je Bildschirm (*An*, *Aus*, *Wie alle*) schlagen alles andere; **„Angleichen“** entfernt alle Abweichungen eines Bildschirms. Ein abgeschaltetes Symbol steht **blass und durchgestrichen** da (nicht nur Farbe).
- **Zeitpläne** je Symbol (mehrere möglich, eins genügt): *zu festen Zeiten* (Tage, von–bis, „00:00“ = bis Mitternacht) oder *um Vorstellungen herum* (Spielstätte oder alle, Minuten vor Beginn und nach Ende; ohne Ende 3 Stunden). Ohne Zeitplan und ohne Schaltung ist ein Symbol an. Der Server rechnet Vorstellungen der nächsten 30 Tage in Zeitfenster um; der Player entscheidet damit **offline** in der Zeitzone des Bildschirms, auf die Minute.
- Schaltseite mit Live-Vorschau (hochkant, die echte Player-Oberfläche; bei einem gewählten Bildschirm mit dessen Abweichungen), Tabelle Ebene × Links/Mitte/Rechts mit „jetzt an/aus“, Zeitplänen und Liste der Bildschirme mit Abweichungen. Ein Wegweiser, den ein Bildschirm zeigt, lässt sich nicht löschen. Alles im Protokoll.
- Nur Player ab 0.57.0; ältere spielen weiter ihre Zeitpläne, Flotte und Diagnose nennen den Hinweis. Der Player meldet den Zustand „zeigt den Wegweiser“.
- **Geändert (0.58.0, Aufbau wie die Schilder im Haus):** Kopfzeile mit Text links, dem Logo aus der Darstellung in der Mitte und Text rechts. Je Ebene ein gerahmter Kasten: oben „L“ und „R“ in den Ecken und in der Mitte der Titel „Deutsch · Englisch“, darunter die Symbole unter L, in der Mitte und unter R; keine Pfeile. Piktogramme als schwarze Linien ohne Fläche (Bügel, Besteck, Weinglas, „i“ im Kreis, WC, Aufzug).
- **Geändert (0.60.0, Schalten kompakt, nach Mockup Variante A):** Tabelle Ebene × Links/Mitte/Rechts mit einem Kippschalter je Symbol (Piktogramm, Name, Schalter; ein Klick schaltet um), abgeschaltet blass und durchgestrichen; „· Zeitplan“ markiert Symbole, die ihrem Zeitplan folgen. Von Hand geschaltete Symbole mit Zeitplan bekommen „Zeitplan folgen“, Abweichungen eines Bildschirms „Wie alle“. „Gilt für“ als Auswahl mit „Anzeigen“; Vorschau rechts.
- **Umgesetzt (0.58.0, Abschaltzeit am Wegweiser):** Auf der Schaltseite „Wie die Gruppe“ (Vorgabe; zeigt die Abschaltzeit der Gruppen der Bildschirme), „Eigene Zeit“ (aus ab, an um, am Wochenende ganz aus, bei Vorstellungen an) oder „Keine Abschaltzeit (immer an)“ mit Hinweis auf Strom, Lebensdauer und Einbrennen. Gilt für alle Bildschirme des Wegweisers, Recht Inhalte im Bereich; Notfall schaltet weiter ein. Nur Player ab 0.57.0 (ältere bekommen den Wegweiser nicht und behalten die Zeit der Gruppe).

## 8. Datenquellen

### 8.1 Spielplan-API
- Abruf alle **5 Minuten** durch den Worker (ohne Anmeldung; zusätzlich „Jetzt abrufen“ auf der Seite Datenquelle). Player fragen die API nie selbst.
- **Adresse:** trägt die IT auf der Seite „Verwaltung › Datenquelle“ ein (Speichern stößt sofort einen Abruf an, leer = Abruf aus); ohne Eintrag gilt `SPIELPLAN_URL` aus der Konfiguration des Workers. Nur `http(s)`, keine Zugangsdaten; Ziele auf dem Server selbst, Link-Local und Cloud-Metadaten sind gesperrt – auch nach der Namensauflösung und bei Weiterleitungen. Jede Änderung steht im Protokoll.
- Geliefert werden: Produktionen (Titel, Untertitel, Kategorie, Beschreibung, Bild mit Nachweis und Alternativtext, Leitungsteam, Besetzung, Pause) mit ihren Terminen (Aufführungsnummer, Beginn, Ende, Terminart, Sparte, Kartenstatus, Spielstätte, kurzfristiger Hinweis, musikalische Leitung, Anzeigegruppen). Zeiten sind Ortszeit Europe/Berlin und werden als UTC abgelegt; HTML in Texten wird zu Klartext.
- Die API hat **keine Produktions-ID**: Eine Produktion wird über Titel, Untertitel und Kategorie erkannt. Ändert sich einer davon, gilt sie als neue Produktion (die alte wird inaktiv).
- **Anzeigegruppen** (bis 0.72): Jeder Termin nennt Anzeigegruppen; je Bildschirmgruppe legte die IT fest, welche sie zeigt. **Ab 0.73.0 steuern sie nichts mehr** (Entscheidung 12/2026, sie stammen aus einem Altsystem). Welche Termine erscheinen, steht an der Folie (Spielstätten, Sparten); welche Vorstellungen einschalten, am Eintrag „Bei Vorstellung“ und an der Abschaltzeit (Spielstätten). Das Feld wird weiter gespeichert, aber nicht ausgewertet.
- **Terminarten:** In der Verwaltung wird nur festgelegt, wie eine Terminart erscheint (normal, hervorgehoben, Hinweis). Neue Terminart ohne Regel: läuft als „Vorstellung“, Hinweis in der Datenquelle.
- **Umgesetzt (0.73.0, Terminarten ausblenden):** Verwaltung › Datenquelle listet die Terminarten des letzten Abrufs mit ihrer Anzahl. Ohne Haken bei „Anzeigen“ übernimmt der Abruf ihre Termine nicht – sie erscheinen auf keiner Folie und schalten keine Bildschirme ein; Speichern stößt einen Abruf an, Änderungen stehen im Protokoll. Nur die IT. Die Plausibilitätsprüfung zählt ausgeblendete Termine mit. Die Darstellung je Terminart (normal, hervorgehoben, Hinweis) ist noch nicht umgesetzt.
- **Bilder:** einmal geladen, zwischengespeichert, in Quer, Hoch und Seitenleiste umgerechnet; Fokuspunkt übernehmen. Zu kleines Bild: Warnung mit Möglichkeit für ein Ersatzbild. Stand 2b: geladen und in die Bildbereiche der Vorlage „Fokus“ geschnitten; die API liefert keinen Fokuspunkt (Ausschnitt nach dem auffälligsten Bildteil); Warnung und Ersatzbild folgen.
- **Plausibilitätsprüfung:** Liefert die API keine oder mehr als 50 % weniger Termine als beim letzten Abruf, bleibt der letzte gute Stand aktiv; Meldung an die IT und Eintrag im Abruf-Protokoll.
- **Neue Produktion:** erscheint sofort in den Spielplan-Listen und in der „Automatischen Auswahl“. Der Hinweis „Neu in der API“ auf der Übersicht entfällt ab 0.56.0 (Entscheidung 12/2026): Fokus-Folien von Hand für jede Produktion sind nicht der Weg, dafür gibt es die Auswahl.
- **Einzelne Fokus-Folien ohne Termine** (ab 0.56.0): Hat die Produktion keine kommenden Termine mehr (und soll die Folie dann nicht trotzdem erscheinen) oder steht sie nicht mehr in der API, merkt sich ein nächtlicher Auftrag (`fokus.aufraeumen`, 4:20 Uhr) das Datum; die Playlist zeigt „Wird am … automatisch entfernt, wenn bis dahin keine Termine kommen“. Nach 14 Tagen entfernt der Auftrag die Folie, schließt die Lücke in der Playlist und schreibt das ins Protokoll. Kommen vorher wieder Termine, entfällt die Markierung.
- **Abruf-Protokoll** auf der Seite Datenquelle (Zeit, OK/Fehler, Anzahl Termine, Änderungen). Bei Ausfall laufen die zuletzt bekannten Daten weiter.

### 8.2 Feldzuordnung
- Die Zuordnung der API-Felder zum eigenen Datenmodell ist **fest im Programm** hinterlegt (`apps/server/src/lib/server/spielplan/adapter.ts`, Entscheidung 12/2026). Die Seite „Verwaltung › Datenquelle“ (nur IT) zeigt Stand, Abruf-Protokoll, die Abdeckung je Feld und eine Vorschau je Produktion:

| Feld | Pflicht | Genutzt in | Umwandlung (Beispiel) |
|---|---|---|---|
| Titel | ja | Fokus, Premiere, Heute, Woche | – |
| Untertitel | | Fokus, Premiere | – |
| Leitungsteam | | Fokus | nur Leitungsrollen, höchstens 4 |
| Besetzung | | Fokus | Namen mit Komma verbinden |
| Bild | ja | Fokus, Premiere | größtes Bild, Fokuspunkt übernehmen |
| Bildnachweis | ja (bei Bild) | überall mit Bild | „Foto: “ voranstellen |
| Spielstätte | | Fokus, Heute, Woche | – |
| Termine | ja | alle Spielplan-Vorlagen | Datum, Uhrzeit; Vergangenes ausblenden |
| Terminart | | Hinweis am Termin | über die Anzeige-Regeln |
| Kartenstatus | | Heute, Einblendung | „Ausverkauft“, „Restkarten“ |
| Preis (je Termin, `price.min_price`/`max_price`) | | Monatsspielplan | „€ 7 – 122“, gleich: „€ 12“, 0 oder leer: kein Preis |
| Einführung (je Termin, `introductions`) | | Monatsspielplan | erste Einführung bis 6 Stunden vor Beginn: „Einführung 18:45“, „Familien…“: „Familieneinführung“ |

- Abdeckung je Feld („83 von 86“) über die Produktionen mit kommenden Terminen; fehlt ein Pflichtfeld, steht dort ein Hinweis. Eine einzelne unlesbare Produktion oder ein unlesbarer Termin wird übersprungen und im Abruf-Protokoll gezählt.
- Ändert sich die API, wird nur der Adapter angepasst; alle Vorlagen laufen weiter.

### 8.3 Intranet
Abgleich der freigegebenen News (und Speisepläne je Standort, sofern genutzt) mit dem Intranet; Anzeige von Status, Anzahl aktiver News und Mandanten auf der Seite Datenquelle.

## 9. Zeitpläne

### 9.1 Seite
Je Gruppe:
- **Woche:** je Tag eine Leiste von 0 bis 24 Uhr; Standard mit fester Uhrzeit, Standard aus dem Spielplan, Abschaltzeit, Überschneidungen markiert. Dieselben Angaben als Liste („Einträge“) für Screenreader.
- **Einträge:** Liste mit „Bearbeiten“ und „Beenden“ (mit Rückfrage). **„+ Eintrag“:**
  - **Standard:** Playlist, Tage (einzeln oder täglich/Mo–Fr/Sa–So), Uhrzeit fest oder **aus dem Spielplan** („ab Einlass bis Vorstellungsende“, nur an Vorstellungstagen; die API liefert keinen Einlass – er ergibt sich aus einem festen Vorlauf vor Beginn, einstellbar je Bereich, Entscheidung 12/2026), Gültigkeit (unbefristet, bis Spielzeitende, bis Datum).
  - **Sonder-Zeitplan:** Playlist, Termin, Uhrzeit. Schaltet das Display auch in der Abschaltzeit ein.
  - Bei **Überschneidung** zweier fester Standard-Einträge wird nicht gespeichert; die Meldung nennt den anderen Eintrag. Teilweise in der Abschaltzeit: Warnung.
- **Abschaltzeit:** aus ab, wieder an um, Wochenende aus, „bei Vorstellungen bis 30 Minuten nach Ende an“ (je Bereich abschaltbar).
- **Ausnahmen:** gesetzliche Feiertage (Kalender), Heiligabend, Spielpause (Spielzeitkalender), eigener Ferienkalender je Bereich (z. B. Bereich C); je Ausnahme „Wochenplan gilt“, „Nur Rückfall“ oder „Displays aus“.
- **Prüfung:** Überschneidungen und Lücken (Sendezeit ohne Playlist → nur Rückfall).
- **Ebenen** und **Zeitreise-Vorschau** (was läuft zu einem gewählten Zeitpunkt).
- Die Spielzeit (Geschäftsjahr) ist einstellbar, Vorgabe 01.08. bis 31.07.
- **Umgesetzt (0.21.0, Eintragsarten):** Beim Anlegen wählt man „Feste Uhrzeit“, „Aus dem Spielplan“ oder „Sonder“. *Aus dem Spielplan:* läuft an jedem Tag mit einer Vorstellung (ab 0.73.0: in den am Eintrag gewählten Spielstätten, mindestens eine; vorher der Anzeigegruppen der Gruppe) ab Einlass bis Vorstellungsende; Einlass je Bereich unter Verwaltung › Datenquelle (Vorgabe 60 Minuten, 0–240); ohne Ende in der API gilt eine Vorstellung 3 Stunden. Einer je Tag und Gruppe. *Sonder:* ein Datum (heute oder später) mit von–bis am selben Tag (00:00 als Ende = Mitternacht); Überschneidung zweier Sonder-Einträge am Datum wird nicht gespeichert; vergangene erscheinen nicht mehr. *Abschaltzeit:* „Bei Vorstellungen an“ **je Gruppe** (statt je Bereich) – ab Einlass bis 30 Minuten nach Ende. Tage und Gültigkeit sind in der Oberfläche noch nicht wählbar (täglich, unbefristet); Datenmodell, Manifest und Player können sie. Nur für Player ab 0.21.0; ältere bekommen nur die festen Einträge.
- **Umgesetzt (0.22.0, Ausnahmen):** Abschnitt „Ausnahmen“ oben auf der Seite Zeitpläne (Redaktion des Bereichs). Je Ausnahme Name, „Gilt für“ (alle Gruppen des Bereichs oder eine Gruppe), erster und letzter Tag (ganze Tage, höchstens ein Jahr, nicht in der Vergangenheit) und Wirkung „Displays aus“, „Nur Rückfall“ oder „Wochenplan gilt“. **Keine automatischen Feiertage und keine jährliche Wiederholung** (abgestimmt): Schließtage werden jedes Jahr von Hand eingetragen. Eine Ausnahme für eine Gruppe geht der für alle Gruppen vor; „Wochenplan gilt“ lässt so eine Gruppe trotz Schließung des Bereichs normal laufen. Für dasselbe Ziel dürfen sich Ausnahmen nicht überschneiden. Löschen mit Rückfrage, beides im Protokoll. Im Manifest stehen die Ausnahmen von gestern bis in 60 Tagen; der Worker baut die Manifeste dafür jede Nacht neu. Nur für Player ab 0.22.0.
- **Umgesetzt (0.23.0, Woche, Prüfung, Zeitreise):** Je Gruppe eine eigene Seite (Link auf der Seite Zeitpläne). *Woche:* aktuelle Woche, blättern bis 8 Wochen voraus; je Tag eine Leiste mit dem, was tatsächlich läuft (Farbe und Text nach Ebene, Legende), darunter aufklappbar „Ebenen“ mit einer Spur je Ebene (Sonder, Ausnahme, Abschaltzeit, Aus dem Spielplan, Feste Uhrzeit). Für Screenreader dieselben Angaben als Liste. *Prüfung* über heute bis zum Ende der 8 Wochen: Lücken (nur Rückfall außerhalb der Abschaltzeit, gleiche Zeiten zusammengefasst), Playlists ohne Folien, für das andere Format oder mit Folien ohne passende Fassung (mit den betroffenen Bildschirmen), Einträge aus dem Spielplan ohne Spielstätte oder ohne Vorstellung, Einträge, die nie greifen (mit der verdeckenden Ebene). *Zeitreise:* Datum und Uhrzeit → was läuft, welche Ebene entscheidet und was jede Ebene sagt. Gerechnet mit derselben Funktion wie auf dem Player (`tagesVerlauf` in `packages/schedule`, exakt an den Wechselpunkten). Die Zeitreise zeigt außerdem die echte Player-Oberfläche (0.24.0) im kleinen Rahmen, quer oder hoch (Vorgabe: Format des ersten Bildschirms der Gruppe): Sie läuft ab dem gewählten Zeitpunkt mit den Inhalten der Gruppe weiter, ohne Notfall.
- **Umgesetzt (0.64.0, neue Gliederung und Bearbeiten):** *Zeitpläne* zeigen einen Tag (Heute, Morgen oder ein Datum bis 8 Wochen voraus) als Zeitleiste über alle Gruppen: je Gruppe eine Zeile mit dem, was tatsächlich läuft (Farbe und Text nach Ebene), einer Linie für „jetzt“ und daneben „Läuft/Aus/Nur Rückfall“ mit dem, was danach kommt; an anderen Tagen die Zahl der Lücken. Auf dem Handy nur der Text. Die Zeile öffnet die Gruppe. Ausnahmen haben eine eigene Seite (*Zeitpläne › Ausnahmen*, Anlegen per Knopf); auf den Zeitplänen stehen die nächsten drei. „Im Zeitplan zuweisen“ (Playlist) führt zur Liste der Gruppen ihres Bereichs und von dort mit gewählter Playlist in „Eintrag hinzufügen“. *Gruppe:* Woche als Hauptfläche, daneben „Einträge“ (Liste mit Bearbeiten und Beenden als Icons) und „Abschaltzeit“ als Zusammenfassung mit „Ändern“. Die Prüfung steht oben nur, wenn sie etwas findet; die Zeitreise öffnet ein Knopf; die aufklappbaren „Ebenen“ je Tag entfallen (die Zeitreise zeigt die Ebenen). *Eintrag hinzufügen* und *bearbeiten* öffnen dieselbe Fläche über der Woche: Art als Umschalter (Feste Uhrzeit, Bei Vorstellung, Sonder), darunter nur die Felder dieser Art. Beim Tippen zeigt die Woche nach kurzer Pause gestrichelt, was der Eintrag tatsächlich bewirkt (berechnet wie auf dem Player, auch wenn er verdeckt wird). Bearbeiten ändert Art, Playlist, Tage und Zeiten mit denselben Prüfungen wie beim Anlegen (der Eintrag selbst zählt nicht als Überschneidung); die Gruppe bleibt. Protokoll `eintrag_geaendert` mit vorher und nachher.

- **Umgesetzt (0.73.0, Gruppen als Ort und Zeitplan):** Eine Gruppe ist nur noch Ort plus Zeitplan; die Zuordnung von Anzeigegruppen entfällt. *Bildschirme › Gruppen* zeigt je Gruppe eine Karte (Bereich, Zahl der Bildschirme, Beschreibung, heutige Zeitleiste mit „Jetzt“, Abschaltzeit, „Zeitplan öffnen“, „Gruppe öffnen“), Filter nach Bereich mit Anzahl, „Gruppe anlegen“ als Knopf. *Seite der Gruppe:* heute im Zeitplan, Bildschirme mit Status, Abschaltzeit, was zusätzlich wirkt (Ausnahmen, Kampagnen, Mitnutzung – nur lesend), Umbenennen mit Beschreibung (höchstens 200 Zeichen), Löschen nur ohne Bildschirme (mit Bestätigung). Nur die IT. *„Bei Vorstellung“* und *„Bei Vorstellungen an“* (Gruppe und eigene Abschaltzeit eines Wegweisers) nennen ihre Spielstätten, mindestens eine. Beim Umstieg übernimmt die Migration die Spielstätten, die eine Gruppe über ihre Anzeigegruppen gezeigt hat. Player ab 0.73.0 bekommen je Vorstellung die Spielstätte und zählen je Eintrag nur die eigenen; ältere bekommen die Vorstellungen aller gewählten Spielstätten zusammen.

### 9.2 Auflösung (Player und Vorschau rechnen gleich)
Für Bildschirm, Datum und Uhrzeit:
1. Notfall aktiv für diesen Bildschirm → **Notfall-Einblendung**.
2. Sonder-Eintrag am Datum, Uhrzeit im Fenster → **Sonder-Playlist** (auch in der Abschaltzeit).
3. Ausnahme am Datum mit „Displays aus“ → **aus**; mit „Nur Rückfall“ → **Rückfall**.
4. In der Abschaltzeit (inkl. Wochenende, Verlängerung bei Vorstellungen) → **aus**.
4a. Zeigt der Bildschirm einen **Wegweiser** (ab 0.57.0, Abschnitt 7.8) → der Wegweiser, dauerhaft statt der Schritte 5–7. Die Abschaltzeit in Schritt 4 ist dann die des Wegweisers, wenn er eine eigene oder keine hat (ab 0.58.0).
5. Standard „aus dem Spielplan“ an einem Vorstellungstag im Fenster → diese Playlist (ab 0.61.0 in Schritt 5 und 6 mit den Folien mitnutzender Bereiche in deren Zeitfenster).
6. Standard mit fester Uhrzeit → diese Playlist.
7. Sonst → **Rückfall** (Logo, Uhr, Datum).
Die Auflösung ist eine gemeinsame, getestete Funktion in `packages/schedule`, die Server (Vorschau, Zeitreise) und Player nutzen.

## 10. Notfall
- Knopf „Notfall“ in der Kopfzeile für berechtigte Rollen. Wahl von Bereich, Ziel (alle Bildschirme des Bereichs, Standort, Gruppe) und Text (vordefinierte Texte, z. B. „Bitte verlassen Sie das Gebäude …“).
- Bestätigung, dann sofort über das Gateway; Darstellung vollflächig (Design-Bausteine: `screen-emergency`), kein Wechsel, kein Logo.
- Bleibt, bis jemand „Notfall beenden“ wählt. Auslösen und Beenden mit Text, Ziel und Dauer im Protokoll.
- Umsetzung (12/2026): Vorlagen-Texte pflegt die IT (Verwaltung › Notfall-Texte); wer die Rolle „Notfall auslösen“ hat, kann zusätzlich frei schreiben (höchstens 300 Zeichen, Vorschau im Bildschirm-Format vor der Bestätigung). Vor dem Auslösen nennt die Prüfung die betroffenen Bildschirme und wie viele gerade nicht verbunden sind oder eine Player-Version vor 0.20.0 haben (die zeigen den Notfall nicht). Aktive Notfälle stehen als Band auf jeder Seite der Verwaltung für alle, die den Bereich sehen. Auf dem Player schaltet ein Notfall das Display ein, auch in der Abschaltzeit und nach „Display aus“. Weg zum Player: Manifest (Worker, gebündelt) – in der Regel wenige Sekunden.
- Die Einblendung **ergänzt** die Alarmierung und ersetzt sie nie. Abstimmung mit Brandschutz und Sicherheitsbeauftragten vor dem Pilot.

## 11. Übersicht (Startseite)
- Kennzahlen (Bildschirme online, aktive Kampagnen, Folien im Umlauf), „Braucht Aufmerksamkeit“ (offline, Warnung, fehlende Fassungen), was gerade läuft je Gruppe, Kampagnen-Verteilung.
- Redaktion sieht nur ihren Bereich und keine technischen Kennzahlen.
- **Umgesetzt (0.52.0, abgestimmt nach Mockup):** *Kennzahlen* oben: Bildschirme online („x von y“, nur IT, mit Link zur Flotte), Kampagnen aktiv, Folien im Umlauf (Folien in Playlists, die im Zeitplan stehen). „Neu in der API“ entfällt ab 0.56.0. *Braucht Aufmerksamkeit* in einer Liste, Dringendstes zuerst, jeder Eintrag mit Wort als Status und Knopf zum Handeln: Zertifikate, Spielplan-API und Geräte (nur IT), Player offline oder mit Warnung (nur IT, „Diagnose öffnen“), **Neu in der API** (Produktionen der letzten 7 Tage ohne Fokus-Folie und ohne Kampagne, mit „Fokus-Folie anlegen“ – Playlist wählen, Produktion vorgewählt – und „Kampagne anlegen“), Warnungen der Zeitplan-Prüfung für heute (Lücken, leere oder unpassende Playlists, fehlende Fassungen; „Zeitplan öffnen“); steht nichts an: „Alles in Ordnung“. *Heute je Gruppe* als Zeitleiste von 6 bis 24 Uhr je Gruppe (dieselbe Berechnung wie Woche und Player, Farben wie in der Woche, Linie „jetzt“), darunter in Worten, was jetzt läuft und was danach kommt; Gruppenname führt zur Woche; höchstens 8 Gruppen, dann „Alle Gruppen“. Die IT sieht am Zeilenende je Player ein Kästchen (44 px, Zeichen und Nummer: ✓ online, ! Warnung, × offline, – Display aus oder nie verbunden; Link zur Diagnose). *Kampagnen*: laufende mit Gruppen und Ende, geplante mit Start. *System* (nur IT): Spielplan-API, letzte Datensicherung, Zertifikate. Die Redaktion sieht nur die Gruppen und Kampagnen ihres Bereichs, keine Geräte und kein System.
- **Umgesetzt (0.66.0):** Kennzahl *Lücken heute* für alle: Zahl der Gruppen mit Einträgen, die heute ab jetzt noch eine Lücke haben (nur Rückfall außerhalb der Abschaltzeit); der Link nennt die nächste („Foyer: ab 14:00“, „+2 weitere“) und öffnet deren Zeitplan; ohne Lücke „Alles geplant“ mit Link zu den Zeitplänen.

## 12. Protokoll und Datensicherung

### 12.1 Protokoll (Audit-Log)
- **Nur anhängen**; in der App kein Ändern oder Löschen. Einzige Ausnahme: die Aufbewahrungsfrist.
- Felder: Zeitpunkt, Person (ID und Anzeigename), Bereich, Aktion, Objekt, Ergebnis (OK, Fehler, Abgelehnt), Details (vorher/nachher), gekürzte IP.
- Protokolliert: Anmeldung und Abmeldung inkl. Fehlversuche; Veröffentlichen/Ändern von Playlists, Kampagnen, Zeitplänen, Feldzuordnung; **Notfall ausgelöst/beendet**; Befehle an Player; Koppeln, Erneuern, Neu koppeln, Gerät tauschen, Sperren, Ausmustern; Benutzer, Rollen, Einladungen; Uploads; Exporte; Screenshot-Anforderungen; Änderungen an Aufbewahrung und Datensicherung.
- **Aufbewahrung** 90 Tage, einstellbar 30 bis 3650 Tage. Ein stündlicher Auftrag löscht ältere Einträge und protokolliert die Bereinigung; die Datenbank lässt das Löschen nur diesem Auftrag und nie für Einträge unter 30 Tagen zu.
- **Sicht:** IT alles, Bereichsverwaltung nur der eigene Bereich (RLS), Redaktion kein Zugriff.
- Seite „Verwaltung › Protokoll“: Filter nach Zeitraum, Bereich, Art, Suche; Details je Eintrag; **Excel-Export** (der Export steht selbst im Protokoll).
- **Technische Logs** getrennt und ohne Personendaten: Player-Logs (journald, in der Diagnose), Server-Logs (Monitoring), je 14 Tage.
- Das Protokoll ist personenbezogen; Zweck, Leserechte und Aufbewahrung regelt die Vereinbarung mit dem Betriebsrat.
- **Umgesetzt (0.31.0):** Seite „Verwaltung › Protokoll“ nur für die Rolle Verwaltung (IT); eine Rolle „Bereichsverwaltung“ gibt es in 4.2 nicht, die Trennung nach Bereich bleibt in der Datenbank (RLS) trotzdem wirksam. Filter: Von/Bis (ganze Tage, Ortszeit), Bereich (auch „ohne Bereich“ für Anmeldung und Verwaltung), Art, Ergebnis, Suche in Person, Aktion, Objekt und Details. 50 Einträge je Seite, neueste zuerst; Details und gekürzte IP aufklappbar. Excel-Export mit demselben Filter, höchstens 50.000 Zeilen, Eintrag „Protokoll exportiert“ mit Anzahl und Filter. Aufbewahrung auf derselben Seite (30–3650 Tage, im Protokoll).

### 12.2 Datensicherung
- **Im Worker eingebaut:** täglich zur eingestellten Uhrzeit (Vorgabe 03:15, Europe/Berlin), höchstens ein geplanter Versuch je Tag, zusätzlich „Jetzt sichern“ und per Kommando.
- Je Lauf: `pg_dump` (Custom-Format) und Archiv der **neu hinzugekommenen Dateien** (inkrementell über SHA-256), beide mit GnuPG symmetrisch verschlüsselt (AES-256); Passphrase im Docker-Secret `backup_key`, getrennt vom App-Schlüssel; `info.json` mit Version, Revision und SHA-256.
- Ziel: Volume `backups` **und Kopie außer Haus** (Object Storage des Hosters, anderes Rechenzentrum). Ohne Kopie außer Haus rote Warnung.
- Aufbewahrung als Anzahl Läufe (Vorgabe 14).
- **Zurückspielen** nur per Kommando bei angehaltener App (`signage-backup wiederherstellen <Lauf>`), Datenbank in einer Transaktion; Anleitung in `deploy/README.md` und auf der Seite.
- **Restore-Test** einmal im Quartal auf der Staging-Instanz; die Seite zeigt das Datum und meldet, wenn er fällig ist.
- **Schlüssel der Wurzel-CA** nicht im normalen Backup: verschlüsselt und offline im Passwort-Tresor; „Ablage geprüft“ mit Datum. Den Schlüssel der Zwischen-CA sichert die IT wie die anderen Docker-Secrets getrennt im Passwort-Tresor.
- Player brauchen kein Backup (Image neu aufspielen, koppeln).
- Seite „Verwaltung › Datensicherung“ (nur IT): Kennzahlen, Läufe, Einstellungen, Zurückspielen, CA-Schlüssel. Fehlgeschlagener Lauf: Alarm ans Monitoring und Protokolleintrag.
- **Umgesetzt (0.30.0):** wie oben. Entscheidungen 12/2026: Dateien inkrementell mit Vollsicherung, sobald die behaltenen Läufe keine mehr enthalten (die Aufbewahrung löscht nie, was ein behaltener Lauf zum Zurückspielen braucht); Kopie außer Haus in einen S3-kompatiblen Object Storage (Signatur V4, ohne SDK; je Datei bis 5 GB), ohne Kopie läuft die Sicherung nur lokal mit roter Warnung; Uhrzeit und Aufbewahrung in der Verwaltung; „Jetzt sichern“ startet der Worker innerhalb einer Minute; `sicherung-cli` (liste, jetzt, pruefen, wiederherstellen). Restore-Test und Prüfung der CA-Ablage trägt die IT mit Datum ein.

## 13. Gestaltung
- Verbindlich sind die **Design-Bausteine „Infobildschirme – Design-Bausteine“**: Tokens (Farben, Schrift, Abstände, Radien, Schatten), Brand Book, Abschnitt „Bildschirm“, Bausteine (Button, Navigation, Pill, StatusChip, KindTag, StatTile, Notice, TextField, Toast, Anmeldung, ScreenFocus, ScreenList). Die Tokens liegen als `packages/design-tokens/tokens.json` im Repo und werden zu CSS-Variablen gebaut.
- **Verwaltung:** helles, ruhiges Design, eine starke Farbe (Blau), Pillen als Grundform; Status nie nur über Farbe; Klickflächen 44 px; Fokusring 3 px; höchstens fünf Hauptbereiche (Übersicht, Bildschirme, Inhalte, Zeitpläne, Verwaltung) mit zweiter Ebene; Leiste scrollt nie seitwärts (sonst Menü-Knopf); Neues über Knöpfe; Toasts unten mittig 6 s, pausieren bei Maus/Fokus, schließbar; Listen ohne innere Scrollbalken; Exporte als Excel; Gefährliches mit Bestätigung und rotem Knopf. Texte mit „du“, Knöpfe als Verben. Knöpfe und Menüpunkte mit Icon und Wort aus einem eigenen Icon-Set; reine Icons nur für wiederkehrende Zeilen-Aktionen und Schließen, mit Tooltip und vollem Namen (ab 0.63.0).
- **Bildschirme:** 1920 × 1080 / 1080 × 1920, Sicherheitsrand 5 %, Mindestschrift nach Leseabstand (24/30/40 px), Titel stufen ab statt abzuschneiden, nie Text auf Bildern, keine Bewegung außer weichem Folienwechsel (400 ms; einzige Ausnahme: der Seitenkreis des Monatsspielplans, 0.45.0), Entfall immer mit Wort, Akzent je Bereich/Mandant überschreibbar (mindestens 4,5:1).
- **Bedienregeln ab 0.56.0** (Entscheidung 12/2026, Wortlaut in `CLAUDE.md`):
  - *Rückmeldung immer sichtbar:* jede abgeschlossene Aktion als Toast unten mittig, auch nach einer Weiterleitung; Fehler am Feld plus Toast „Nicht gespeichert – prüfe die markierten Felder.“ und Fokus auf das erste markierte Feld.
  - *Kein Verlust beim Verlassen:* ungespeicherte Änderungen und laufende Uploads fragen vor dem Verlassen („Seite verlassen?“, „Bleiben“ vorausgewählt / „Verlassen“); beim Neuladen oder Schließen fragt der Browser. Keine Abfrage nach dem Speichern, bei „Abbrechen“/„Verwerfen“ und ohne Änderungen.
  - *Ganze Zeile klickbar* in Listen mit Detailseite (Bildschirme: Seitenleiste mit Vorschau); der Name bleibt der echte Link.
  - *Struktur statt Enge:* höchstens 5 Spalten mit zweizeiligen Zellen, Technisches gekürzt mit „Kopieren“, Sammelaktionen statt Auswahl + Knopf je Zeile, Wichtigstes zuerst, Filter mit Anzahl, Inhalt bis 1.400 px; die Verwaltung hat eine gruppierte Seitenleiste (Zugang, Haus, Technik), auf schmalen Bildschirmen aufklappbar.
  - *Großansicht eines Bildschirms* mit Knopf „Vollbild“ (Esc beendet). „Player koppeln“ steht in der Flotte; der Reiter „Koppeln“ entfällt.
- **Navigation A ab 0.67.0** (Entscheidung 12/2026, Wortlaut in `CLAUDE.md`): Unterseiten zeigen über dem Titel einen *Pfad* (Hauptbereich › Liste › … › Seite; auf dem Handy nur „‹ Schritt darüber“) statt „Zurück zu …“-Links; Verweise auf andere Seiten stehen als Knopf mit Icon und „… öffnen“ in der Titelzeile, nicht im Untertitel.
- Ein dunkles Farbschema ist in v1 nicht vorgesehen.

## 14. Qualität und Standards
- **Barrierefreiheit:** WCAG 2.2 Stufe AA für die Verwaltung. axe-core in jedem Playwright-Test (Profile Desktop, Tablet, Handy), Ziel: keine Verstöße „serious“/„critical“. Lighthouse CI mit Barrierefreiheit ≥ 95. Manuelle Checkliste `docs/a11y-wcag22.md` (Tastatur, Zoom 200 %, Reflow 320 px, Screenreader) bei jedem neuen Screen. Echte Tabellen, Menüs und Dialoge per Tastatur (Fokus bleibt im Dialog, Esc schließt, Fokus kehrt zurück).
- **Gebrauchstauglichkeit:** ISO 9241-110 (Interaktionsprinzipien) bei jedem größeren Feature, ISO 9241-11 (Effektivität, Effizienz, Zufriedenstellung) mit Testpersonen vor Version 1.0; Checkliste `docs/usability-iso9241.md`.
- **Sicherheit:** OWASP ASVS 5.0 Level 2 als Ziel, Nachweis in `docs/security/asvs-l2.md`. CodeQL und Semgrep in der CI. Dependabot mit 7 Tagen Wartezeit für neue Versionen.
- **Tests:**
  - Verwaltung: jede Funktion mit Unit-Tests, jeder Screen mit E2E-Test in `e2e/` (Playwright, drei Profile, axe-core), Lighthouse CI.
  - Player-Oberfläche: E2E gegen echte Manifeste – Folienwechsel, Zonen und Vorlagen, Notfall, Abschaltzeit, Abspielen ohne Netz.
  - Zeitplan-Auflösung (`packages/schedule`): umfassende Unit-Tests inkl. Sommerzeit-Wechsel, Mitternacht, Wochenende, Ausnahmen.
  - Agent (Go): Unit-Tests für Sync, Prüfsummen, Fortsetzen; Integrationstest gegen einen Test-Server mit mTLS.
  - Zusammenspiel: simulierter Player koppelt sich, bekommt eine Playlist, übernimmt eine Änderung.
  - Vor jedem Rollout: neues Player-Image zuerst auf einem echten Mini-PC im Staging-Ring.
- Die PR-Vorlage enthält Haken für Tests, Barrierefreiheit, Doku und Handbuch.

## 15. Betrieb

### 15.1 Repository und Versionen
- Monorepo: `apps/server`, `apps/player-web`, `agent`, `os-image`, `packages/*`, `e2e`, `docs`, `deploy`.
- Versionierung nach SemVer mit Git-Tags, `CHANGELOG.md`, Release Notes nur für Änderungen, die die App betreffen.

### 15.2 Umgebungen
- **Staging** (eigene Instanz, eigener Player im Ring 0) und **Produktion**. Pilot vor jedem breiten Rollout.
- **TLS des Servers:** öffentlich gültiges Zertifikat für die Verwaltung und den Kopplungs-Endpunkt, automatisch per ACME (z. B. Let's Encrypt) über den Reverse Proxy. Das Gateway hat ein Zertifikat aus der eigenen CA, das der Worker selbst erneuert (Abschnitt 3.2).
- Konfiguration über Umgebungsvariablen (`PUBLIC_URL`, `DATABASE_URL`, `OIDC_*`, `S3_*` optional, `BIND`) und Docker-Secrets (`settings_key`, `backup_key`, Schlüssel der Zwischen-CA). Der Schlüssel der Wurzel-CA liegt nicht auf dem Server.

### 15.3 Hintergrundaufträge (pg-boss)
| Auftrag | Takt |
|---|---|
| `api.abruf` | alle 5 Min |
| `intranet.abgleich` | alle 5 Min |
| `bilder.umrechnen`, `video.umrechnen`, `pdf.umwandeln`, `excel.lesen` | bei Bedarf |
| `manifest.bauen` | bei jeder Änderung, gebündelt |
| `status.pruefen` (offline erkennen, Alarm) | jede Minute |
| `kampagnen.beenden` | stündlich |
| `protokoll.bereinigen` | stündlich |
| `messwerte.bereinigen` (Verlauf der Messwerte nach 14 Tagen) | stündlich |
| `diagnose.bereinigen` (Screenshots nach 30 Tagen, Logs der Player nach 14 Tagen) | täglich |
| `sicherung.lauf` | täglich zur eingestellten Uhrzeit |
| `zertifikate.pruefen` (Gateway- und Manifest-Zertifikat 30 Tage vor Ablauf erneuern, Abschnitt 3.2; Gerätezertifikate überwachen, Warnung 14 Tage vorher – deren Erneuerung stößt der Agent an) | täglich und beim Start des Workers |
| `kopplungen.aufraeumen` (wartende Geräte nach 24 Std.) | stündlich |
| `anmeldung.aufraeumen` (abgelaufene Sitzungen und Anmeldevorgänge) | stündlich |
| `fokus.aufraeumen` (einzelne Fokus-Folien ohne Termine, nach 14 Tagen) | täglich 4:20 Uhr |
| `dateien.aufraeumen` (Dateien ohne Medium nach einem Tag, Reste abgebrochener Uploads) | täglich |

### 15.4 Monitoring
Prometheus-Endpunkt mit: Player je Status, letzter Heartbeat, Temperatur, Speicher; Alter des letzten erfolgreichen API-Abrufs; Länge der Job-Warteschlange; letzte Sicherung und Kopie außer Haus; Ablaufdatum von Gateway-, Manifest- und Zwischen-CA-Zertifikat. Alarme regelt das Monitoring.

### 15.5 Handbuch
Handbuch in der App (je Rolle). Bei jeder Änderung prüfen, ob das Handbuch angepasst werden muss.

## 16. Datenschutz und Mitbestimmung
- Auf Bildschirmen keine personenbezogenen Daten außer Bildnachweisen und Namen aus dem Spielplan (Leitung, Besetzung); Kürzel von Personen aus Plänen (Bereich C) nur auf Bildschirmen in Räumen für Beschäftigte.
- Löschfristen: Screenshots 30 Tage, technische Logs 14 Tage, Protokoll 90 Tage (einstellbar), Sicherungen 14 Läufe.
- IP-Adressen im Protokoll gekürzt.
- Verarbeitungsverzeichnis; Auftragsverarbeitung mit dem Hoster; für Bereich C klären, falls ein eigener Träger verantwortlich ist.
- Screenshots, Logs und Protokoll machen das System mitbestimmungspflichtig: Einführung mit dem Betriebsrat vereinbaren, keine Auswertung von Personen.

## 17. Rechte an Inhalten
- Bilder und Trailer müssen für Bildschirme freigegeben sein; Rechte-Ende je Kampagne ist Pflicht.
- Bildnachweise aus der API werden immer gezeigt.
- Eigene Medien (ab 0.85.0): Bildnachweis und „Nutzbar bis“ je Medium. Nach dem Datum spielt kein Bildschirm das Medium mehr (Manifest lässt es weg); die Detailseite warnt 14 Tage vorher und wenn eine Kampagne länger läuft als das Medium nutzbar ist.

## 18. Datenmodell (Skizze)
Alle Tabellen mit Bereichsbezug tragen `bereich_id` und unterliegen RLS.

| Tabelle | Wichtige Felder |
|---|---|
| `bereiche`, `mandanten`, `standorte` | Name, Kürzel |
| `gruppen` | bereich_id, Name, Beschreibung (ab 0.73.0), layout_id, Abschaltzeit (von, bis, Wochenende, verlängern, Spielstätten fürs Verlängern), Anzeigegruppen (ab 0.73.0 ohne Wirkung) |
| `terminarten` | Terminart, ausblenden, Anzahl im letzten Abruf (ab 0.73.0) |
| `bildschirme` | bereich_id, gruppe_id, standort_id, mandant_id, Name, Ausrichtung, Drehung, Auflösung, Status, letzter Heartbeat, Update-Ring (`update_ring`) |
| `player` | bildschirm_id, Gerätekennung (TPM), Zertifikat (Fingerabdruck, gültig bis, erneuert am), Version, Image, gesperrt |
| `kopplungen` | Art (neu, erneut, Tausch), Code (gehasht), CSR, Gerätekennung, Netz der Anfrage, läuft ab, Versuche, Status |
| `dateien` | sha256, MIME, Größe, Breite, Höhe, Dauer (Ablage nach Inhalt, ohne Bereich) |
| `medien`, `medien_varianten` | bereich_id, Name, Art, Original (sha256), Fokuspunkt, Status, Bildnachweis, Nutzbar bis (ab 0.85.0); Varianten quer/hoch/vorschau → `dateien` |
| `folien` | bereich_id, Art, Dauer, medium_id, vorlage, Felder (JSON); Hochformat ergibt sich aus den Varianten |
| `playlists`, `playlist_folien` | Name, Ausrichtung, Reihenfolge |
| `kampagnen` | produktion_id, Start, Ende-Regel, Rechte bis, Einblendung, Häufigkeit, Tageszeiten, Gruppen |
| `zeitplan_eintraege` | gruppe_id, Art (standard/sonder), playlist_id, Tage, von, bis, Modus (fest/Spielplan), Gültigkeit, Datum (Sonder); welche Felder je Art gelten, prüft die Datenbank |
| `zeitplan_ausnahmen` | bereich_id, gruppe_id (leer = alle Gruppen), Name, von, bis (ganze Tage), Wirkung (wochenplan/rueckfall/aus) |
| `ausnahmen` | gruppe_id, Art, Regel |
| (Layouts) | seit 0.47.0 als Spalten von `gruppen`: `layout` (vollbild, vollbild_fuss, seitenleiste, geteilt), `layout_seite` (heute, uhr, woche), `layout_fuss` (uhr, vorstellung, web, logo); feste Auswahl, keine eigene Tabelle |
| `spielplan_produktionen`, `spielplan_termine`, `terminart_regeln` | Daten aus der API (Cache, ohne Bereich), Anzeige-Regeln |
| `api_abrufe` | Zeit, Ergebnis, Anzahl, Änderungen |
| `news` | Titel, Bild, Mandant, auf Bildschirmen |
| `plaene` | Art, Gültigkeit, Zeilen (JSON), Spaltenzuordnung |
| `benutzer`, `rollen_zuweisungen`, `einladungen`, `passkeys`, `totp`, `sitzungen` | Konten und Anmeldung |
| `sso_gruppen`, `anmeldevorgaenge` | Zuordnung Gruppe → Rolle; laufende Anmeldeschritte (SSO, zweiter Faktor, Einladung) |
| `befehle` | bildschirm_id, Art, Ergebnis, Zeit |
| `player_messwerte` | bildschirm_id, Zeit, Temperatur, Speicher, Signal, Laufzeit (Stichprobe alle 5 Min., Löschung nach 14 Tagen) |
| `manifeste` | bildschirm_id, Version, Inhalt, Signatur, Zertifikat (aktueller Stand je Bildschirm) |
| `screenshots` | bildschirm_id, befehl_id, Zeit, JPEG (in der Datenbank; Löschung nach 30 Tagen) |
| `player_logs` | bildschirm_id, befehl_id, Zeit, Zeilen (Zeit, Stufe, Quelle, Meldung; Löschung nach 14 Tagen) |
| `notfaelle` | Bereich, Ziel (Bereich, Standort, Gruppe), Text, ausgelöst von/am, beendet von/am (nicht löschbar) |
| `notfall_texte` | Titel, Text, Reihenfolge (Vorlagen, pflegt die IT) |
| `audit_log` | Zeit, Person, Bereich, Modul, Aktion, Objekt, Ergebnis, Details, IP gekürzt |
| `sicherungen` | Zeit, Art, Größen, Kopie außer Haus, Status, Prüfsummen |
| `einstellungen` | Aufbewahrung, Sicherung, Kopie außer Haus, Restore-Test, CA-Prüfung |

## 19. Etappen
| Etappe | Inhalt | Ergebnis |
|---|---|---|
| 1 ✅ (12/2026) | Grundgerüst (Monorepo, CI, Design-Tokens), Anmeldung (SSO und lokal mit zweitem Faktor), Bereiche und Rollen mit RLS, Bildschirme koppeln, Player-Image mit Agent, eine Playlist aus Bildern und Videos offline abspielen, Protokoll-Grundlage; nachgezogen: automatische Erneuerung von Gateway- und Manifest-Zertifikat | Ein gekoppelter Player spielt eine Playlist, auch ohne Netz |
| 2 ✅ (12/2026) | Spielplan-API mit Feldzuordnung und Plausibilitätsprüfung (2a), Vorlagen „Fokus“ und „Heute“ (2b), Layouts und Zonen, Zeitpläne mit Ebenen, Abschaltzeit, Ausnahmen, Prüfung, Notfall | **Pilot im Foyer** |
| 3 ✅ (12/2026) | Kampagnen, automatische Erneuerung der Gerätezertifikate, Neu koppeln und Gerät tauschen, Großansicht mit Screenshot, Wandansicht, Flotte & Diagnose, Updates in Ringen (A/B-Images vorgezogen, siehe 6.6), Datensicherung, Protokoll-Seite vollständig | Betrieb durch die IT möglich |
| 4 | Bereich Intern (Intranet, Mandanten), Bereich C (Excel- und PDF-Import), weitere Vorlagen | alle Bereiche |
| 5 | Rollout in Ringen auf alle Bildschirme, ISO 9241-11-Messung, Version 1.0 | Version 1.0 |

## 20. Offene Punkte und Entscheidungen
| Punkt | Stand |
|---|---|
| Beispiel-Antwort der Spielplan-API (Feldnamen) | geliefert (12/2026), feste Zuordnung im Code |
| Produktions-ID in der Spielplan-API | fehlt; Erkennung über Titel, Untertitel, Kategorie – beim Hersteller der API anfragen |
| Vier-Augen-Freigabe vor dem Veröffentlichen | offen |
| Englisch auf öffentlichen Bildschirmen | offen |
| Repository öffentlich oder privat | öffentlich |
| Abspielnachweis für das Marketing | offen |
| Empfänger und Schwellen der Alarme | offen |
| Vorhandene Displays: Profi-Displays oder Fernseher | offen |
| Chromium mit VA-API ruckelfrei oder mpv nötig | im Pilot prüfen |
| `cage` aus Debian aktuell genug oder selbst bauen | aus Debian, läuft am Testgerät (12/2026) |
| WLAN mit WPA3-Enterprise (EAP-TLS) | später; Test im Pilot |
| Betriebstemperatur der Player an schlecht belüfteten Plätzen | im Pilot messen |
| Seite „Inhalte › Vorlagen“ zum Durchspielen (je Vorlage alle Produktionen blättern, Hinweise, „In Playlist übernehmen“) | umgesetzt (0.39.0) |
| Weitere Vorlagen Bereich Öffentlich: Nächste Premiere, Diese Woche, Hinweis | offen (Monatsspielplan umgesetzt, 0.40.0) |
| Adresse in der Vorlage „Fokus“ (Design-Bausteine): Quelle | erledigt (0.28.0): „Fuß“ unter Verwaltung › Darstellung, gilt für alle Bereiche |
| Eigene Adresse (Fuß) je Bereich für Intern und Bereich C | offen, mit Etappe 4 klären |
