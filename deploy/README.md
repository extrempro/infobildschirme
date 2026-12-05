# Inbetriebnahme

Server, Worker, Gateway und Datenbank laufen mit Docker Compose. Vor dem Server steht ein Reverse Proxy mit öffentlich gültigem Zertifikat (ACME), der auf den Server-Port weiterleitet (Spec 15.2).

> **Stand:** Version 0.1.0 (Etappe 1) – Verwaltung mit Anmeldung, Koppeln, Player-Gateway, Medien, Playlists, Zeitplänen und Hintergrundaufträgen. Sicherung folgt mit Etappe 3. Player: `os-image/README.md`.

## Überblick

| Dienst | Aufgabe | Datenbank-Rolle |
|---|---|---|
| `db` | PostgreSQL 19 | – |
| `worker` | Migrationen beim Start (als Eigentümer), danach Hintergrundaufträge: Medien umrechnen, Manifeste bauen und signieren, aufräumen | `signage_owner`, dann `signage_wk` |
| `server` | Verwaltung (Web-Oberfläche) und Kopplungs-Schnittstelle für die Player | `signage_app` (unterliegt der Row Level Security) |
| `gateway` | Verbindung der Player (mTLS, eigener Port 8443), liefert Manifest und Dateien | `signage_gw` (nur Funktionen `gateway_*`) |

Server, Worker und Gateway nutzen **dasselbe Image** mit unterschiedlichem Startbefehl. Volumes: `db` (Datenbank) und `medien` (Uploads und umgerechnete Fassungen nach SHA-256; das Gateway hängt es nur lesend ein).

## Voraussetzungen

- Linux-Server mit Docker und Compose v2
- `openssl` (zum Erzeugen der Secrets)
- Reverse Proxy mit Zertifikat für die Adresse der Verwaltung, z. B. `signage.example.com`
- ein Hostname für das Gateway, z. B. `gateway.signage.example.com`, Port 8443 von den Playern erreichbar
- für die Anmeldung mit Firmenkonto: eine App beim Identity Provider (Abschnitt „Anmeldung einrichten“)

## Einrichtung Schritt für Schritt

### 1. Dateien auf den Server

```sh
git clone https://github.com/extrempro/infobildschirme.git
cd infobildschirme/deploy
```

Auf dem Server wird nur dieser Ordner gebraucht (Compose-Datei, `db/init/`, Skript für die Secrets); gebaut wird nichts.

### 2. Secrets erzeugen

```sh
./secrets-erzeugen.sh
```

Das Skript legt in `deploy/secrets/` zufällige Passwörter für alle Datenbank-Rollen und den App-Schlüssel an, dazu leere Dateien für die Secrets, die du von Hand füllst (Tabelle „Secrets“). Alles in `secrets/` gehört zusätzlich in den Passwort-Tresor.

> **Vor dem ersten Start:** Die Datenbank legt ihre Anmelde-Rollen (`signage_app`, `signage_gw`, `signage_wk`) nur beim **allerersten** Start an, mit den Passwörtern aus `secrets/`. Deshalb immer zuerst die Secrets erzeugen, dann starten. Wer nach einem Fehlversuch neu anfangen will: `docker compose down -v` löscht die Volumes (Datenbank **und** Medien), danach läuft die Einrichtung wieder vollständig.

### 3. Einstellungen in `.env`

```sh
cp .env.example .env
```

Mindestens anpassen:

```sh
PUBLIC_URL=https://signage.example.com
IMAGE=ghcr.io/extrempro/infobildschirme:0.1.0
GATEWAY_URL=wss://gateway.signage.example.com:8443/v1/verbinden
OIDC_ISSUER=…               # siehe „Anmeldung einrichten“
OIDC_CLIENT_ID=…
OIDC_VERWALTUNG_GRUPPE=…
ADDRESS_HEADER=X-Forwarded-For
```

Alle Variablen: Abschnitt „Umgebungsvariablen“.

### 4. Anmeldung und Zertifikate

- Firmenkonto: Abschnitt **„Anmeldung einrichten“**, Client-Secret nach `secrets/oidc_client_secret`.
- Eigene CA mit Gateway- und Manifest-Zertifikat: Abschnitt **„Eigene CA und Zertifikate“**. Dateien nach `ca/` und `secrets/`.

