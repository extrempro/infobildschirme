# Abschlussbericht Etappe 1 (Version 0.1.0)

Stand 05.12.2026. Ziel laut Spec 19: **Ein gekoppelter Player spielt eine Playlist, auch ohne Netz.** Belegt durch `e2e/tests/zusammenspiel.spec.ts` (echter Agent gegen Server, Worker und Gateway) und `e2e/player/player.spec.ts` („Netz weg → spielt weiter“). Auf echter Hardware ist das noch nicht gezeigt.

## Erledigt

| Phase | Inhalt | PR |
|---|---|---|
| 1 | Monorepo, CI (Lint, Typen, Tests, CodeQL, Semgrep, Dependabot), Design-Tokens, Datenbank mit RLS, Protokoll | #1 |
| 2 | Anmeldung mit Firmenkonto (OIDC) und lokal mit zweitem Faktor, Rollen, Verwaltung | #5 |
| 3 | Eigene CA, Koppeln, Player-Gateway mit mTLS, Status, Befehle | #6 |
| 4 | Medien, Playlists, Zeitpläne, Worker (pg-boss), signiertes Manifest | #9 |
| 5 | Agent (Go), Player-Oberfläche, Image-Definition, Zusammenspiel-Test | #10 |

Tests beim Abschluss: rund 160 Unit-Tests (TypeScript), 48 Datenbank-Tests, 17 Integrationstests, Go-Tests für alle Agent-Pakete, 79 E2E-Tests der Verwaltung (drei Profile, axe-core), 24 E2E-Tests der Player-Oberfläche (quer/hoch) und der Zusammenspiel-Test.

## Offen

- **Player-Image bauen und am Mini-PC testen** (Testplan in `os-image/README.md`): VA-API, CEC, Schreibschutz, Updates, Watchdog, Start ohne Netz.
- **TPM** für den Geräteschlüssel (heute Datei 0600 hinter einer Schnittstelle); Secure Boot, verschlüsselter Datenträger, USB- und BIOS-Sperre.
- **Bau des Container-Images** wird seit dem Workflow `image.yml` in der CI geprüft; das Image zu `v0.1.0` von Hand nachbauen (`deploy/README.md`).
- **Lighthouse CI** (Barrierefreiheit ≥ 95) und die **manuellen** Prüfungen (Tastatur, Zoom, Screenreader) – `docs/a11y-wcag22.md`.
- **Handbuch** gibt es noch nicht.
- **Sicherheitsprüfung** mit unabhängigem Prüfer (ASVS L2) vor dem Pilot.
- Abhängigkeiten: cross-spawn-Ausnahme ab 12.12.2026 entfernen, minimatch 11.0.10 ab 14.12.2026 (`docs/entscheidungen.md`).

## Bekannte Grenzen

- Zeitplan nur „täglich, Uhrzeit“; keine Ausnahmen, Sonder-Einträge, Ebenen, Notfall (Etappe 2).
- Layout nur „Vollbild“, keine Vorlagen und Datenquellen (Etappe 2).
- „Bildschirme pflegen“ kann noch keine Inhalte zuweisen (Etappe 2, mit den Zeitplänen).
- Nacht-Fenster für große Videos ist eingebaut, aber aus, bis die Verwaltung „sofort“ anbietet.
- Ein einziger Worker wird vorausgesetzt (Medien im Status „in Arbeit“ werden beim Start zurückgesetzt).
- Ratenbegrenzung im Speicher, je Server-Instanz.
- Ohne HDMI-CEC bleibt das Display in der Abschaltzeit an (Bild schwarz).
- Medien haben noch keinen Alternativtext und kein „Rechte bis“.

## Vorschlag für den Start von Etappe 2

1. **Pilot-Hardware zuerst:** Image bauen, auf zwei Mini-PCs testen, TPM anbinden. Was dort scheitert (VA-API, CEC, cage), beeinflusst Etappe 2 am stärksten.
2. **Spielplan-API:** Feldzuordnung und Plausibilitätsprüfung auf Grundlage der gelieferten Beispiel-Antwort (nur Feldnamen und erfundene Testdaten ins Repository).
3. **Zeitpläne vollständig:** Ebenen, Sonder-Einträge, Ausnahmen, Prüfung, Wochenansicht und Zeitreise-Vorschau; dazu Schritte 1–3 und 5 in `packages/schedule`.
4. **Vorlagen „Fokus“ und „Heute“, Layouts und Zonen**, Notfall.
5. Vor dem Pilot im Foyer: Lighthouse CI, manuelle Barrierefreiheitsprüfung, Sicherheitsprüfung.
