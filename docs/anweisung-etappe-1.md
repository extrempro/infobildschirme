# Anweisung für Claude Code – Etappe 1

Lies zuerst `CLAUDE.md` und `docs/spec.md` (vor allem Abschnitte 3, 4, 5, 6, 12.1, 14, 15 und 19).
Arbeite auf dem Branch `etappe-1`. **Erstelle keinen Pull Request**, bis ich dich ausdrücklich darum bitte.
Wenn etwas unklar ist oder die Spec es nicht abdeckt: **frag nach, bevor du es baust.**

## Ziel der Etappe

Ein gekoppelter Player spielt eine Playlist aus Bildern und Videos – auch ohne Netz. Anmeldung, Bereiche und Rollen mit RLS stehen, und alle relevanten Aktionen landen im Protokoll.

## Phasen

Arbeite die Phasen nacheinander ab. Am Ende jeder Phase: Tests grün, kurzer Bericht an mich (was gebaut, was offen, welche Annahmen), dann warte auf mein „weiter“.

### Phase 1 – Grundgerüst
- pnpm-Workspace mit `apps/server`, `apps/player-web`, `packages/schedule`, `packages/manifest`, `packages/design-tokens`, `e2e`; Go-Modul `agent`; Ordner `os-image`, `deploy`, `docs`.
- SvelteKit + TypeScript (Node 24 LTS), Vitest, ESLint, Prettier, Typprüfung.
- PostgreSQL 19 per Docker Compose; Migrationswerkzeug wählen und kurz begründen; erste Migration mit `bereiche`, `standorte`, `gruppen`, `benutzer`, `rollen_zuweisungen`, `sitzungen`, `audit_log`, `einstellungen`.
- **RLS:** Bereichskontext je Anfrage setzen (z. B. `SET LOCAL app.bereiche`); Richtlinien und ein Test, der beweist, dass ein anderer Bereich nichts sieht.
- `packages/design-tokens`: aus `tokens.json` (aus den Design-Bausteinen, liegt bei) CSS-Variablen erzeugen.
- CI (GitHub Actions): Lint, Typen, Unit-Tests, CodeQL, Semgrep; Dependabot mit 7 Tagen Wartezeit.
- `docs/a11y-wcag22.md`, `docs/usability-iso9241.md`, `docs/security/asvs-l2.md`, `docs/datenschutz.md` als Gerüste mit Status-Tabellen; PR-Vorlage mit Haken (Tests, Barrierefreiheit, Doku, Handbuch).
- `deploy/docker-compose.yml` (server, worker, db) und `deploy/README.md`; `.env.example` nur mit Platzhaltern.

**Abnahme:** `pnpm install && pnpm test && pnpm check` grün; `docker compose up` startet eine leere Verwaltung unter `http://localhost`.

### Phase 2 – Anmeldung, Rollen, Oberfläche
- Anmeldeseite nach dem Baustein „Anmeldung“ (Spec 5.4) inklusive der Zustände „abgemeldet“ und „Sitzung abgelaufen“.
- **SSO:** OIDC (Authorization Code mit PKCE) gegen einen konfigurierbaren Identity Provider; Rollen aus Gruppen (Zuordnung Gruppe → Rolle/Bereich als Einstellung). Für Tests ein lokaler OIDC-Mock.
- **Lokale Konten:** Einladung (7 Tage), Argon2id, zweiter Faktor Pflicht: Passkey (SimpleWebAuthn) oder TOTP (otplib v13); Sperre 15 Minuten nach 3 Fehlversuchen.
- Sitzungen serverseitig, Cookies `HttpOnly`/`Secure`/`SameSite=Lax`; CSRF-Schutz; CSP.
- Rollen und Bereiche nach Spec 4.2; Rechte serverseitig; Bereichsumschalter in der Kopfzeile.
- Grundlayout der Verwaltung: schwebende Navigation mit den fünf Hauptbereichen und zweiter Ebene, Kontomenü, Toast-Komponente (6 s, pausiert, schließbar).
- Protokoll-Einträge für Anmeldung, Abmeldung, Fehlversuche, Rollenänderungen, Einladungen.

**Abnahme:** E2E-Tests (drei Profile, axe-core ohne „serious“/„critical“) für Anmeldung per SSO-Mock und lokal mit Passkey und TOTP; Test, dass die Redaktion Verwaltungsseiten weder sieht noch per URL erreicht.

