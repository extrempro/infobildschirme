# Technische Entscheidungen

Kurze Begründungen für Entscheidungen, die die Spec offen lässt. Neueste oben.

## 2026-12 – Sicherheitsfunde in Unterabhängigkeiten

- **glob 14.0.6 und minimatch 11.0.9** per pnpm-Override unter `node-pg-migrate` (moderate Funde). Entfernen, sobald `node-pg-migrate` 9.0.1 oder neuer älter als 14 Tage ist und übernommen wird.
- **cross-spawn 7.1.1** (unter ESLint, nur Windows betroffen): **bewusste Ausnahme** von der 14-Tage-Regel, mit der Person abgestimmt (`minimumReleaseAgeExclude`). Ab 12.12.2026 die Ausnahme entfernen.
- **minimatch 11.0.10** (niedrig, unter ESLint): noch zu jung; ab 14.12.2026 aktualisieren.

## 2026-12 – Gateway und Koppeln (Phase 3)

Mit der Person abgestimmt (Spec 0.4):

- **Gateway mit eigenem TLS-Port** (8443), Serverzertifikat aus der eigenen Zwischen-CA. Die Player vertrauen nur unserer Wurzel; der Reverse Proxy hat damit nichts zu tun (kein Weiterreichen von Client-Zertifikaten per Header).

Selbst entschieden:

- **Zertifikate mit `@peculiar/x509` 2.2.0** (MIT). Version 3 ging nicht: `@simplewebauthn/server` bringt Version 2 mit, und beide tragen sich in denselben globalen Container (`tsyringe`) ein – dann schlägt das Signieren fehl. Mit einer Version gibt es nur eine Kopie. `ws` (MIT) für WebSocket, `reflect-metadata` (Apache-2.0) als Voraussetzung von `@peculiar/x509`.
- **Algorithmen:** EC P-384 für Wurzel- und Zwischen-CA, EC P-256 für Geräte und Gateway (P-256 kann jedes TPM 2.0). Seriennummern 128 Bit zufällig, 5 Minuten Rückdatierung gegen Uhrenabweichung.
- **Gerätezertifikat:** Inhaber und Namen setzt der Server (Player-ID), nicht die CSR. Nur `clientAuth`.
- **CA-Werkzeug** (`src/ca-cli.ts`) statt automatischer Einrichtung: Der Wurzel-Schlüssel soll nie auf den Server.
- **Kopplungscode:** 6 Zeichen ohne verwechselbare Zeichen, in der Datenbank als HMAC mit dem App-Schlüssel (der Code ist kurz, ein einfacher Hash wäre durchprobierbar). Das Zertifikat holt der Agent mit einem eigenen Zufallstoken ab, nur einmal.
- **Kopplungs-Endpunkt** unter `/api/player/v1/` im Server (über den Reverse Proxy, öffentliches Zertifikat), ohne Anmeldung; Anfragen gehen über Datenbankfunktionen (`kopplung_anfragen`, `kopplung_abholen`), damit die Tabelle selbst nur für die Verwaltung sichtbar bleibt.
- **Gateway ohne Tabellenrechte:** eigene Datenbankrolle, nur `EXECUTE` auf `gateway_*`. Befehle und Sperren per `LISTEN/NOTIFY`. In v1 genau eine Gateway-Instanz (bei mehreren müsste die Zustellung an die Instanz mit der Verbindung gehen).
- **Befehle an nicht verbundene Bildschirme** werden sofort als „nicht zugestellt“ gemeldet, nicht aufgehoben (Neu laden, Neustart und Identifizieren sind nur im Moment sinnvoll). Ohne Ergebnis nach 60 Sekunden zeigt die Verwaltung „Nicht zugestellt“.
- **Status zwischen 2 und 5 Minuten ohne Meldung:** „Warnung“ mit Grund (die Spec nennt nur online bis 2 und offline ab 5 Minuten).
- **Rechte an Bildschirmen:** Verwaltung alles; „Bildschirme pflegen“ sieht und steuert die Bildschirme seiner Standorte, gleich in welchem Bereich (RLS über `app.standorte`); Redaktion, Notfall und lokale Redaktion sehen die Bildschirme ihres Bereichs nur lesend. Koppeln, Sperren, Gruppen und Standorte nur Verwaltung.
- **Gruppen und Standorte** bekommen einfache Seiten (anlegen, löschen wenn leer), weil das Koppeln sie braucht. Abschaltzeit und Layout der Gruppen folgen in Phase 4 bzw. Etappe 2.
- **Gateway in eigenem Compose-Profil** (`--profile gateway`): Ohne eingerichtete CA startet der Rest wie bisher.
- **Neu koppeln, Gerät tauschen, automatische Erneuerung, Wandansicht** folgen in Etappe 3 (Spec 19); das Datenmodell (`kopplungen.art`, `player.ersetzt_am`, Sperrliste mit Grund) ist vorbereitet.

