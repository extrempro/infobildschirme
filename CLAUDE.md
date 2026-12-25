# CLAUDE.md – Infobildschirme

Diese Datei gilt für jede Arbeit in diesem Repository. Bei Widerspruch gilt: ausdrückliche Anweisung der Person > diese Datei > `docs/spec.md` > eigene Annahmen.

## Projekt in einem Satz

Eigene Anwendung für Infobildschirme: Ein Server (SvelteKit, PostgreSQL) verwaltet Inhalte der Bereiche Öffentlich, Intern und C; lüfterlose Player (Debian, Go-Agent, Chromium-Kiosk) laden alles vorab und spielen es lokal ab, auch ohne Netz.
**Was gebaut wird, steht in `docs/spec.md`.** Vor jeder Aufgabe den betroffenen Abschnitt lesen.

## Arbeitsweise

- **Wenn etwas unklar ist oder die Spec es nicht abdeckt: nachfragen, nicht raten.** Keine Funktionen „auf Vorrat“ bauen.
- **Pull Requests nur auf ausdrückliche Aufforderung.** Commits auf einem Feature-Branch sind in Ordnung; `main` ist geschützt.
- Arbeiten in Etappen (`docs/spec.md`, Abschnitt 19). Eine Etappe ist fertig, wenn ihre Abnahmekriterien erfüllt und alle Tests grün sind.
- Kleine, nachvollziehbare Commits mit deutscher Beschreibung, was und warum.
- Nach jeder Änderung an der App: Tests und betroffene Nachweise in `docs/` (Spec, ASVS, WCAG, ISO 9241, Datenschutz, Entscheidungen) prüfen und anpassen.
- **Handbuch und Hilfe mitziehen – gilt immer:** Das Handbuch (`apps/server/src/lib/handbuch/<rolle>/*.md`) gehört zu jeder Änderung: Thema anpassen oder anlegen, `kurz:` und „Gut zu wissen“ aktuell halten. Knöpfe, Menüpunkte und Meldungen stehen dort mit genau dem Wortlaut der Oberfläche. Keine Tabellen (der Parser lehnt sie ab), Tasten, Befehle und Pfade in Backticks.
  - Jede neue Seite und jede neue Karte mit Eingaben bekommt ein `<Hilfe thema="…" name="…" />` an die Überschrift. Der `name` ist ein Substantiv („Neue Kampagne“), kein Verb wie auf einem Knopf („Kampagne anlegen“). Ausnahmen ohne „i“ stehen in `lib/hilfe-ueberall.test.ts`; der Test schlägt bei jeder neuen Seite ohne „i“ fehl.
- **Player vor Ort mitdenken:** Bei jeder Änderung an Player oder Agent prüfen, ob sie in die **Geräte-Info** (`Strg+Alt+I`, ohne Anmeldung, nichts Sicherheitsrelevantes) oder ins **Wartungsmenü** der Notfall-Konsole (`infobildschirme-wartung`, `infobildschirme-agent konsole …`) gehört – und dann die Themen `bildschirme.geraete-info` und `bildschirme.notfall-konsole` sowie `os-image/README.md` mitziehen. Texte für die Textkonsole ohne Häkchen und typografische Zeichen. `os-image/test.sh` prüft, dass jeder Menüpunkt im Handbuch steht.
- **Abgleich am Ende jeder Etappe:** Handbuch gegen Oberfläche gegenlesen (neue und geänderte Seiten, Menüpunkte, Hinweise); das Ergebnis kurz in der Statusübersicht nennen.
- Bei größeren Erweiterungen auch einen Vorschlag machen, was davon auf die Übersicht (Startseite) gehört.
- Version nach SemVer erhöhen, `CHANGELOG.md` pflegen; Release Notes nur für Änderungen, die die App betreffen (nicht für reine Repo-Dateien).
- **Betrifft – gilt für jede Version:** Direkt unter der Überschrift im `CHANGELOG.md` steht `**Betrifft:** Server, Agent, Image` (nur die Teile, die sich ändern, in dieser Reihenfolge), dieselbe Angabe oben in `apps/server/src/lib/versionen.ts`; `versionen.test.ts` vergleicht beide. **Agent** = `agent/` und `apps/player-web` samt Paketen, die dort landen; **Image** = was nur mit dem Betriebssystem kommt (`os-image/dateien`, Pakete, Kernel, Startablauf); alles andere, auch Bau-Dienst und Bauskripte, ist **Server**. Reine Versionsnummern zählen nicht. Fehlt ein Teil, meldet die Verwaltung den Playern fälschlich „Aktuell“.
- **Betrieb mitdenken – gilt immer:** Ändert eine Version etwas, das beim Aktualisieren von Hand zu tun ist (Compose-Datei, `db/init/`, Secrets, Ordner, Umgebungsvariablen, `.env`, Reverse Proxy, Reihenfolge Server/Player), bekommt ihr Eintrag im `CHANGELOG.md` einen Abschnitt **Betrieb** mit den Schritten. Neue Ordner und Secrets legt `deploy/secrets-erzeugen.sh` an (nur, was fehlt); `deploy/README.md` („Aktualisieren“, „Secrets“) mitziehen.

