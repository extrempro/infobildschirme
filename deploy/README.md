# Inbetriebnahme

Server, Worker, Gateway und Datenbank laufen mit Docker Compose. Vor dem Server steht ein Reverse Proxy mit öffentlich gültigem Zertifikat (ACME), der auf den Server-Port weiterleitet (Spec 15.2).

> **Stand:** Version 0.140.0 (Etappen 1 bis 3) – Verwaltung mit Anmeldung, Koppeln, Player-Gateway, Medien, Playlists, Vorlagen, Kampagnen, Zeitplänen, Notfall, Updates und Hintergrundaufträgen. Datensicherung im Worker. Player: `os-image/README.md`.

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
IMAGE=ghcr.io/extrempro/infobildschirme:0.140.0
GATEWAY_URL=wss://gateway.signage.example.com:8443/v1/verbinden
OIDC_ISSUER=…               # siehe „Anmeldung einrichten“
OIDC_CLIENT_ID=…
OIDC_VERWALTUNG_GRUPPE=…
ADDRESS_HEADER=X-Forwarded-For
```

Alle Variablen: Abschnitt „Umgebungsvariablen“.

### 4. Anmeldung und Zertifikate

- Firmenkonto: Abschnitt **„Anmeldung einrichten“**, Client-Secret nach `secrets/oidc_client_secret`.
- Eigene CA (Wurzel und Zwischen-CA): Abschnitt **„Eigene CA und Zertifikate“**. Dateien nach `ca/` und `secrets/`. Gateway- und Manifest-Zertifikat stellt der Worker danach selbst aus.

Beides lässt sich auch später nachholen (Secret eintragen, Dienste neu starten). Bis dahin gilt: ohne `ca_intermediate_key` ist Koppeln aus, der Worker baut keine Manifeste und das Gateway startet nicht.

### 5. Image holen und starten

```sh
docker compose pull
docker compose up -d
docker compose --profile gateway up -d
```

Das Image ist öffentlich, eine Anmeldung bei der Registry ist nicht nötig. **Kein `--build`**, wenn `IMAGE` gesetzt ist – das würde lokal bauen und den Namen überschreiben.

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
| `ca_intermediate_key` | Schlüssel der Zwischen-CA; signiert Geräte-, Gateway- und Manifest-Zertifikate. Leer = Koppeln aus, keine Manifeste | von Hand | server, worker |
| `backup_key` | Passphrase der Datensicherung (GnuPG, AES-256). **Ohne sie lässt sich keine Sicherung zurückspielen** – getrennt vom Server im Passwort-Tresor. Leer = keine Sicherung | Skript | worker |
| `backup_s3_access_key`, `backup_s3_secret_key` | Zugang zum Object Storage für die Kopie außer Haus | von Hand | worker |
| `bau_token` | Token des Bau-Dienstes (siehe „Bau-Dienst“). Leer = Bau aus der Verwaltung aus | von Hand | server, bau |
| `datenquellen/<name>` | Tokens weiterer Datenquellen (z. B. API-Token von Zabbix), eine Datei je Token; der Name steht in Verwaltung › Datenquellen. Eigenes Verzeichnis, eingebunden nach `/run/datenquellen` (nicht `/run/secrets`) | von Hand | worker |

- `deploy/secrets/` und `deploy/ca/` stehen in `.gitignore`.
- Die Datenbank-Passwörter werden nur beim **ersten** Start der Datenbank gesetzt. Zum Wechseln: `ALTER ROLE <rolle> PASSWORD '…'` als Eigentümer, dann das Secret ändern und den Dienst neu starten.

## Umgebungsvariablen (`deploy/.env`)

| Variable | Bedeutung | Vorgabe |
|---|---|---|
| `PUBLIC_URL` | Öffentliche Adresse der Verwaltung (wird zu `ORIGIN`) | `http://localhost` |
| `IMAGE` | Image aus der Container-Registry, z. B. `ghcr.io/extrempro/infobildschirme:0.140.0` oder `:latest` (siehe Tags) | lokal bauen |
| `BIND`, `PORT` | Adresse und Port, an die der Server auf dem Host gebunden wird | `127.0.0.1` / `80` |
| `OIDC_ISSUER` | Aussteller des Identity Providers (https); leer = nur lokale Konten | – |
| `OIDC_CLIENT_ID` | Client-ID der App beim Identity Provider | – |
| `OIDC_GROUPS_CLAIM` | Claim mit den Gruppen im ID-Token | `groups` |
| `OIDC_VERWALTUNG_GRUPPE` | Gruppe, die immer die Rolle Verwaltung (IT) ergibt | – |
| `ADDRESS_HEADER`, `XFF_DEPTH` | Client-Adresse hinter dem Reverse Proxy (Protokoll, Ratenbegrenzung) | – / `1` |
| `SPIELPLAN_URL` | Startwert für die Adresse der Spielplan-API (JSON, ohne Anmeldung), solange in der Verwaltung („Datenquelle“) keine eingetragen ist. Nur der Worker ruft sie ab, alle 5 Minuten; er braucht dafür Zugriff nach außen | leer |
| `GATEWAY_URL` | Adresse, mit der sich die Player verbinden; ihr Hostname kommt ins Gateway-Zertifikat | `wss://localhost:8443/v1/verbinden` |
| `GATEWAY_BIND`, `GATEWAY_PORT` | Adresse und Port des Gateways auf dem Host | `0.0.0.0` / `8443` |
| `MEDIEN_MAX_BILD_MB`, `MEDIEN_MAX_VIDEO_MB` | Größte Datei beim Upload | `50` / `2048` |
| `RATE_LIMIT_KOPPLUNGSCODE` | Code-Eingaben je Person und 15 Minuten, je für Koppeln und für Gerät tauschen | `20` |
| `RATE_LIMIT_UPLOAD` | Uploads je Person und 15 Minuten | `120` |
| `UPDATE_MAX_MB` | Größte Update-Datei für die Player (Verwaltung › Updates), MB | `4096` |
| `BACKUP_S3_ENDPOINT` | Object Storage (S3-kompatibel, https) für die Kopie außer Haus, z. B. `https://s3.example.com` (ohne Bucket); leer = nur lokal | leer |
| `BACKUP_S3_BUCKET`, `BACKUP_S3_REGION`, `BACKUP_S3_PRAEFIX` | Bucket, Region (Vorgabe `us-east-1`; bei vielen Hostern der Standort aus der Adresse des Endpunkts) und Präfix der Schlüssel | – |
| `BACKUP_S3_ADRESSIERUNG` | `virtuell` = `<bucket>.<endpoint>/<datei>` (so beschreiben es manche Hoster), sonst Pfad-Stil `<endpoint>/<bucket>/<datei>` | Pfad-Stil |
| `METRICS_TOKEN` | Token für `/metrics` (Prometheus, `Authorization: Bearer …`); leer = aus | leer |
| `BAU_IMAGE` | Image des Bau-Dienstes, **gleiche Version wie `IMAGE`**, z. B. `ghcr.io/extrempro/infobildschirme-bau:<Version>` | lokal bauen |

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
  ghcr.io/extrempro/infobildschirme:0.140.0 node build-dienste/ca-cli.js "$@"; }

