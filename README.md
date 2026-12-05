# Infobildschirme

Eigene Anwendung für Infobildschirme: Ein Server (SvelteKit, PostgreSQL) verwaltet Inhalte für mehrere Bereiche; lüfterlose Player (Debian, Go-Agent, Chromium-Kiosk) laden alles vorab und spielen es lokal ab – auch ohne Netz.

- **Was gebaut wird:** [`docs/spec.md`](docs/spec.md)
- **Regeln für die Arbeit im Repository:** [`CLAUDE.md`](CLAUDE.md)
- **Inbetriebnahme:** [`deploy/README.md`](deploy/README.md)
- **Entscheidungen:** [`docs/entscheidungen.md`](docs/entscheidungen.md)
- **Nachweise:** [Barrierefreiheit](docs/a11y-wcag22.md) · [Gebrauchstauglichkeit](docs/usability-iso9241.md) · [Sicherheit](docs/security/asvs-l2.md) · [Datenschutz](docs/datenschutz.md)

> **Stand:** Etappe 1 in Arbeit – Grundgerüst.

## Aufbau

```
apps/server             SvelteKit: Verwaltung, API, später Gateway; Worker-Einstieg (src/worker.ts)
apps/player-web         Player-Oberfläche (folgt)
agent                   Go: Dienst auf dem Player
os-image                Bau des Player-Images (folgt)
packages/schedule       Zeitplan-Auflösung (folgt)
packages/manifest       Typen und Prüfung des Manifests (folgt)
packages/design-tokens  tokens.json → CSS-Variablen
e2e                     Playwright mit axe-core (Desktop, Tablet, Handy)
deploy                  Docker Compose, Dockerfile, Einrichtung der Datenbank
docs                    Spec, Nachweise, Entscheidungen
```

## Entwickeln

Voraussetzungen: Node 24 LTS, pnpm 10, Go (für den Agent), Docker.

```sh
pnpm install
pnpm test                # Unit-Tests
pnpm check               # Typen (svelte-check, tsc)
pnpm lint                # ESLint und Prettier
pnpm test:db             # Datenbank- und RLS-Tests (TEST_DATABASE_ADMIN_URL, siehe .env.example)
pnpm e2e                 # Playwright inkl. axe-core
cd agent && go test ./...
docker compose -f deploy/docker-compose.yml up -d --build
```

Neue Abhängigkeiten: pnpm installiert keine Version, die jünger als 14 Tage ist (`minimumReleaseAge`).

## Lizenz

[MIT](LICENSE)