## Vertraulichkeit – gilt immer

- **Keine echten Daten im Repository:** keine Namen von Unternehmen, Mandanten, Personen, Standorten; keine Domains, Hostnamen, IP-Adressen, Netzpläne, Zugangsdaten oder internen Abläufe – weder in Code, Tests, Fixtures, Kommentaren, Commits noch Doku.
- Stattdessen Platzhalter: `example.com`, `signage.example.com`, `10.0.0.0/24`, „Standort A, B, …“, „Mandant A, B, …“, „Produktion X“, „[Name]“.
- Infrastruktur neutral benennen: „Cloud-Hoster“, „Object Storage des Hosters“, „Identity Provider (OIDC)“, „VPN“, „Monitoring“, „Container-Registry“.
- Keine Geheimnisse committen. Konfiguration über Umgebungsvariablen und Docker-Secrets; `.env` steht in `.gitignore`, es gibt nur `.env.example` mit Platzhaltern.
- Keine Suchanfragen oder Abrufe externer Dienste mit echten Daten aus dem Unternehmen.
- Keine Mengen oder Strukturen, die Rückschlüsse zulassen (Zahl der Bildschirme, Standorte oder Mandanten, Sparten, Spielstätten). Beispiele immer allgemein halten.
- Commits mit der anonymen GitHub-Adresse (`…@users.noreply.github.com`), keine dienstliche E-Mail im Autor.

## Stack

| Teil | Technik |
|---|---|
| Server | SvelteKit + TypeScript, Node 24 LTS |
| Datenbank | PostgreSQL 19 mit Row Level Security, Migrationen versioniert im Repo |
| Hintergrundaufträge | pg-boss 12, eigener Worker-Container |
| Medien | ffmpeg, sharp/libvips, poppler, SheetJS CE (von `cdn.sheetjs.com`, nicht npm) |
| Anmeldung | OIDC (Identity Provider), lokal: Argon2id, SimpleWebAuthn (Passkeys), otplib v13 (TOTP) |
| Player-Gateway | WebSocket über TLS mit mTLS, eigene CA |
| Player | Debian 13 minimal (read-only Overlay), cage + Chromium-Kiosk, VA-API; Agent in Go; Oberfläche in Svelte |
| Tests | Vitest, Playwright + axe-core, Go `testing` (Lighthouse ruht, siehe `docs/entscheidungen.md`) |
| Sicherheit CI | CodeQL, Semgrep, Dependabot (7 Tage Wartezeit) |
| Betrieb | Docker, fertige Images aus der Container-Registry, Prometheus-Endpunkt |

- Paketmanager: pnpm-Workspace für JavaScript/TypeScript, Go-Module für den Agent.
- Neue Abhängigkeiten nur, wenn nötig, aktiv gepflegt, mit passender Lizenz – vorher kurz begründen. Versionen pinnen; keine Version, die jünger als 7 Tage ist.