Beides lässt sich auch später nachholen (Secret eintragen, betroffenen Dienst neu starten). Bis dahin gilt: ohne `ca_intermediate_key` ist Koppeln aus, ohne `manifest_signatur_key` baut der Worker keine Manifeste – Player bekommen dann keine Inhalte.

### 5. Image holen und starten

```sh
docker login ghcr.io -u <GitHub-Konto>   # nur, solange das Paket auf GitHub privat ist
docker compose pull
docker compose up -d
docker compose --profile gateway up -d
```

Für `docker login` reicht ein Token, das nur Pakete lesen darf (klassisch: `read:packages`). **Kein `--build`**, wenn `IMAGE` gesetzt ist – das würde lokal bauen und den Namen überschreiben.

### 6. Prüfen

```sh
docker compose ps                      # alle Dienste „running“
docker compose logs worker | tail      # „Migrationen angewendet …“, „Worker bereit“
curl -s http://127.0.0.1/healthz       # {"status":"ok","datenbank":"ok"}
```

Dann im Browser `https://signage.example.com` öffnen und mit einem Konto aus `OIDC_VERWALTUNG_GRUPPE` anmelden. Wer dort Mitglied ist, hat die Rolle Verwaltung und legt Standorte, Gruppen und die weiteren SSO-Zuordnungen an.

## Secrets

| Secret | Inhalt | Erzeugt | Verwendet von |
|---|---|---|---|
| `db_owner_password` | Passwort des Datenbank-Eigentümers | Skript | db, worker |
| `db_app_password` | Passwort der Anwendung | Skript | db (Einrichtung), server |
| `db_gateway_password` | Passwort der Gateway-Rolle | Skript | db (Einrichtung), gateway |
| `db_worker_password` | Passwort der Worker-Rolle `signage_wk` | Skript | db (Einrichtung), worker |
| `settings_key` | App-Schlüssel (32 Byte, base64), verschlüsselt z. B. TOTP-Geheimnisse. Verlust = alle Authenticator-Apps neu einrichten | Skript | server |
| `oidc_client_secret` | Client-Secret der App beim Identity Provider | von Hand | server |
| `ca_intermediate_key` | Schlüssel der Zwischen-CA; signiert die Gerätezertifikate. Leer = Koppeln aus | von Hand | server |
| `gateway_tls_key` | TLS-Schlüssel des Gateways | von Hand | gateway |
| `manifest_signatur_key` | Schlüssel der Manifest-Signatur. Leer = keine Manifeste | von Hand | worker |

- `deploy/secrets/` und `deploy/ca/` stehen in `.gitignore`.
- Die Datenbank-Passwörter werden nur beim **ersten** Start der Datenbank gesetzt. Zum Wechseln: `ALTER ROLE <rolle> PASSWORD '…'` als Eigentümer, dann das Secret ändern und den Dienst neu starten.

## Umgebungsvariablen (`deploy/.env`)

| Variable | Bedeutung | Vorgabe |
|---|---|---|
| `PUBLIC_URL` | Öffentliche Adresse der Verwaltung (wird zu `ORIGIN`) | `http://localhost` |
| `IMAGE` | Image aus der Container-Registry, z. B. `ghcr.io/extrempro/infobildschirme:0.1.0` | lokal bauen |
| `BIND`, `PORT` | Adresse und Port, an die der Server auf dem Host gebunden wird | `127.0.0.1` / `80` |
| `OIDC_ISSUER` | Aussteller des Identity Providers (https); leer = nur lokale Konten | – |
| `OIDC_CLIENT_ID` | Client-ID der App beim Identity Provider | – |
| `OIDC_GROUPS_CLAIM` | Claim mit den Gruppen im ID-Token | `groups` |
| `OIDC_VERWALTUNG_GRUPPE` | Gruppe, die immer die Rolle Verwaltung (IT) ergibt | – |
| `ADDRESS_HEADER`, `XFF_DEPTH` | Client-Adresse hinter dem Reverse Proxy (Protokoll, Ratenbegrenzung) | – / `1` |
| `GATEWAY_URL` | Adresse, mit der sich die Player verbinden | `wss://localhost:8443/v1/verbinden` |
| `GATEWAY_BIND`, `GATEWAY_PORT` | Adresse und Port des Gateways auf dem Host | `0.0.0.0` / `8443` |
| `MEDIEN_MAX_BILD_MB`, `MEDIEN_MAX_VIDEO_MB` | Größte Datei beim Upload | `50` / `2048` |
| `RATE_LIMIT_UPLOAD` | Uploads je Person und 15 Minuten | `120` |

