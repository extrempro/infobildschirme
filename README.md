# Infobildschirme

Eigene Anwendung für Infobildschirme: Ein Server (SvelteKit, PostgreSQL) verwaltet Inhalte für mehrere Bereiche; lüfterlose Player (Debian, Go-Agent, Chromium-Kiosk) laden alles vorab und spielen es lokal ab – auch ohne Netz.

- **Was gebaut wird:** [`docs/spec.md`](docs/spec.md)
- **Regeln für die Arbeit im Repository:** [`CLAUDE.md`](CLAUDE.md)
- **Inbetriebnahme:** [`deploy/README.md`](deploy/README.md)
- **Player-Image bauen:** [`os-image/README.md`](os-image/README.md)
- **Änderungen:** [`CHANGELOG.md`](CHANGELOG.md)
- **Entscheidungen:** [`docs/entscheidungen.md`](docs/entscheidungen.md)
- **Nachweise:** [Barrierefreiheit](docs/a11y-wcag22.md) · [Gebrauchstauglichkeit](docs/usability-iso9241.md) · [Sicherheit](docs/security/asvs-l2.md) · [Datenschutz](docs/datenschutz.md)

> **Stand:** Etappen 1 und 3 umgesetzt, Etappe 2 bis auf Layouts und Zonen (Version 0.45.0); die Player laufen mit dem aktuellen Image. Offen sind Layouts und Zonen, Etappe 4 (Bereiche Intern und C, weitere Vorlagen) und Etappe 5 (Rollout, Version 1.0) – siehe [Spec, Abschnitt 19](docs/spec.md#19-etappen). Bericht zu Etappe 1: [docs/etappe-1-bericht.md](docs/etappe-1-bericht.md).

## Aufbau

```
apps/server             SvelteKit: Verwaltung, API; Einstiege für Worker (src/worker.ts) und Gateway (src/gateway.ts)
apps/player-web         Svelte: Player-Oberfläche (läuft auf dem Player)
agent                   Go: Dienst auf dem Player
os-image                Bau des Player-Images (Debian 13, mkosi; auch per Docker)
packages/schedule       Zeitplan-Auflösung (Server und Player)
packages/manifest       Typen und Prüfung des Manifests
packages/design-tokens  tokens.json → CSS-Variablen
e2e                     Playwright: Verwaltung mit axe-core (Desktop, Tablet, Handy), Player-Oberfläche, Zusammenspiel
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
pnpm test:integration    # Worker und Gateway gegen eine Test-Datenbank
pnpm e2e                 # Playwright inkl. axe-core
pnpm e2e:player          # Player-Oberfläche gegen Beispiel-Manifeste
cd agent && go test ./...
sh os-image/test.sh      # Zusammenbau des Player-Images (ohne mkosi)
docker compose -f deploy/docker-compose.yml up -d --build
```

Neue Abhängigkeiten: pnpm installiert keine Version, die jünger als 14 Tage ist (`minimumReleaseAge`).

## Lizenz

[MIT](LICENSE)