## Repository-Struktur

```
apps/server          SvelteKit: Verwaltung, API, Gateway, Worker-Einstieg
apps/player-web      Svelte: Player-Oberfläche und Vorlagen (läuft auf dem Player und in der Vorschau)
agent                Go: Dienst auf dem Player
os-image             Bau des Debian-Images (read-only, Kiosk, Agent)
packages/schedule    Zeitplan-Auflösung (gemeinsam für Server und Player)
packages/manifest    Typen und Prüfung des Manifests
packages/design-tokens  Tokens aus den Design-Bausteinen → CSS-Variablen
e2e                  Playwright-Tests (Verwaltung und Player-Oberfläche)
docs                 spec.md, gestaltung.md, a11y-wcag22.md, usability-iso9241.md, datenschutz.md, security/asvs-l2.md, entscheidungen.md, gateway-protokoll.md
deploy               docker-compose, README (Inbetriebnahme, Sicherung, Wiederherstellung)
```

## Konventionen

- **Sprache:** Code-Kommentare englisch; Oberfläche, Fehlermeldungen, Doku und Commits deutsch. Bezeichner und Dateinamen: Fachbegriffe deutsch wie in Oberfläche und Spec (`Bildschirm`, `Spielplan`, `abschaltzeit`), technische Begriffe dürfen englisch sein (`pool`, `client`, `listener`), auch gemischt (`createEintrag`). Je Sache ein Wort: vorhandene Namen weiterverwenden, keine zweite Übersetzung einführen. Bestehendes nicht allein wegen der Sprache umbenennen.
- **Kommentare aktuell halten:** Wer Verhalten ändert, passt die Kommentare dazu mit an, auch den am Dateianfang. Nichts für später ankündigen („follows in stage 2“), das veraltet; Geplantes steht in der Spec.
- **Texte in der Oberfläche:** „du“, kurz und konkret, Knöpfe als Verben („Speichern“, „Veröffentlichen“), Fehlermeldungen sagen, was fehlt und was zu tun ist. Zahlen und Daten deutsch (`23.1.`, `19:00`, Tausenderpunkt).
- **Zeit:** intern UTC, Anzeige und Zeitpläne in `Europe/Berlin`. Spielzeit (Geschäftsjahr) einstellbar, Vorgabe 01.08. bis 31.07.
- **IDs:** UUID in der Datenbank; sichtbare Kürzel (z. B. `S-03`, `P-4821`) zusätzlich.
- **Fehler:** nie Rohtexte von Ausnahmen in der Oberfläche; serverseitig loggen ohne Personendaten.

## Gestaltung

Kurzfassung für Menschen: `docs/gestaltung.md` (bei Änderungen an den Regeln mitziehen).