# 1. Wurzel-CA (10 Jahre). Den Schlüssel danach verschlüsselt und offline im Passwort-Tresor ablegen und hier löschen.
ca wurzel /ca
# 2. Zwischen-CA (3 Jahre)
ca zwischen /ca/wurzel.key.pem /ca/wurzel.crt.pem /ca
```

Mit einem Checkout des Repositorys geht dasselbe ohne Docker: `node apps/server/src/ca-cli.ts …` (Node 24, nach `pnpm install`). Das Werkzeug überschreibt nie vorhandene Dateien.

Danach auf den Server:

| Datei | Ziel |
|---|---|
| `wurzel.crt.pem`, `zwischen.crt.pem` | `deploy/ca/` (öffentlich) |
| `zwischen.key.pem` | Inhalt nach `deploy/secrets/ca_intermediate_key`, zusätzlich in den Passwort-Tresor |
| `wurzel.key.pem` | **nicht** auf den Server – nur offline im Passwort-Tresor |

## Netz: Reverse Proxy und Gateway

- **Verwaltung:** Der Server hört standardmäßig nur auf `127.0.0.1:80` (`BIND`, `PORT`). Der Reverse Proxy terminiert TLS und leitet dorthin weiter; er setzt `X-Forwarded-For` (passend zu `ADDRESS_HEADER`). Uploads bis 2 GB müssen durch den Proxy passen (Größengrenze und Zeitlimits für den Upload-Pfad `/inhalte/medien/hochladen`).
- **Gateway:** Die Player weisen sich beim Gateway mit ihrem Zertifikat aus (mTLS). TLS muss deshalb **am Gateway enden**, nicht am Proxy. Ein Proxy im HTTP-Modus (TLS-Ende, Weiterleitung per HTTP) funktioniert hier nicht. Möglich sind:
  - **Port direkt öffnen:** 8443 in der Firewall freigeben (`GATEWAY_BIND`, `GATEWAY_PORT`).
  - **Proxy auf Schicht 4:** TLS-Passthrough mit SNI-Weiterleitung oder reine TCP-Weiterleitung auf `GATEWAY_PORT`. Für das Gateway einen eigenen Hostnamen verwenden, z. B. `gateway.signage.example.com`. Am Proxy für diesen Dienst **kein PROXY-Protokoll**, **keine Anmeldung** (SSO, PIN) und keine HTTP-Prüfungen einschalten – das Gateway versteht nur reines TLS.
  - In beiden Fällen gilt: `GATEWAY_URL` nennt genau diesen Hostnamen; der Worker stellt das Gateway-Zertifikat dafür aus. Ohne Portangabe nutzen die Player 443, z. B. `wss://gateway.signage.example.com/v1/verbinden`.
