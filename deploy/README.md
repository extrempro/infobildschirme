# Inbetriebnahme

Server, Worker und Datenbank laufen mit Docker Compose. Vor dem Server steht ein Reverse Proxy mit öffentlich gültigem Zertifikat (ACME), der auf den Server-Port weiterleitet (Spec 15.2).

> **Stand:** Etappe 1, Phase 5 – Verwaltung mit Anmeldung, Koppeln, Player-Gateway (Manifest und Dateien für die Player), Medien, Playlists, Zeitplänen und Hintergrundaufträgen. Sicherung folgt. Player: `os-image/README.md`.

## Voraussetzungen

- Docker mit Compose v2
- `openssl` (zum Erzeugen der Secrets)

## Erster Start (lokal)

```sh
cd deploy
./secrets-erzeugen.sh          # legt die Passwörter und den App-Schlüssel in deploy/secrets/ an
cp .env.example .env           # anpassen; für lokal reicht PUBLIC_URL=http://localhost
docker compose up -d --build
```

Danach ist die Verwaltung unter `http://localhost` erreichbar. Der Zustand steht unter `http://localhost/healthz`.

Was beim ersten Start passiert:

1. **db** legt die Datenbank `signage` mit dem Eigentümer `signage_owner` an und führt `db/init/01-rollen.sh` aus: Anmelde-Rollen `signage_app` (Server, Mitglied von `signage_rw`), `signage_gw` (Gateway) und `signage_wk` (Worker, Mitglied von `signage_jobs`), Passwörter aus den Secrets.
2. **worker** meldet sich als Eigentümer an, wendet alle offenen Migrationen an (`apps/server/migrations`) und richtet das Schema der Warteschlange (pg-boss) ein. Danach arbeitet er als `signage_wk`: Medien umrechnen, Manifeste bauen und signieren, aufräumen (Spec 15.3).
3. **server** meldet sich als `signage_app` an. Diese Rolle unterliegt der Row Level Security.

Server und Worker teilen sich das Volume `medien` (Uploads und umgerechnete Fassungen, nach SHA-256). Das Gateway hängt es nur lesend ein und liefert daraus die Dateien an die Player.

## Secrets

| Secret | Inhalt | Verwendet von |
|---|---|---|
| `db_owner_password` | Passwort des Datenbank-Eigentümers | db, worker |
| `db_app_password` | Passwort der Anwendung | db (Einrichtung), server |
| `settings_key` | App-Schlüssel (32 Byte, base64), verschlüsselt z. B. TOTP-Geheimnisse in der Datenbank. Verlust = alle Authenticator-Apps neu einrichten | server |
| `oidc_client_secret` | Client-Secret der App beim Identity Provider (von Hand eintragen) | server |
| `db_gateway_password` | Passwort der Gateway-Rolle (nur Funktionen `gateway_*`) | db (Einrichtung), gateway |
| `ca_intermediate_key` | Schlüssel der Zwischen-CA; signiert die Gerätezertifikate. Leer = Koppeln aus | server |
| `gateway_tls_key` | TLS-Schlüssel des Gateways | gateway |
| `db_worker_password` | Passwort der Worker-Rolle `signage_wk` | db (Einrichtung), worker |
| `manifest_signatur_key` | Schlüssel der Manifest-Signatur (aus `ca manifest`). Leer = keine Manifeste | worker |

- Die Dateien liegen in `deploy/secrets/` (steht in `.gitignore`) und gehören zusätzlich in den Passwort-Tresor.
- `db_app_password` wird nur beim **ersten** Start der Datenbank gesetzt. Zum Wechseln: `ALTER ROLE signage_app PASSWORD '…'` als Eigentümer, dann das Secret ändern und den Server neu starten.

## Umgebungsvariablen (`deploy/.env`)