- Verbindlich sind die Design-Bausteine (Tokens in `packages/design-tokens/tokens.json`). Keine Farbe, Schriftgröße oder Abstand außerhalb der Tokens.
- Bedienregeln: Klickflächen 44 px, Fokusring 3 px in `accent`, Status nie nur über Farbe, höchstens fünf Hauptbereiche, Navigation scrollt nie seitwärts, Neues über Knöpfe, Bearbeiten nur mit Recht (weglassen statt ausgrauen), Toasts unten mittig 6 s (pausieren, schließbar), keine inneren Scrollbalken in Listen, Exporte als Excel, Gefährliches mit Bestätigung.
- **Icons:** Jeder Knopf und Menüpunkt hat ein Icon und ein Wort (`<Icon fuer="Speichern" />Speichern`, Menü über `navIcon`). Eigenes Icon-Set in `lib/icons.ts` (24er-Raster, Linie 1,7, keine Abhängigkeit); gleiche Bedeutung = gleiches Icon (`iconFuer`). Nur wiederkehrende Zeilen-Aktionen in Tabellen (Entfernen, Löschen, Nach oben/unten …) und Schließen sind reine Icons, ebenso das „i“ der Hilfe (`<Hilfe>`, neben Seiten- und Kartenüberschriften): `sg-btn--symbol` mit `aria-label` (voller Name) und `data-tip` (Tooltip bei Maus und Fokus, Esc schließt).
- **Format als Icon:** Querformat/Hochformat/beides erscheinen als `<Format art="quer|hoch|beides" />` (`lib/components/Format.svelte`, Wörter in `lib/bildformat.ts`): in Listen und Kacheln als Chip „Icon + Quer/Hoch“, in Auswahlen als Icon mit vollem Namen (`lang`), nur in engen Zellen als Symbol mit Namen für Screenreader. „Hochkant“ heißt überall „Hoch“; in Sätzen (Hinweise, Fehler) bleibt das Wort ohne Icon.
- **Pfad statt Zurück-Links (Navigation A):** Jede Unterseite (Detail, Neu, Schritt) hat über dem Titel `<Pfad teile={[…]} />` (`lib/components/Pfad.svelte`): Hauptbereich › Liste › … › aktuelle Seite, jeder Schritt außer dem letzten ein Link, auf dem Handy nur „‹ Schritt darüber“. Keine Links „Zurück zu …“, „Alle …“, „Zur …“ mehr. Verweise auf **andere** Seiten (Bildschirm, Diagnose, Zeitplan, Datenquelle …) stehen nicht im Fließtext oder Untertitel, sondern als Knopf mit Icon und Verb („… öffnen“) rechts in der Titelzeile (`sg-titel-knoepfe`). Im Fließtext bleiben nur Links, die mitten im Satz Sinn ergeben.
- **Rückmeldung immer sichtbar:** Jede abgeschlossene Aktion meldet sich mit einem Toast unten mittig (fest im Fenster, `role="status"`, 6 s, pausiert bei Fokus/Maus, schließbar) – auch nach einer Weiterleitung auf der Zielseite. Fehler stehen am Feld; zusätzlich Toast „Nicht gespeichert – prüfe die markierten Felder.“ und Fokus auf das erste markierte Feld (`fehlerMelden` im App-Layout). Hinweise oben auf der Seite nur für bleibende Zustände, nie für einmalige Erfolgsmeldungen. Schritte eines Assistenten (z. B. Kampagne) brauchen keinen Toast, der nächste Schritt ist die Rückmeldung.
- **Keine Inline-Styles:** Die CSP verwirft `style="…"` im Server-HTML (nach hartem Neuladen fehlen dann Positionen). Laufzeit-Werte nur über `use:lage`, `use:flaeche` oder `use:stil` (`lib/lage.ts`); ein Unit-Test verbietet `style=` und `style:`.
- **Formulare mit `bind:`** speichern mit `use:enhance={behalten}` (`lib/behalten.ts`), sonst springen Felder nach dem Speichern auf den alten Stand zurück. Jeder neue Screen mit gebundenen Feldern: E2E prüft den Stand direkt nach dem Speichern (ohne Neuladen).
- **Kein Verlust beim Verlassen:** Ungespeicherte Änderungen in POST-Formularen und laufende Uploads fragen vor dem Verlassen – in der App eigener Dialog „Seite verlassen?“ mit „Bleiben“ (vorausgewählt) und „Verlassen“, beim Neuladen/Schließen die Abfrage des Browsers. Keine Abfrage nach erfolgreichem Speichern, bei „Abbrechen“/„Verwerfen“ (Link mit `data-verwerfen`) und ohne Änderungen. Formulare im Hauptbereich sind automatisch geschützt (`lib/verlassen.svelte.ts`); Sofort-Schalter bekommen `data-ohne-schutz`, Formulare in Bestätigungsdialogen (`Bestaetigen`) sind ausgenommen, Uploads melden ihren Grund mit `schutz.hinzufuegen()`. Jeder neue Screen mit Eingaben: E2E-Test für den Dialog.
- **Leere Listen:** `<Leer text="Noch keine … Lege die erste mit „… anlegen“ an." />` (`lib/components/Leer.svelte`) – ein Satz, was fehlt und welcher Knopf der Titelzeile weiterhilft; eine Aktion im Hinweis nur, wenn die Seite selbst keinen Knopf dafür hat. Der Hauptknopf einer Liste steht immer in der Titelzeile (`kopfzeile` + `sg-titel-knoepfe`); `lib/bedienregeln.test.ts` prüft das.
- **Links (drei Arten):** Namen von Objekten (in Tabellen, Karten, Kacheln) mit `sg-link--objekt` – Schriftfarbe, fett, Linie nur bei Maus/Fokus; „Mehr“-Links („Alle …“, „… ansehen“, Hinweise unter Kennzahlen) mit `sg-link--mehr` – Akzent, halbfett, Pfeil ›; Links mitten im Satz ohne Klasse – feine Linie (WCAG 1.4.1). Aktionen („… anlegen“, „… hochladen“, „Herunterladen“) sind Knöpfe, Umschalter sind Pillen (`sg-pill` mit `aria-current`). `lib/links.test.ts` prüft Tabellenzeilen und Aktionen.
- **Ganze Zeile klickbar:** In jeder Liste mit Detailseite öffnet ein Klick irgendwo in die Zeile den Link der Zeilenüberschrift (`th scope="row"`), per `use:zeilenLinks` auf der Tabelle. Der Name bleibt ein echter Link (Tastatur, Screenreader, Mittelklick, neuer Tab); Knöpfe, Felder und weitere Links bleiben eigene Ziele; markierter Text öffnet nichts; Hover hinterlegt die Zeile, Fokusring um die Zeile. Die Bildschirme-Liste (ab 0.68.0) hat keine Tabelle: Kacheln je Gruppe; ab 0.74.1 öffnet ein Klick irgendwo auf die Kachel den Bildschirm (`use:kartenLinks`, Name als `data-karten-link`), die Großansicht nur der Symbol-Knopf ⤢ auf dem Bild. Die Großansicht hat „Bildschirm öffnen“ in der Titelzeile. In der Wand-Ansicht öffnet die Kachel weiter die Großansicht. E2E: Klick in eine Zelle ohne Link öffnet die Detailseite.
- **Layout-Prüfung:** Jede a11y-Prüfung im E2E prüft auch Überlauf aus Rahmen, Buchstaben-Umbruch, abgeschnittenen Text und aneinanderklebende Rahmen (`e2e/tests/layout.ts`); absichtlich verbundene Gruppen bekommen `data-verbunden`. Abstände nur aus Tokens prüft `lib/abstaende.test.ts` (Ausnahmen dort mit Grund).
- **Struktur statt Enge** (Listen und Seiten): (1) höchstens 5 Spalten – Zusammengehöriges in eine Zelle, zweizeilig (Name fett, Kürzel/Ort klein darunter); (2) Technisches kurz – Prüfsummen u. Ä. gekürzt mit „Kopieren“ (`Pruefsumme.svelte`); (3) Aktionen nicht als Auswahl + Knopf in jeder Zeile, sondern Auswahl und Sammelaktion bzw. auf der Detailseite; (4) Wichtigstes zuerst – was gerade läuft als eigene Karte vor der Liste, Hochladen als Knopf mit aufklappender Fläche; (5) Filter mit Anzahl über langen Listen; leere Spalten fallen weg; (6) Inhalt bis 1.400 px breit, Bereiche mit Unterpunkten bekommen eine Seitenleiste (Verwaltung und Inhalte gruppiert, Bildschirme ohne Überschriften; auf dem Handy aufklappbar), außer es bleibt nur ein Unterpunkt.
- Bildschirm-Vorlagen: Regeln aus dem Abschnitt „Bildschirm“ der Design-Bausteine (Sicherheitsrand 5 %, Mindestschrift nach Leseabstand, Titel abstufen statt kürzen, nie Text auf Bildern, keine Bewegung außer Folienwechsel).