### Phase 3 – Gateway und Koppeln
- Eigene CA (Schlüssel als Docker-Secret, nie im Repo oder in der Datenbank im Klartext).
- CA-Aufbau nach Spec 3.2: Wurzel-CA (Schlüssel nur für die Einrichtung, danach offline) und Zwischen-CA (Docker-Secret), die die Gerätezertifikate signiert.
- Kopplungs-Endpunkt (Spec 6.1, Erstkopplung): Code (6 Zeichen, 15 Min gültig, gehasht gespeichert, Versuche begrenzt) + CSR + **Gerätekennung des TPM** (von Anfang an speichern); Verwaltung nimmt den Code an und legt Name, Standort, Gruppe, Ausrichtung fest; Server signiert (1 Jahr). Automatische Erneuerung, „Neu koppeln“ und „Gerät tauschen“ folgen in Etappe 3 – das Datenmodell aber schon jetzt dafür anlegen (`kopplungen.art`).
- WebSocket-Gateway mit mTLS, Sperrliste, Nachrichten nach Schema (`hello`, `heartbeat`, `manifest`, `command`, `ack`); Status online/Warnung/offline nach Spec 6.2.
- Seite „Bildschirme“ (Liste mit Gruppenfilter) und Detail mit Status und den Befehlen „Seite neu laden“, „Player neu starten“, „Identifizieren“; Befehle mit ID und Ergebnis im Protokoll.
- Sperren eines Players (Zertifikat widerrufen).

**Abnahme:** Integrationstest: simulierter Player koppelt sich, verbindet sich per mTLS, sendet Heartbeats, empfängt einen Befehl und bestätigt ihn; gesperrter Player wird abgewiesen.

### Phase 4 – Medien, Playlist, Manifest
- Upload von Bildern und Videos; Prüfung am Inhalt; Ablage nach SHA-256 im Docker-Volume.
- Worker (pg-boss): Videos prüfen, Tonspur entfernen, in H.264 1080p umrechnen; Bilder in Varianten quer/hoch mit Fokuspunkt.
- Einfache Playlist-Verwaltung (Folien hinzufügen, Reihenfolge mit Pfeil-Knöpfen, Dauer) – der vollständige Assistent folgt in Etappe 2.
- Zuweisung „Playlist → Gruppe, täglich, Uhrzeit“ als erster Zeitplan-Eintrag; Abschaltzeit je Gruppe.
- `packages/schedule`: Auflösung nach Spec 9.2 (in dieser Etappe Schritte 4, 6, 7; die anderen vorbereiten) mit Tests inkl. Sommerzeit-Wechsel und Mitternacht.
- `packages/manifest`: Typen und Schema; Server baut Manifeste bei Änderungen (gebündelt) und meldet neue Versionen.

**Abnahme:** Unit-Tests für Schedule und Manifest; E2E für Upload und Playlist; Manifest eines Test-Bildschirms validiert gegen das Schema.

### Phase 5 – Player
- **Agent (Go):** Kopplung (Code am Display anzeigen), Schlüssel im TPM (für Tests: Software-Schlüssel hinter einer Schnittstelle), mTLS-Verbindung, Manifest und Dateien laden (Prüfsummen, fortsetzbar, Umschalten erst bei Vollständigkeit), lokaler HTTP-Server nur auf `localhost`, Heartbeat mit Messwerten, Befehle ausführen, Watchdog für Chromium, Display aus/an per CEC.
- **Player-Oberfläche:** spielt Bilder und Videos aus dem lokalen Manifest im Layout „Vollbild“, berechnet den aktuellen Inhalt mit `packages/schedule`, zeigt in der Abschaltzeit nichts und sonst bei fehlenden Inhalten den Rückfall (Logo, Uhr, Datum).
- **os-image:** reproduzierbarer Bau eines Debian-13-Images (minimal, read-only Overlay, cage + Chromium-Kiosk, VA-API-Treiber, Agent als systemd-Dienst, unattended-upgrades mit Neustart 3–4 Uhr, SSH nur aus dem VPN-Netz `10.0.0.0/24` als Platzhalter). Prüfe, ob das Debian-Paket von `cage` reicht, und berichte.

**Abnahme:** E2E der Player-Oberfläche gegen Beispiel-Manifeste (Folienwechsel, Abschaltzeit, Rückfall, **Netz weg → spielt weiter**); Agent-Tests für Sync/Prüfsummen/Fortsetzen; Bericht, wie das Image auf einem echten Mini-PC getestet werden kann.

## Am Ende der Etappe
- `CHANGELOG.md` und Version `0.1.0`, Git-Tag erst nach meiner Freigabe.
- Nachweise in `docs/` aktualisiert (ASVS, WCAG, ISO 9241, Datenschutz).
- Kurzer Abschlussbericht: Erledigt, offen, bekannte Grenzen, Vorschlag für den Start von Etappe 2.