## Anmeldung einrichten

1. Beim Identity Provider eine App (OIDC, vertraulicher Client) anlegen. Weiterleitungsadresse: `https://signage.example.com/anmelden/sso/rueckruf` (mit eurer `PUBLIC_URL`). Scopes `openid profile email`. Die Gruppen der Person müssen im ID-Token stehen (Claim wie `OIDC_GROUPS_CLAIM`), am besten nur die der App zugewiesenen Gruppen.
2. Client-ID und Aussteller in `deploy/.env`, das Client-Secret in `deploy/secrets/oidc_client_secret`.
3. `OIDC_VERWALTUNG_GRUPPE` auf die Gruppe der IT setzen. Wer in dieser Gruppe ist, hat nach der ersten Anmeldung die Rolle Verwaltung und legt unter **Verwaltung › SSO-Gruppen** die übrigen Zuordnungen an.
4. Lokale Konten (Bereich C, externe Partner) unter **Verwaltung › Einladungen**: Der Link wird einmal angezeigt und ist 7 Tage gültig.

## Eigene CA und Zertifikate

Einmalig, **auf einem vertrauenswürdigen Rechner** (nicht auf dem Server). Das Werkzeug steckt im Image; es braucht nur Docker:

```sh
mkdir ca-einrichtung && chmod 700 ca-einrichtung
ca() { docker run --rm --user "$(id -u):$(id -g)" -v "$PWD/ca-einrichtung:/ca" \
  ghcr.io/extrempro/infobildschirme:0.1.0 node build-dienste/ca-cli.js "$@"; }

# 1. Wurzel-CA (10 Jahre). Den Schlüssel danach verschlüsselt und offline im Passwort-Tresor ablegen und hier löschen.
ca wurzel /ca
# 2. Zwischen-CA (3 Jahre)
ca zwischen /ca/wurzel.key.pem /ca/wurzel.crt.pem /ca
# 3. Gateway-Zertifikat (397 Tage) für den Hostnamen, unter dem die Player das Gateway erreichen
ca gateway /ca/zwischen.key.pem /ca/zwischen.crt.pem /ca gateway.signage.example.com
# 4. Zertifikat für die Signatur der Manifeste (397 Tage)
ca manifest /ca/zwischen.key.pem /ca/zwischen.crt.pem /ca
```

Mit einem Checkout des Repositorys geht dasselbe ohne Docker: `node apps/server/src/ca-cli.ts …` (Node 24, nach `pnpm install`). Das Werkzeug überschreibt nie vorhandene Dateien.

Danach auf den Server:

| Datei | Ziel |
|---|---|
| `wurzel.crt.pem`, `zwischen.crt.pem`, `gateway.crt.pem`, `manifest.crt.pem` | `deploy/ca/` (öffentlich) |
| `zwischen.key.pem` | Inhalt nach `deploy/secrets/ca_intermediate_key`, zusätzlich in den Passwort-Tresor |
| `gateway.key.pem` | Inhalt nach `deploy/secrets/gateway_tls_key` |
| `manifest.key.pem` | Inhalt nach `deploy/secrets/manifest_signatur_key` |
| `wurzel.key.pem` | **nicht** auf den Server – nur offline im Passwort-Tresor |

## Netz: Reverse Proxy und Gateway

- **Verwaltung:** Der Server hört standardmäßig nur auf `127.0.0.1:80` (`BIND`, `PORT`). Der Reverse Proxy terminiert TLS und leitet dorthin weiter; er setzt `X-Forwarded-For` (passend zu `ADDRESS_HEADER`). Uploads bis 2 GB müssen durch den Proxy passen (Größengrenze und Zeitlimits für den Upload-Pfad `/inhalte/medien/hochladen`).
- **Gateway:** Die Player weisen sich beim Gateway mit ihrem Zertifikat aus (mTLS). TLS muss deshalb **am Gateway enden**, nicht am Proxy. Ein Proxy im HTTP-Modus (TLS-Ende, Weiterleitung per HTTP) funktioniert hier nicht. Möglich sind:
  - **Port direkt öffnen:** 8443 in der Firewall freigeben (`GATEWAY_BIND`, `GATEWAY_PORT`).
  - **Proxy auf Schicht 4:** TLS-Passthrough mit SNI-Weiterleitung oder reine TCP-Weiterleitung auf `GATEWAY_PORT`. Für das Gateway einen eigenen Hostnamen verwenden, z. B. `gateway.signage.example.com`. Am Proxy für diesen Dienst **kein PROXY-Protokoll**, **keine Anmeldung** (SSO, PIN) und keine HTTP-Prüfungen einschalten – das Gateway versteht nur reines TLS.
  - In beiden Fällen gilt: Der Hostname im Gateway-Zertifikat (`ca gateway …`) und in `GATEWAY_URL` müssen gleich sein. Ohne Portangabe nutzen die Player 443, z. B. `wss://gateway.signage.example.com/v1/verbinden`.