- Die Player verbinden sich nur von sich aus (zur Verwaltung für die Kopplung, zum Gateway, zu den Debian-Spiegeln); eingehend braucht ein Player nur SSH aus dem VPN-Netz der IT.

## Images aus der Container-Registry

Der Workflow `.github/workflows/image.yml` baut das Image und legt es in der Container-Registry von GitHub ab:

| Stand im Repository | Image |
|---|---|
| Versions-Tag, z. B. `v0.140.0` | `ghcr.io/extrempro/infobildschirme:0.140.0` und `:0.5` |
| Merge in `main` | `ghcr.io/extrempro/infobildschirme:main` und `:sha-<commit>` |

Den Versions-Tag legt `.github/workflows/release.yml` selbst an: Steht nach einem Merge in `main` eine neue Version in `package.json`, entstehen Tag `v<Version>`, ein GitHub-Release mit dem Abschnitt aus `CHANGELOG.md` und das Image dazu. Neue Versionen stehen also unter **Releases** im Repository.

Tags in der Registry:

| Tag | Inhalt | Für |
|---|---|---|
| `0.140.0` | genau diese Version | Produktion (empfohlen) |
| `0.26` | neuester Patch dieser Version | Produktion mit Patches |
| `latest` | neueste veröffentlichte Version | Test/Staging: beim Aktualisieren bleibt die `.env` gleich |
| `main` | neuester Stand von `main`, unveröffentlicht | Entwicklung |

`latest` aktualisiert nicht von selbst; erst `docker compose pull` (bzw. „Pull“/„Redeploy“ in der Container-Verwaltung) holt die neue Version, und beim Start laufen deren Migrationen. Für die Produktion deshalb besser eine feste Version: Mit `latest` spielt jeder Pull – auch ein versehentlicher oder der beim Neuaufsetzen eines Hosts – eine neue Version ein, und zurück geht es nur mit fester Version und meist mit Sicherung. Welche Version läuft, zeigt die Verwaltung unten in der Seitenleiste.