## Barrierefreiheit und Gebrauchstauglichkeit

- WCAG 2.2 Stufe AA. Nur native Bedienelemente oder vollständige ARIA-Muster (Menü, Dialog, Tabs, Combobox) mit Tastaturbedienung. Echte Tabellen mit `th scope`. Formularfelder mit sichtbarem Label, Fehler mit `aria-invalid`/`aria-describedby`, Meldungen mit `role="status"`/`role="alert"`. `prefers-reduced-motion` beachten.
- Bei jedem neuen Screen: E2E-Test mit axe-core in drei Profilen und Eintrag in `docs/a11y-wcag22.md`.
- Größere Features gegen ISO 9241-110 prüfen und in `docs/usability-iso9241.md` vermerken.

## Sicherheit (ASVS L2)

- Jede Abfrage läuft mit gesetztem Bereichskontext; RLS-Richtlinien für jede Tabelle mit `bereich_id`. Tests prüfen, dass ein anderer Bereich nichts sieht.
- Rechte serverseitig prüfen, nie nur in der Oberfläche.
- Nur parametrisierte Abfragen. Eingaben am Rand validieren (Schemas). Uploads am Inhalt prüfen (nicht an der Endung), Größen begrenzen, Medien nur über den Worker verarbeiten.
- CSRF-Schutz, strikte CSP, `X-Content-Type-Options: nosniff`, Cookies `HttpOnly`/`Secure`/`SameSite`.
- Ratenbegrenzung für Anmeldung, Kopplung und API.
- Gateway: mTLS Pflicht, Sperrliste prüfen, Nachrichten gegen Schema prüfen, Befehle nur vom Server.
- Protokoll: nur anhängen; Löschen nur durch den Aufräumauftrag (Datenbankrecht entsprechend).
- Nachweise in `docs/security/asvs-l2.md` aktuell halten.