| Variable | Bedeutung | Vorgabe |
|---|---|---|
| `PUBLIC_URL` | Öffentliche Adresse der Verwaltung (wird zu `ORIGIN`) | `http://localhost` |
| `BIND` | Adresse, an die der Server-Port gebunden wird | `127.0.0.1` |
| `PORT` | Port auf dem Host | `80` |
| `IMAGE` | Fertiges Image aus der Container-Registry | lokal bauen |
| `OIDC_ISSUER` | Aussteller des Identity Providers (https); leer = nur lokale Konten | – |
| `OIDC_CLIENT_ID` | Client-ID der App beim Identity Provider | – |
| `OIDC_GROUPS_CLAIM` | Claim mit den Gruppen im ID-Token | `groups` |
| `OIDC_VERWALTUNG_GRUPPE` | Gruppe, die immer die Rolle Verwaltung (IT) ergibt | – |
| `ADDRESS_HEADER`, `XFF_DEPTH` | Client-Adresse hinter dem Reverse Proxy (Protokoll, Ratenbegrenzung) | – / `1` |
| `GATEWAY_URL` | Adresse, mit der sich die Player verbinden (`wss://…:8443/v1/verbinden`) | `wss://localhost:8443/v1/verbinden` |
| `GATEWAY_BIND`, `GATEWAY_PORT` | Adresse und Port des Gateways auf dem Host | `0.0.0.0` / `8443` |
| `MEDIEN_MAX_BILD_MB`, `MEDIEN_MAX_VIDEO_MB` | Größte Datei beim Upload | `50` / `2048` |
| `RATE_LIMIT_UPLOAD` | Uploads je Person und 15 Minuten | `120` |

## Anmeldung einrichten

1. Beim Identity Provider eine App (OIDC, vertraulicher Client) anlegen. Weiterleitungsadresse: `https://signage.example.com/anmelden/sso/rueckruf` (mit eurer `PUBLIC_URL`). Scopes `openid profile email`. Die Gruppen der Person müssen im ID-Token stehen (Claim wie `OIDC_GROUPS_CLAIM`), am besten nur die der App zugewiesenen Gruppen.
2. Client-ID und Aussteller in `deploy/.env`, das Client-Secret in `deploy/secrets/oidc_client_secret`.
3. `OIDC_VERWALTUNG_GRUPPE` auf die Gruppe der IT setzen. Wer in dieser Gruppe ist, hat nach der ersten Anmeldung die Rolle Verwaltung und legt unter **Verwaltung › SSO-Gruppen** die übrigen Zuordnungen an.
4. Lokale Konten (Bereich C, externe Partner) unter **Verwaltung › Einladungen**: Der Link wird einmal angezeigt und ist 7 Tage gültig.

## Koppeln einrichten (eigene CA und Gateway)

Einmalig, **auf einem vertrauenswürdigen Rechner** (nicht auf dem Server). Das Werkzeug liegt im Repository (`pnpm --filter @infobildschirme/server ca …`) und im Image (`node build-dienste/ca-cli.js …`).

```sh
# 1. Wurzel-CA (10 Jahre). Den Schlüssel danach verschlüsselt und offline im Passwort-Tresor ablegen und hier löschen.
node apps/server/src/ca-cli.ts wurzel ./ca-einrichtung
# 2. Zwischen-CA (3 Jahre)
node apps/server/src/ca-cli.ts zwischen ./ca-einrichtung/wurzel.key.pem ./ca-einrichtung/wurzel.crt.pem ./ca-einrichtung
# 3. Gateway-Zertifikat (397 Tage) für den Hostnamen, unter dem die Player das Gateway erreichen
node apps/server/src/ca-cli.ts gateway ./ca-einrichtung/zwischen.key.pem ./ca-einrichtung/zwischen.crt.pem ./ca-einrichtung gateway.signage.example.com
# 4. Zertifikat für die Signatur der Manifeste (397 Tage)
node apps/server/src/ca-cli.ts manifest ./ca-einrichtung/zwischen.key.pem ./ca-einrichtung/zwischen.crt.pem ./ca-einrichtung
```

Danach auf dem Server:

