# Player-Oberfläche

Svelte-Oberfläche für den Chromium-Kiosk auf dem Player (Spec 3.3, 9.2). Sie wird vom Agent auf `localhost` ausgeliefert und spielt ausschließlich aus dem lokalen Manifest – auch ohne Netz.

- **Was läuft**, rechnet sie jede Sekunde selbst aus: `aufloesen(planAus(manifest), jetzt)` aus `packages/schedule` und `packages/manifest`.
- **Abschaltzeit:** nichts (schwarz); der Agent schaltet das Display aus.
- **Kein Inhalt** (kein Manifest, kein Eintrag, leere Playlist, alle Dateien defekt): Rückfall mit Logo, Uhr und Datum.
- **Nicht gekoppelt:** Code für die Verwaltung.
- **Identifizieren:** Kürzel und Name groß für 30 Sekunden.

Schnittstelle zum Agent (`agent/internal/local`): `GET /api/status`, `GET /api/manifest`, `GET /medien/<sha256>`, `GET /logo`, `POST /api/lebenszeichen`.

```sh
pnpm --filter @infobildschirme/player-web build   # dist/ für das Image
pnpm --filter @infobildschirme/player-web test    # Unit-Tests
pnpm e2e:player                                    # E2E gegen Beispiel-Manifeste
```