Für den Betrieb nie `main` eintragen. Im Image stecken keine Geheimnisse. Ein Image zu einem vorhandenen Tag lässt sich unter **Actions → Container-Image → Run workflow** nachbauen.

## Aktualisieren

Mit einer Version ändern sich nicht nur die Images, sondern manchmal auch die Dateien in diesem Ordner: Compose-Datei, `db/init/`, `secrets-erzeugen.sh`, neue Secrets. Was dazukommt, steht im `CHANGELOG.md` unter **Betrieb**. Deshalb immer alle Schritte, auch wenn dort nichts steht:

1. **Lesen:** in `CHANGELOG.md` alle Versionen seit der laufenden (Verwaltung, unten in der Seitenleiste), besonders die Abschnitte **Betrieb**.
2. **Sichern:** vor Versionen mit neuen Migrationen eine Datensicherung (siehe „Sicherung und Wiederherstellung“); zurück geht es nur mit ihr.
3. **Dateien holen:** im Ordner des Klons
   ```sh
   git status   # eigene Änderungen an versionierten Dateien? Erst klären, sonst gehen sie verloren
   git pull
   ```
   `.env`, `secrets/`, `ca/` und `bau-lokal/` sind nicht versioniert und bleiben unberührt. Wer die Compose-Datei anpassen muss, legt die Änderungen in eine `docker-compose.override.yml` statt in die Datei selbst.
4. **Secrets ergänzen:** `./secrets-erzeugen.sh` – legt nur an, was fehlt (neue Passwörter, leere Dateien und Ordner für Secrets von Hand), und überschreibt nichts. Danach die Secrets von Hand füllen, die der Abschnitt **Betrieb** nennt.
5. **Version setzen:** `IMAGE` in `deploy/.env` auf die neue Version (bei `latest` entfällt das), `BAU_IMAGE` auf dieselbe, falls der Bau-Dienst läuft.
6. **Starten:**
   ```sh
   docker compose pull
   docker compose up -d
   docker compose --profile gateway up -d
   ```
   `up -d` erstellt Container mit geänderter Compose-Datei neu; ein Neustart (`restart`) übernähme neue Einbindungen und Umgebungsvariablen nicht.
7. **Prüfen:** Version in der Seitenleiste, `docker compose ps` (alle `healthy`), bei neuen Secrets die Funktion dazu (z. B. Verwaltung › Datenquellen › „Jetzt abrufen“).

Der Worker wendet neue Migrationen beim Start an; der Server startet parallel. Eine Migration hält eine Sperre, mehrfache Starts sind unkritisch.

**Neue Ordner vor dem Start anlegen:** Fehlt der Quellordner einer Einbindung, legt Docker ihn beim Start als `root` an – die Dienste laufen aber als Benutzer `node` und können darin nichts lesen. Deshalb Schritt 4 vor Schritt 6. Ist es doch passiert: `sudo chown -R "$(docker compose exec worker id -u | tr -d '\r')" secrets/<ordner>`.

## Updates für die Player