| Datei | Ziel |
|---|---|
| `wurzel.crt.pem`, `zwischen.crt.pem`, `gateway.crt.pem` | `deploy/ca/` (öffentlich, steht in `.gitignore`) |
| `zwischen.key.pem` | Inhalt nach `deploy/secrets/ca_intermediate_key`, zusätzlich in den Passwort-Tresor |
| `gateway.key.pem` | Inhalt nach `deploy/secrets/gateway_tls_key` |
| `manifest.crt.pem` (mit Zwischen-CA) | `deploy/ca/` |
| `manifest.key.pem` | Inhalt nach `deploy/secrets/manifest_signatur_key` |
| `wurzel.key.pem` | **nicht** auf den Server – nur offline im Passwort-Tresor |

`GATEWAY_URL` in `deploy/.env` auf `wss://gateway.signage.example.com:8443/v1/verbinden` setzen, Port 8443 in der Firewall öffnen (oder am Proxy als reine TCP-Weiterleitung, ohne TLS-Ende) und starten:

```sh
docker compose --profile gateway up -d
```

Das Gateway-Zertifikat rechtzeitig vor Ablauf (397 Tage) mit Schritt 3 erneuern und das Gateway neu starten, ebenso das Manifest-Zertifikat mit Schritt 4 und den Worker. Die Zwischen-CA 6 Monate vor Ablauf ersetzen (Spec 3.2).

**Bestehende Datenbank (vor Phase 4 eingerichtet):** Die Worker-Rolle legt das Init-Skript nur beim ersten Start an. Einmalig als Eigentümer nachholen, dann das Passwort in `deploy/secrets/db_worker_password` eintragen:

```sql
CREATE ROLE signage_wk LOGIN PASSWORD '…';
GRANT signage_jobs TO signage_wk;
GRANT CONNECT ON DATABASE signage TO signage_wk;
```

## Fertiges Image aus der Container-Registry

Der Workflow `.github/workflows/image.yml` baut das Image bei jedem Versions-Tag und bei jedem Merge in `main` und legt es in der Container-Registry von GitHub ab:

| Stand im Repository | Image |
|---|---|
| Tag `v0.1.0` | `ghcr.io/extrempro/infobildschirme:0.1.0` und `:0.1` |
| Merge in `main` | `ghcr.io/extrempro/infobildschirme:main` und `:sha-<commit>` |

Im Image stecken keine Geheimnisse; die kommen weiter als Docker-Secrets dazu. In `deploy/.env`:

```sh
IMAGE=ghcr.io/extrempro/infobildschirme:0.1.0
```

Ist das Paket auf GitHub privat, meldet sich der Server einmal an – mit einem Token, das nur Pakete lesen darf (klassisch mit `read:packages`):

```sh
docker login ghcr.io -u <GitHub-Konto>
```

Für einen schon vorhandenen Tag lässt sich das Image unter **Actions → Container-Image → Run workflow** mit der Version (z. B. `v0.1.0`) nachbauen.

## Aktualisieren

```sh
docker compose pull            # mit IMAGE aus der Registry; ohne IMAGE: docker compose build
docker compose up -d
```

Der Worker wendet neue Migrationen beim Start an; der Server startet parallel. Eine Migration hält eine Sperre, mehrfache Starts sind unkritisch.

## Sicherung und Wiederherstellung

Folgt mit Etappe 3 (Spec 12.2): täglicher Lauf im Worker, verschlüsselt, Kopie außer Haus, Zurückspielen per Kommando bei angehaltener App. Zu sichern sind die Datenbank **und** das Volume `medien`.

## Lokale Entwicklung ohne Container für den Server

```sh
docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.dev.yml up -d db
cp .env.example .env   # im Repository-Wurzelverzeichnis; Passwörter aus deploy/secrets eintragen
pnpm install
pnpm --filter @infobildschirme/server worker   # Migrationen, Umrechnen, Manifeste (eigenes Terminal)
pnpm dev
```

Server und Worker teilen sich in der Entwicklung den Ordner aus `MEDIEN_PFAD` (Vorgabe `apps/server/data/medien`). Für Videos braucht der Worker `ffmpeg` und `ffprobe` im Pfad.

Für `pnpm test:db` braucht es `TEST_DATABASE_ADMIN_URL` mit einer Rolle, die Datenbanken und Rollen anlegen darf. Jeder Testlauf legt eine eigene Datenbank an und löscht sie danach.