## 2026-12 – Anmeldung (Phase 2)

Mit der Person abgestimmt (Spec 0.3):

- **Gruppen aus dem Claim des ID-Tokens** (Vorgabe `groups`, `OIDC_GROUPS_CLAIM`) statt Abfrage per API des Identity Providers. Grund: Standard-OIDC, unabhängig vom Anbieter. Grenze: Bei sehr vielen Gruppen kürzen manche Anbieter den Claim – dann im Identity Provider nur die der App zugewiesenen Gruppen ausgeben.
- **Zuordnung Gruppe → Rolle auf einer Seite der Verwaltung** (`sso_gruppen`), Änderungen im Protokoll. Damit Änderungen sofort wirken, speichert die App die Gruppen der letzten Anmeldung (`benutzer.idp_gruppen`) und gleicht alle Firmenkonten bei jeder Änderung neu ab.
- **Einladungen als Link zum Kopieren**, kein Mailversand.
- **Sitzungen:** 30 Minuten Leerlauf, höchstens 8 Stunden.

Selbst entschieden:

- **Einstieg für die erste Verwaltung:** `OIDC_VERWALTUNG_GRUPPE` ergibt immer die Rolle Verwaltung. Ohne sie gäbe es niemanden, der Zuordnungen anlegen darf.
- **Argon2id aus Node selbst** (`crypto.argon2`, seit Node 24) statt einer Bibliothek: eine Abhängigkeit weniger, keine nativen Module. Parameter nach RFC 9106 (64 MiB, t=3, p=4).
- **Bibliotheken:** `openid-client` (OIDC, MIT, vom Autor von `jose`), `@simplewebauthn/server` und `/browser` (Passkeys, MIT), `otplib` v13 (TOTP, MIT), `zod` (Eingaben prüfen, MIT), `uqr` (QR-Code als SVG ohne Abhängigkeiten, MIT), `@fontsource/inter` und `/space-grotesk` (Schriften der Design-Bausteine selbst ausliefern statt eines externen Dienstes, OFL). Für Tests: `jose` (OIDC-Mock), `otplib`, `pg`.
- **SSO-Start als Link (GET)**, nicht als Formular: Die CSP-Regel `form-action 'self'` würde die Weiterleitung zum Identity Provider nach einem Formular blockieren. Die Weiterleitung ist auf dessen Ursprung beschränkt.
- **Passwort und erster zweiter Faktor gemeinsam speichern:** Das Passwort aus der Einladung liegt bis zum Abschluss nur als Hash im Anmeldeschritt. So gibt es nie ein Konto mit Passwort, aber ohne zweiten Faktor.
- **„Passwort vergessen“** in v1 als „Zugang zurücksetzen“ durch die IT (neuer Link, alles neu einrichten).
- **Ratenbegrenzung:** 300 Versuche je Adresse und 15 Minuten (viele Personen können sich eine Adresse teilen), 10 je Adresse und Konto für das Passwort. Die Sperre nach 3 falschen Codes schützt den zweiten Faktor zusätzlich.
- **„Bildschirme pflegen“** gilt je Standort und gibt in Phase 2 allein keinen Bereich. Die Sicht auf Bildschirme des Standorts kommt mit Phase 3 – dort ist zu klären, welche Inhalte diese Rolle sieht.
- **Navigation:** nur Seiten, die es gibt und die die Person nutzen darf. Bildschirme, Inhalte und Zeitpläne erscheinen mit ihren Phasen.
- **Bereichsumschalter** speichert die Wahl in der Sitzung; der RLS-Kontext enthält dann nur diesen Bereich.
- **Menüs** (Bereich, Konto, Menü am Handy) als Disclosure-Muster statt ARIA-Menü: einfacher und mit Screenreadern verlässlicher.
- **Strikte CSP ohne `unsafe-inline`:** Die Ansage von SvelteKit beim Seitenwechsel setzt ihr Verstecken inline; dieselben Regeln stehen deshalb in `app.css` (die Konsole meldet die blockierte Inline-Regel weiter).
- **E2E mit echter Datenbank und OIDC-Mock** (`e2e/server/start.ts`): eigene Testdatenbank je Lauf, Mock prüft Client-Secret, Redirect-URI und PKCE.