## Player-Grundsätze

- **Offline zuerst:** Der Player spielt immer aus dem lokalen Speicher und berechnet den aktuellen Inhalt selbst (`packages/schedule`). Kein Netz = letzter Stand.
- **Nie ein schwarzer Bildschirm** außer in der Abschaltzeit: Fehlt etwas, kommt der Rückfall (Logo, Uhr, Datum).
- Umschalten auf ein neues Manifest erst, wenn alle Dateien vollständig und geprüft sind.
- Große Downloads im Nacht-Fenster, fortsetzbar.
- Updates in Ringen mit Gesundheitsprüfung und automatischem Zurücksetzen.

## Tests – Pflicht

- Unit-Tests für jede Funktion (Vitest bzw. Go `testing`).
- E2E für jeden Screen der Verwaltung (Playwright, Desktop/Tablet/Handy, axe-core) und für die Player-Oberfläche gegen Beispiel-Manifeste (Folienwechsel, Zonen, Vorlagen-Grenzfälle, Notfall, Abschaltzeit, offline).
- `packages/schedule`: Sommerzeit, Mitternacht, Wochenende, Ausnahmen, Sonder in der Abschaltzeit.
- Agent: Sync, Prüfsummen, Fortsetzen; Integrationstest mit mTLS gegen Test-Server.
- Zusammenspiel: simulierter Player koppelt sich, erhält Playlist, übernimmt Änderung.
- Testdaten ausschließlich mit Platzhaltern.

## Befehle (Ziel; beim Anlegen anpassen)

```
pnpm install
pnpm dev                 # Server mit Vorschau
pnpm test                # Unit-Tests
pnpm e2e                 # Playwright inkl. axe-core
pnpm lint && pnpm check  # ESLint, Typen
cd agent && go test ./...
docker compose -f deploy/docker-compose.yml up
```

## Was du nicht tust

- Keine echten Daten, Namen, Domains, IPs oder Zugangsdaten verwenden.
- Keine PRs ohne Auftrag, kein Push auf `main`.
- Keine Funktionen außerhalb der Spec, keine stillen Änderungen an Entscheidungen der Spec – stattdessen nachfragen.
- Keine Abhängigkeiten hinzufügen, ohne es zu begründen.
- Keine Tests abschwächen oder überspringen, um grün zu werden.