- Die Player verbinden sich nur von sich aus (zur Verwaltung für die Kopplung, zum Gateway, zu den Debian-Spiegeln); eingehend braucht ein Player nur SSH aus dem VPN-Netz der IT.

## Images aus der Container-Registry

Der Workflow `.github/workflows/image.yml` baut das Image und legt es in der Container-Registry von GitHub ab:

| Stand im Repository | Image |
|---|---|
| Versions-Tag, z. B. `v0.1.0` | `ghcr.io/extrempro/infobildschirme:0.1.0` und `:0.1` |
| Merge in `main` | `ghcr.io/extrempro/infobildschirme:main` und `:sha-<commit>` |

Für den Betrieb immer eine Version eintragen, nicht `main`. Im Image stecken keine Geheimnisse. Ein Image zu einem vorhandenen Tag lässt sich unter **Actions → Container-Image → Run workflow** nachbauen.

## Aktualisieren

`IMAGE` in `deploy/.env` auf die neue Version setzen (siehe `CHANGELOG.md`), dann:

```sh
docker compose pull
docker compose up -d
docker compose --profile gateway up -d
```

Der Worker wendet neue Migrationen beim Start an; der Server startet parallel. Eine Migration hält eine Sperre, mehrfache Starts sind unkritisch.

### Ältere Installation (Datenbank vor Version 0.1.0 eingerichtet)

Nur wenn die Datenbank schon mit einem Entwicklungsstand **vor** Etappe 1, Phase 4 angelegt wurde: Dort fehlt die Worker-Rolle, weil die Datenbank ihre Rollen nur beim ersten Start anlegt. Einmalig als Eigentümer nachholen und dasselbe Passwort in `deploy/secrets/db_worker_password` eintragen:

```sql
CREATE ROLE signage_wk LOGIN PASSWORD '…';
GRANT signage_jobs TO signage_wk;
GRANT CONNECT ON DATABASE signage TO signage_wk;
```

Bei einer neuen Installation ist das nicht nötig.

## Zertifikate erneuern

- **Gateway** (397 Tage): Schritt 3 aus „Eigene CA und Zertifikate“ wiederholen (alte Dateien vorher umbenennen), Dateien austauschen, `docker compose --profile gateway up -d --force-recreate gateway`.
- **Manifest-Signatur** (397 Tage): Schritt 4, Dateien austauschen, Worker neu starten. Der Worker signiert danach alle Manifeste neu.
- **Zwischen-CA** (3 Jahre): 6 Monate vor Ablauf ersetzen (Spec 3.2); danach Gateway- und Manifest-Zertifikat neu ausstellen.

## Sicherung und Wiederherstellung

Folgt mit Etappe 3 (Spec 12.2): täglicher Lauf im Worker, verschlüsselt, Kopie außer Haus, Zurückspielen per Kommando bei angehaltener App. Bis dahin von Hand sichern: die Datenbank **und** das Volume `medien`, dazu `deploy/secrets/`, `deploy/ca/` und `deploy/.env`.

## Lokal ausprobieren (ohne Registry)

```sh
cd deploy
./secrets-erzeugen.sh
cp .env.example .env           # PUBLIC_URL=http://localhost, IMAGE nicht setzen
docker compose up -d --build   # baut das Image aus dem Repository
```

Die Verwaltung ist dann unter `http://localhost` erreichbar. Ohne OIDC gibt es nur lokale Konten; das erste Konto mit der Rolle Verwaltung kommt über `OIDC_VERWALTUNG_GRUPPE` – lokal also am besten mit einem Test-Identity-Provider.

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