## 2026-12 – Migrationswerkzeug: node-pg-migrate mit reinen SQL-Dateien

- **Entscheidung:** `node-pg-migrate` (MIT, aktiv gepflegt), Migrationen als `.sql`-Dateien in `apps/server/migrations` mit den Abschnitten `-- Up Migration` und `-- Down Migration`.
- **Warum:**
  - RLS-Richtlinien, Trigger und Funktionen lassen sich in reinem SQL am klarsten schreiben und prüfen; kein ORM-Dialekt dazwischen.
  - Nutzt den Treiber `pg`, den Server und pg-boss ohnehin brauchen – keine zweite Datenbankbibliothek.
  - Advisory Lock: Server und Worker können gleichzeitig starten, ohne dass Migrationen doppelt laufen.
  - Alle offenen Migrationen laufen in einer Transaktion; die Reihenfolge wird geprüft.
  - Programmatisch aufrufbar (Worker beim Start, Tests je Testdatenbank).
- **Verworfen:** dbmate (eigenes Binary im Image), Drizzle/Kysely-Migrationen (TypeScript-DSL statt SQL), eigenes Skript (Sperre und Buchführung selbst bauen).

## 2026-12 – Wer migriert: der Worker beim Start

- Der Worker meldet sich als Eigentümer der Datenbank an und wendet beim Start alle offenen Migrationen an. Der Server meldet sich mit der Rolle `signage_app` an, die keine Eigentümerrechte hat und deshalb der RLS unterliegt.
- So bleibt es bei den drei Diensten `server`, `worker`, `db`. Die Hintergrundaufträge (pg-boss) kommen in Phase 4 in denselben Worker.

## 2026-12 – Datenbankrollen

| Rolle | Anmeldung | Zweck |
|---|---|---|
| `signage_owner` | ja | Eigentümer, nur Migrationen (Worker) |
| `signage_rw` | nein | Rechte der Anwendung (Lesen/Schreiben, Protokoll nur anhängen) |
| `signage_jobs` | nein | Zusätzliche Rechte für Aufträge (z. B. Protokoll bereinigen) |
| `signage_app` | ja | Anmeldung des Servers, Mitglied von `signage_rw` |

Ab Phase 4 bekommt der Worker für die Aufträge eine eigene Anmelde-Rolle mit `signage_rw` und `signage_jobs`.

## 2026-12 – Bereichskontext

- Je Anfrage `set_config('app.bereiche', '{uuid,…}', true)` und `set_config('app.voll', 'on'|'off', true)` am Anfang einer Transaktion (`withContext`). Die Werte gelten nur bis zum Ende der Transaktion.
- `app.voll` steht für die Rolle Verwaltung (IT) und gibt zusätzlich Zugriff auf Einträge ohne Bereich (z. B. Anmeldungen im Protokoll) und auf das Ändern von Rollen.

## 2026-12 – Versionen

- TypeScript 6.0 statt 7.0: `typescript-eslint` unterstützt TypeScript 7 noch nicht.
- SvelteKit 3: Konfiguration im Vite-Plugin (`vite.config.ts`), kein `svelte.config.js`; Pfad-Alias über Subpath-Imports (`#lib/*` in `package.json`), den auch Node direkt versteht (Worker).
- Node 24 führt TypeScript-Dateien direkt aus (Type Stripping); der Worker braucht deshalb keinen Build.