Hochladen, Freigeben in Ringen und den Stand je Bildschirm gibt es unter **Verwaltung › Updates** (nur IT; Image `infobildschirme-update_<Version>.tar` aus `build.sh --update`, Agent-Paket `infobildschirme-agent_<Version>.tar` aus `build.sh --agent`, Grenze `UPDATE_MAX_MB`, Vorgabe 4.096). Ohne Browser geht dasselbe mit `update-cli` im Worker-Container, siehe [`os-image/README.md`](../os-image/README.md#image-update-über-das-gateway-ab-0120). Die Pakete liegen danach im Volume `medien`. Server vor den Playern aktualisieren. Welche Teile eine Version ändert (Server, Agent, Image), steht im `CHANGELOG.md` unter **Betrifft**; nur dafür ist ein Paket nötig. Für Kernel und Bootloader empfiehlt sich etwa einmal im Monat ein neues Image.

### Bau-Dienst: Update und Stick aus der Verwaltung

Statt `build.sh` auf einem eigenen Rechner kann die IT Agent-Paket, Update-Paket und Installations-Stick unter **Verwaltung › Updates › Paket bauen** bauen. Gebaut wird immer die Version des Servers: Der Bau-Dienst bringt den Quellstand seiner Version mit und lehnt einen Auftrag für eine andere Version ab.

1. Lokale Einstellungen wie in [`os-image/README.md`](../os-image/README.md) (`os-image/lokal/`) nach `deploy/bau-lokal/` legen: SSH-Schlüssel, `etc/infobildschirme/update-wurzel.pem`, ggf. VPN und WLAN (`bau.conf`). Der Ordner steht in `.gitignore` und wird nur lesend eingebunden.
2. Token erzeugen: `openssl rand -base64 33 | tr -d '\n/+=' > deploy/secrets/bau_token`.
3. In `.env` `BAU_IMAGE` auf dieselbe Version wie `IMAGE` setzen (Tag `<image>-bau:<Version>`).
4. Starten: `docker compose --profile bau up -d` (Server neu starten, damit er das Token liest).

Ablauf: Die IT wählt Agent-Paket, Update-Paket und/oder Stick und klickt „<Version> bauen“. Der Dienst fragt alle 15 Sekunden nach, baut (etwa 10–20 Minuten, nur das Agent-Paket wenige Minuten; die Seite zeigt das Protokoll) und legt das Ergebnis ins Volume `bau`. Die Pakete gehen wie ein Upload in die Prüfung und stehen danach unter „Versionen“ – **nicht freigegeben**. Der Stick lässt sich 24 Stunden lang herunterladen, nur mit Recht Verwaltung und einer Anmeldung, die höchstens 15 Minuten alt ist; jeder Download steht im Protokoll. Danach löscht der Worker ihn. Ein Bau ohne Rückmeldung endet nach 3 Stunden als Fehler.

**Aufräumen:** Nach jedem Bau – auch nach einem fehlgeschlagenen – leert der Bau-Dienst seinen Arbeitsordner und behält im Volume `bau` nur die Dateien des Auftrags (fehlerhafte Images nicht; das Protokoll steht in der Verwaltung). Die Pakete übernimmt der Server sofort, den Stick löscht er nach 24 Stunden. Der Zwischenspeicher (`bau_cache`) samt heruntergeladenen Paketen wird spätestens nach 7 Tagen neu aufgebaut. In der Datenbank bleiben die letzten 20 Aufträge mit Protokoll; wer wann gebaut hat, steht weiter im Protokoll der Verwaltung. Alte Images des Bau-Dienstes auf dem Host entfernt `docker image prune`.

**Sicherheit:** Der Bau-Dienst läuft `privileged` (mkosi braucht Root-Rechte und Loop-Geräte) und hat damit praktisch Root-Rechte auf dem Host. Er nimmt keine Verbindungen an, holt nur Aufträge mit dem Token und baut nur den Quellstand aus seinem Image – die Verwaltung kann ihm keine Befehle oder Dateien schicken. Wer das auf dem Server nicht möchte, lässt das Profil aus und baut wie bisher mit `build.sh`. Der Stick enthält VPN-Anmelde- und WLAN-Schlüssel: nach dem Ausrollen löschen.

## Zertifikate erneuern

- **Gateway und Manifest-Signatur** erneuert der Worker selbst: Er stellt beide beim ersten Start mit der Zwischen-CA aus und prüft sie täglich um 3:50 Uhr. 30 Tage vor Ablauf, bei geändertem Hostnamen in `GATEWAY_URL` oder nach einem Wechsel der Zwischen-CA stellt er neue aus. Das Gateway übernimmt ein neues Zertifikat innerhalb von 5 Minuten ohne Neustart; der Worker signiert danach alle Manifeste neu. Jede Erneuerung steht im Protokoll. Klappt sie nicht, zeigt die Übersicht der IT ab 14 Tagen vor Ablauf eine Warnung – dann `docker compose logs worker` prüfen.
- Ablage: Volume `zertifikate` (Worker schreibt, Gateway liest). Es gehört nicht in die Sicherung; fehlt es, entsteht beim nächsten Start alles neu.
- **Gerätezertifikate** (1 Jahr) erneuert der Agent ab Etappe 3 selbst (Spec 6.1).

### Zwischen-CA wechseln

Die Zwischen-CA (3 Jahre) braucht den Wurzel-Schlüssel und bleibt deshalb Handarbeit. Die Übersicht warnt 6 Monate vor Ablauf.

1. Wurzel-Schlüssel aus dem Passwort-Tresor holen und auf dem vertrauenswürdigen Rechner eine neue Zwischen-CA ausstellen (Schritt 2 aus „Eigene CA und Zertifikate“, in einem neuen Ordner).
2. `zwischen.crt.pem` nach `deploy/ca/`, den Schlüssel nach `deploy/secrets/ca_intermediate_key`; beides zusätzlich in den Passwort-Tresor, den Wurzel-Schlüssel wieder nur dort.
3. `docker compose up -d --force-recreate` und `docker compose --profile gateway up -d --force-recreate`. Der Worker stellt Gateway- und Manifest-Zertifikat sofort mit der neuen Zwischen-CA aus.

Für Gateway und Manifest ist der Wechsel für die Player unsichtbar, weil sie nur der Wurzel vertrauen. Die Gerätezertifikate gekoppelter Player stammen aber von der alten Zwischen-CA; den Übergang dafür (neue Kette per Update, Spec 3.2) liefert Etappe 3. Bis dahin die Zwischen-CA nicht vorzeitig wechseln.

## Sicherung und Wiederherstellung

Der Worker sichert täglich (Vorgabe 03:15, einstellbar unter Verwaltung › Datensicherung) in das Volume `sicherung`:

- `datenbank.dump.gpg`: `pg_dump` (Custom-Format), mit `backup_key` verschlüsselt (GnuPG, AES-256)
- `dateien.tar.gpg`: neue Dateien seit dem letzten Lauf; eine **Vollsicherung** aller Dateien, sobald die behaltenen Läufe keine mehr enthalten
- `info.json`: Version, Lauf, Prüfsummen und welche Läufe zum Zurückspielen nötig sind

Aufbewahrung als Anzahl Läufe (Vorgabe 14); ältere gehen, aber nie eine Vollsicherung, auf der behaltene Läufe aufbauen. Mit `BACKUP_S3_*` kopiert der Worker jeden Lauf zusätzlich in den Object Storage (einzelne Dateien bis 5 GB) und löscht dort mit. **Ohne Kopie außer Haus** zeigt die Seite eine rote Warnung – die Sicherung läuft dann nur lokal. Ein fehlgeschlagener Lauf steht im Protokoll und unter `/metrics`.

Nicht in der Sicherung und getrennt im Passwort-Tresor aufzubewahren: `deploy/secrets/` (vor allem `backup_key`), `deploy/ca/`, `deploy/.env` und der Schlüssel der Wurzel-CA (offline). Das Volume `zertifikate` nicht – es entsteht neu.

### Zurückspielen

Nur bei angehaltener App (der Befehl bricht sonst ab):

```sh
docker compose stop server gateway
docker compose exec worker node build-dienste/sicherung-cli.js liste
docker compose exec worker node build-dienste/sicherung-cli.js pruefen <lauf>
docker compose exec worker node build-dienste/sicherung-cli.js wiederherstellen <lauf>
docker compose start server gateway
```

`wiederherstellen` prüft alle Prüfsummen, ersetzt die Datenbank in einer Transaktion (`pg_restore --clean --single-transaction`) und entpackt die Dateien der Vollsicherung und der Läufe danach. Auf einem neuen Server: Compose-Dateien, Secrets und `.env` zurück, Volume `sicherung` (oder die Kopie aus dem Object Storage) einspielen, `docker compose up -d db worker`, dann wie oben. Einmal im Quartal auf der Staging-Instanz üben und unter Verwaltung › Datensicherung eintragen.

`sicherung-cli.js jetzt` sichert sofort (ohne Kopie außer Haus).

## Monitoring (z. B. Zabbix)

Mit gesetztem `METRICS_TOKEN` liefert `https://signage.example.com/metrics` Werte im Prometheus-Textformat (Abfrage mit `Authorization: Bearer <Token>`, Antwort `no-store`). Ohne Token ist der Endpunkt aus (404). Die App alarmiert nicht selbst – Grenzen und Alarme legt das Monitoring fest.

**Gesamt:** `infobildschirme_bildschirme{zustand="online|offline|nie"}`, `infobildschirme_geraete_aufmerksamkeit{grund=…}`, Sicherung (`infobildschirme_sicherung_*`), letzter Abruf der Spielplan-API.

**Je Bildschirm** mit den Labels `bildschirm` (Kürzel, z. B. `S-03`), `name` und `gruppe`; Werte, die ein Player nicht meldet (ältere Version, keine Quelle), fehlen statt 0:

| Wert (`infobildschirme_bildschirm_…`) | Bedeutung | Hinweis in der App ab |
|---|---|---|
| `online` | 1 = Heartbeat in den letzten 5 Minuten | 0 |
| `letzte_meldung_sekunden` | Sekunden seit der letzten Meldung | – |
| `hinweise` | Zahl der Hinweise wie in der Flotte | > 0 |
| `verfuegbarkeit_7t_prozent` | erreichbar in 7 Tagen | < 95 |
| `display_aus_it` | 1 = Display von der IT ausgeschaltet (HDMI-Alarm unterdrücken) | – |
| `temperatur_celsius`, `speicher_belegt_prozent`, `speicher_frei_gb`, `ram_prozent`, `cpu_prozent` | Messwerte | Temperatur siehe Flotte, Speicher > 90 % |
| `drosselungen` | Drosselungen durch Hitze seit dem Start (steigt) | Anstieg |
| `ssd_gesund`, `ssd_verschleiss_prozent`, `ssd_medienfehler` | SMART | 0 / ≥ 80 / > 0 |
| `io_fehler`, `dateisystem_fehler`, `system_schreibgeschuetzt` | Datenträger, System | > 0 / > 0 / 0 |
| `latenz_ms`, `paketverlust_prozent`, `abbrueche_24h`, `dns_ok` | Netz | – / > 5 / ≥ 5 / 0 |
| `uhr_abweichung_sekunden` | Uhr gegen den Server | Betrag > 30 |
| `hdmi_signal` | 1 = Bildschirm verbunden | 0 (außer `display_aus_it` = 1) |
| `bild_gestoert` | Bildprüfung: schwarz oder hängt | 1 |
| `ui_neustarts`, `pruefsummenfehler` | seit dem Start des Agents (steigen) | Anstieg |
| `neuer_stand_wartet_sekunden` | neuer Inhaltsstand nicht übernommen (0 = aktuell) | > 86 400 |

**Zabbix, Vorschlag:** ein Item vom Typ *HTTP-Agent* auf `/metrics` (Header `Authorization: Bearer {$SIGNAGE_TOKEN}`, Intervall 1 Minute, Verlauf nicht speichern). Daraus eine *Low-Level-Discovery* über die Vorverarbeitung „Prometheus to JSON“ mit `infobildschirme_bildschirm_online` (Makros `{#BILDSCHIRM}` und `{#NAME}` aus den Labels) und abhängige Item-Prototypen je Wert mit „Prometheus pattern“, z. B. `infobildschirme_bildschirm_temperatur_celsius{bildschirm="{#BILDSCHIRM}"}`. Trigger-Prototypen nach der Tabelle oben; für steigende Zähler `change()` statt eines festen Werts. Offline-Bildschirme in der Abschaltzeit melden sich weiter (der Player bleibt an) – ein Ausfall ist also immer echt.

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
