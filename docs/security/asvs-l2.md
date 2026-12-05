# Sicherheitsnachweis – OWASP ASVS Stufe 2

> **Stand:** Etappe 1, Phase 1 (Grundgerüst).
> **Grundlage:** OWASP ASVS **5.0.0**, Stufe 2. Verweise im Format `v5.0.0-<Kapitel>.<Abschnitt>.<Anforderung>` werden mit der ersten vollständigen Prüfung ergänzt.
> **Letzte Prüfung:** noch keine. Erstprüfung mit unabhängigem Prüfer vor dem Pilot (Ende Etappe 2).

Status: ✅ umgesetzt und getestet · ⚠️ teilweise · ❌ offen · n/a nicht anwendbar

## Übersicht nach Themen

| Thema | Maßnahmen (umgesetzt durch) | Nachweis (getestet durch) | Status |
|---|---|---|---|
| **Zugriffskontrolle in der Datenbank (RLS)** | Jede Tabelle mit `bereich_id` hat Richtlinien; der Bereichskontext wird je Transaktion gesetzt (`set_config(..., true)`, wirkt wie `SET LOCAL`) und endet mit ihr (`apps/server/src/lib/server/db/context.ts`, Migration `0001`). Ohne Kontext liefern Abfragen nichts. Die Anwendung meldet sich mit einer Rolle ohne Eigentümerrechte an. | `apps/server/tests/db/rls.test.ts`: fremder Bereich sieht nichts, ohne Kontext nichts, kein Anlegen/Verschieben/Ändern in fremden Bereichen, Kontext bleibt nicht an der Verbindung | ✅ |
| **Kontext nur aus geprüften Werten** | Bereichs-IDs werden vor dem Setzen als UUID geprüft und als Parameter übergeben | `context.test.ts` | ✅ |
| **Protokoll nur anhängen** | Anwendung hat nur `SELECT`/`INSERT`; Trigger verhindern Ändern, Leeren und Löschen von Einträgen unter 30 Tagen auch für den Eigentümer; Löschen nur über `audit_log_bereinigen()` (30–3650 Tage, protokolliert sich selbst), aufrufbar nur von der Rolle des Workers | `rls.test.ts` (Abschnitt Protokoll) | ✅ |
| **Rollen ändern** | Rollen-Zuweisungen nur mit voller Sicht (Verwaltung) änderbar; Geltung je Rolle als Prüfregel in der Datenbank | `rls.test.ts` (Abschnitt Rollen-Zuweisungen) | ⚠️ Serverseitige Rechteprüfung folgt in Phase 2 |
| **Sitzungen** | Tabelle speichert nur den SHA-256 des Tokens (32 Byte, Prüfregel) | – | ⚠️ Ablauf in Phase 2 |
| **Sicherheits-Header** | CSP über SvelteKit (`default-src 'self'`, keine Inline-Skripte außer gehashten, `frame-ancestors 'none'`, `object-src 'none'`); `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, COOP (`hooks.server.ts`, `headers.ts`) | `headers.test.ts`, E2E „sendet Sicherheits-Header und CSP“ | ✅ |
| **Fehler ohne Details** | Gesundheitsprüfung `/healthz` meldet nur ok/Fehler, keine Fehlertexte | `health.test.ts` | ✅ |
| **Geheimnisse** | Passwörter nur als Docker-Secrets (`*_FILE`), `.env` in `.gitignore`, nur `.env.example` mit Platzhaltern; Secrets per Skript zufällig erzeugt | `config.test.ts` | ✅ |
| **Container** | Server und Worker laufen als Benutzer `node`, Dateisystem schreibgeschützt (`read_only`), Datenbank nur im internen Netz, Server-Port standardmäßig nur an `127.0.0.1` | – | ⚠️ Bau des Images noch nicht in der CI geprüft |
| **Abhängigkeiten** | Versionen gepinnt, keine Version jünger als 14 Tage (`minimumReleaseAge` in `pnpm-workspace.yaml`); Dependabot mit 7 Tagen Wartezeit; GitHub Actions auf Commit-SHA gepinnt | CI | ✅ |
| **Statische Prüfung** | CodeQL (`security-extended`, TypeScript und Go), Semgrep (`p/default`, `p/typescript`, `p/golang`) | CI | ✅ |
| **Authentifizierung** | OIDC mit PKCE, lokale Konten mit Argon2id und zweitem Faktor | – | ❌ Phase 2 |
| **CSRF** | – | – | ❌ Phase 2 |
| **Ratenbegrenzung** | Anmeldung, Kopplung, API | – | ❌ Phase 2/3 |
| **Player-Gateway (mTLS, Sperrliste, Schema)** | – | – | ❌ Phase 3 |
| **Uploads** | Prüfung am Inhalt, Größengrenzen, Verarbeitung nur im Worker | – | ❌ Phase 4 |
