# Sicherheitsnachweis – OWASP ASVS Stufe 2

> **Stand:** Etappe 1, Phase 2 (Anmeldung, Rollen, Oberfläche).
> **Grundlage:** OWASP ASVS **5.0.0**, Stufe 2. Verweise im Format `v5.0.0-<Kapitel>.<Abschnitt>.<Anforderung>` werden mit der ersten vollständigen Prüfung ergänzt.
> **Letzte Prüfung:** noch keine. Erstprüfung mit unabhängigem Prüfer vor dem Pilot (Ende Etappe 2).

Status: ✅ umgesetzt und getestet · ⚠️ teilweise · ❌ offen · n/a nicht anwendbar

## Übersicht nach Themen

| Thema | Maßnahmen (umgesetzt durch) | Nachweis (getestet durch) | Status |
|---|---|---|---|
| **Zugriffskontrolle in der Datenbank (RLS)** | Jede Tabelle mit `bereich_id` hat Richtlinien; der Bereichskontext wird je Transaktion gesetzt (`set_config(..., true)`, wirkt wie `SET LOCAL`) und endet mit ihr (`apps/server/src/lib/server/db/context.ts`, Migration `0001`). Ohne Kontext liefern Abfragen nichts. Die Anwendung meldet sich mit einer Rolle ohne Eigentümerrechte an. | `apps/server/tests/db/rls.test.ts`: fremder Bereich sieht nichts, ohne Kontext nichts, kein Anlegen/Verschieben/Ändern in fremden Bereichen, Kontext bleibt nicht an der Verbindung | ✅ |
| **Kontext nur aus geprüften Werten** | Bereichs-IDs werden vor dem Setzen als UUID geprüft und als Parameter übergeben | `context.test.ts` | ✅ |
| **Protokoll nur anhängen** | Anwendung hat nur `SELECT`/`INSERT`; Trigger verhindern Ändern, Leeren und Löschen von Einträgen unter 30 Tagen auch für den Eigentümer; Löschen nur über `audit_log_bereinigen()` (30–3650 Tage, protokolliert sich selbst), aufrufbar nur von der Rolle des Workers | `rls.test.ts` (Abschnitt Protokoll) | ✅ |
| **Rollen und Rechte serverseitig** | Rollen werden bei jeder Anfrage gelesen (`benutzer_rollen()`), Änderungen wirken sofort; ohne Rolle endet die Sitzung. Jede Seite und jede Aktion prüft das Recht selbst (`requireRight`), Layouts schützen keine Aktionen. Rollen-Zuweisungen nur mit voller Sicht änderbar (RLS), Geltung je Rolle als Prüfregel | `rights.test.ts`, `rls.test.ts`, `anmeldung.test.ts`; E2E `rechte.spec.ts`: Redaktion sieht die Verwaltung nicht und erreicht sie weder per URL (403) noch per Aktion | ✅ |
| **SSO (OIDC)** | Authorization Code mit PKCE (S256), `state` und `nonce`, Prüfung des ID-Tokens (Signatur, Aussteller, Zielgruppe) mit `openid-client`; `http` nur für einen lokalen Identity Provider. Gruppen aus dem Claim, Zuordnung in `sso_gruppen` (nur volle Sicht). Anmeldeschritt einmalig (wird bei der Rückkehr gelöscht). Weiterleitung nur zum Ursprung des Identity Providers (Allowlist) | E2E mit OIDC-Mock (prüft Client-Secret, Redirect-URI und PKCE); `oidc.test.ts`, `anmeldung.test.ts` | ✅ |
| **Lokale Konten** | Nur per Einladung (Link 7 Tage, einmalig, nur SHA-256 gespeichert); Passwort mit Argon2id (Node-eigene Umsetzung, 64 MiB, t=3, p=4, PHC-Format, Rehash bei schwächeren Parametern); Regel nur Länge 12–128; zweiter Faktor Pflicht, Passwort und erster Faktor werden zusammen gespeichert | `password.test.ts`, `anmeldung.test.ts`, E2E `lokal.spec.ts` | ✅ |
| **Zweiter Faktor** | TOTP (otplib v13, ±1 Schritt, kein zweites Mal derselbe Schritt, Geheimnis mit AES-256-GCM und `settings_key` verschlüsselt); Passkeys (SimpleWebAuthn, Nutzerprüfung Pflicht, Signaturzähler); 3 Fehlversuche → 15 Minuten Sperre, jeder Fehlversuch im Protokoll | `totp.test.ts`, `crypto.test.ts`, `anmeldung.test.ts` (Sperre), E2E Passkey mit virtuellem Authenticator | ✅ |
| **Keine Kontenaufzählung** | Gleiche Meldung für unbekannte E-Mail, falsches Passwort und nicht eingerichtetes Konto; Prüfung gegen Platzhalter-Hash bei unbekannten Konten; Sperre wird erst nach richtigem Passwort genannt | `anmeldung.test.ts`, E2E | ✅ |
| **Sitzungen** | Zufallstoken (256 Bit) im Cookie `__Host-signage` (`HttpOnly`, `Secure`, `SameSite=Lax`); in der Datenbank nur SHA-256; 30 Minuten Leerlauf, höchstens 8 Stunden; neue Sitzung bei jeder Anmeldung; Abmelden löscht serverseitig; gekürzte IP | `sessions.test.ts`, `anmeldung.test.ts`, E2E (Cookie-Attribute, abgelaufene Sitzung) | ✅ |
| **Weiterleitungen** | Rücksprung nach der Anmeldung nur auf interne Pfade (`safeReturnPath`) | `sessions.test.ts` | ✅ |
| **CSRF** | SvelteKit prüft bei Formularen den Ursprung; JSON-Endpunkte (Passkey) prüfen `Origin` selbst; Cookies `SameSite=Lax`; Abmelden nur per POST | E2E `rechte.spec.ts` | ✅ |
| **Ratenbegrenzung** | Anmeldung, SSO-Start und Einladungslinks: 300 je Adresse und 15 Minuten (großzügig wegen gemeinsamer Adressen hinter NAT/VPN); Passwort: 10 je Adresse und Konto. Im Speicher, je Instanz. Grenzen per Umgebung einstellbar | `ratelimit.test.ts` | ⚠️ Bei mehreren Instanzen je Instanz |
| **Sicherheits-Header** | CSP über SvelteKit (`default-src 'self'`, keine Inline-Skripte außer gehashten, `frame-ancestors 'none'`, `object-src 'none'`); `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, COOP (`hooks.server.ts`, `headers.ts`) | `headers.test.ts`, E2E „sendet Sicherheits-Header und CSP“ | ✅ |
| **Fehler ohne Details** | Gesundheitsprüfung `/healthz` meldet nur ok/Fehler, keine Fehlertexte | `health.test.ts` | ✅ |
| **Geheimnisse** | Passwörter, `settings_key` und OIDC-Client-Secret nur als Docker-Secrets (`*_FILE`), `.env` in `.gitignore`, nur `.env.example` mit Platzhaltern; Secrets per Skript zufällig erzeugt; `PUBLIC_URL` und `OIDC_ISSUER` müssen https sein (außer localhost) | `config.test.ts`, `settings.test.ts` | ✅ |
| **Container** | Server und Worker laufen als Benutzer `node`, Dateisystem schreibgeschützt (`read_only`), Datenbank nur im internen Netz, Server-Port standardmäßig nur an `127.0.0.1` | – | ⚠️ Bau des Images noch nicht in der CI geprüft |
| **Abhängigkeiten** | Versionen gepinnt, keine Version jünger als 14 Tage (`minimumReleaseAge` in `pnpm-workspace.yaml`); Dependabot mit 7 Tagen Wartezeit; GitHub Actions auf Commit-SHA gepinnt | CI | ✅ |
| **Statische Prüfung** | CodeQL (`security-extended`, TypeScript und Go), Semgrep (`p/default`, `p/typescript`, `p/golang`) | CI | ✅ |
| **Ratenbegrenzung Kopplung und API** | – | – | ❌ Phase 3 |
| **Player-Gateway (mTLS, Sperrliste, Schema)** | – | – | ❌ Phase 3 |
| **Uploads** | Prüfung am Inhalt, Größengrenzen, Verarbeitung nur im Worker | – | ❌ Phase 4 |
