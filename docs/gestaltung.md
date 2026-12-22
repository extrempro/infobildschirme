# Gestaltung – Richtlinie in Kurzform

Diese Seite fasst zusammen, wie die Verwaltung und die Bildschirm-Vorlagen aussehen und sich bedienen. Sie ist für Menschen geschrieben, die die App ändern oder prüfen. Verbindlich bleiben die Quellen unten: Bei Widerspruch gilt `CLAUDE.md` (Bedienregeln) und `packages/design-tokens/tokens.json` (Werte).

## Quellen

- **Werte:** `packages/design-tokens/tokens.json` – Farben, Schriften, Abstände, Radien, Größen, Schatten. Daraus entstehen die CSS-Variablen (`packages/design-tokens`). Keine Farbe, Schriftgröße oder Abstand außerhalb der Tokens. Für Abstände prüft das `apps/server/src/lib/abstaende.test.ts` (Ausnahmen dort mit Grund; Haarlinien 1–2 px und Prozent für Bildschirm-Vorschauen sind erlaubt).
- **Bedienregeln:** `CLAUDE.md`, Abschnitte „Gestaltung“ und „Barrierefreiheit und Gebrauchstauglichkeit“. Viele davon prüfen Tests (siehe unten).
- **Design-Bausteine:** das Design-System „Infobildschirme – Design-Bausteine“ mit Komponenten und dem Abschnitt „Bildschirm“ für die Vorlagen.
- **Nachweise:** `docs/a11y-wcag22.md` (WCAG 2.2 AA), `docs/usability-iso9241.md` (ISO 9241-110).

## Verwaltung

### Aufbau einer Seite

- **Höchstens fünf Hauptbereiche:** Übersicht, Bildschirme, Inhalte, Zeitpläne, Verwaltung. Die Navigation scrollt nie seitwärts.
- **Unterpunkte:** als Seitenleiste links (Bildschirme, Inhalte, Verwaltung; ab mehreren Gruppen mit Überschriften), auf dem Handy aufklappbar („Inhalte: …“). Bleibt nur ein Unterpunkt (z. B. „Liste“ für die Redaktion), steht er als Reihe unter dem Kopf.
- **Titelzeile:** Überschrift mit dem „i“ der Hilfe links, rechts der Hauptknopf („… anlegen“) und Knöpfe zu anderen Seiten („… öffnen“).
- **Pfad statt Zurück-Link:** Jede Unterseite zeigt über dem Titel „Bereich › Liste › aktuelle Seite“; auf dem Handy nur „‹ Schritt darüber“. Hauptseiten haben keinen Pfad.
- **Inhalt bis 1.400 px breit;** die Versionszeile steht unten am Fenster.

### Listen

- Höchstens 5 Spalten; Zusammengehöriges zweizeilig in eine Zelle (Name fett, Kürzel klein darunter).
- Ein Klick irgendwo in die Zeile öffnet die Detailseite; der Name bleibt ein echter Link.
- Filter mit Anzahl über langen Listen; leere Spalten fallen weg; keine inneren Scrollbalken.
- Aktionen für mehrere Zeilen über Auswahl und Sammelaktion, nicht als Knopf in jeder Zeile.
- **Leere Liste:** ein Satz, was fehlt und welcher Knopf weiterhilft (`Leer.svelte`), z. B. „Noch keine Playlists. Lege die erste mit „Playlist anlegen“ an.“

### Knöpfe, Links, Icons

- Knöpfe sind Verben („Speichern“, „Veröffentlichen“) mit Icon und Wort; nur wiederkehrende Zeilen-Aktionen, Schließen und das „i“ sind reine Icons (mit vollem Namen für Screenreader und Tooltip).
- Gleiche Bedeutung, gleiches Icon (`iconFuer`); eigenes Icon-Set in `lib/icons.ts`.
- Drei Arten Links: Objektnamen (fett, Linie nur bei Maus/Fokus), „Mehr“-Links (Akzent, Pfeil ›), Links mitten im Satz (feine Linie). Knöpfe sind nie unterstrichen, auch wenn sie technisch Links sind.
- Format als Icon mit Wort: „Quer“, „Hoch“ (nie „Hochkant“).

### Unterscheidbar auf einen Blick (0.132.0)

- **Karten** liegen auf einer etwas dunkleren Seite (`surface-page`), mit Rand `line-card` und leichtem Schatten `shadow-card` – auch auf schwachen Bildschirmen und am Tablet erkennbar.
- **Knöpfe:** Primär blau (`accent`, Neues anlegen, Hauptaktion), Bestätigen grün (`sg-btn--confirm`: „Speichern“, „Übernehmen“), Sekundär weiß mit Rand `line-control` (3:1, WCAG 1.4.11), Gefahr rot. Es gibt keine Knöpfe, die wie Links aussehen: Textknöpfe (`sg-btn--ghost`) haben denselben Rahmen wie sekundäre. Reine Icon-Knöpfe bleiben ohne Rahmen.
- **Filter** sind grau gefüllte Pillen ohne Rahmen (`surface-pill`), der aktive schwarz. Menü-Knöpfe (Bereich, Konto) sind Knöpfe, nicht Filter: weiß mit Rand.
- **Status** steht immer als Chip mit Wort, Fläche und Rand im Farbton (`*-line`).
- **Hinweise** zeigen ihre Art als Symbol (i, ✓, !) und haben einen Rand.
- **Seitenleiste** ist Navigation, keine Karte: sie liegt auf der Seite, der gewählte Punkt weiß und gerahmt.
- **Linien:** `line-control` nur für Rahmen von Bedienelementen (3:1); feine Linien ohne Bedienbedeutung (Vorlagen auf den Bildschirmen, Diagramme, Muster) in `line-soft`, Trennlinien in Listen in `line`.

### Formulare und Rückmeldung

- Sichtbares Label an jedem Feld; Fehler am Feld, dazu der Toast „Nicht gespeichert – prüfe die markierten Felder.“ und Fokus auf das erste Feld.
- Nur zeigen, was zur gewählten Option gehört (z. B. Notfall: Standort-Auswahl erst bei „Ein Standort“).
- Jede abgeschlossene Aktion meldet sich mit einem Toast unten mittig (6 s, pausiert bei Fokus/Maus, schließbar). Hinweise oben auf der Seite nur für bleibende Zustände.
- Ungespeichertes fragt vor dem Verlassen („Seite verlassen?“ mit „Bleiben“ vorausgewählt).
- Gefährliches braucht eine Bestätigung; Bearbeiten ohne Recht wird weggelassen, nicht ausgegraut.

### Wörter

- „du“, kurz und konkret; Fehlermeldungen sagen, was fehlt und was zu tun ist.
- Zahlen und Daten deutsch: `23.1.`, `19:00`, Tausenderpunkt.
- Eindeutige Begriffe: **Bildschirmgruppe** (Bildschirme mit gleichem Programm), **SSO-Gruppe** (Anmeldung), **Host-Gruppe** (Zabbix); **Vorlage** (Folien-Vorlage), **Textvorlage** (fertiger Hinweis).

### Zugänglichkeit

- WCAG 2.2 AA: Klickflächen 44 px, Fokusring 3 px in `accent`, Status nie nur über Farbe, echte Tabellen mit `th scope`, `prefers-reduced-motion`.
- Jeder Screen hat einen E2E-Test mit axe-core in drei Profilen (Desktop, Tablet, Handy).

## Bildschirm-Vorlagen

- 1920 × 1080 bzw. 1080 × 1920, Sicherheitsrand 5 %, Mindestschrift nach Leseabstand (24/30/40 px), Titel abstufen statt kürzen, nie Text auf Bildern, keine Bewegung außer dem weichen Folienwechsel (400 ms). Ausnahmen: der Seitenkreis des Monatsspielplans und der Kreis bis zur nächsten Folie unten rechts auf Zabbix-Folien (`FolienUhr.svelte`).
- Größen relativ zum Bildschirm (`--px`, `cqw`/`cqh`), Farben aus den Bildschirm-Tokens (`--screen-ground`, `--screen-ink`, `--screen-accent`).
- Nie ein schwarzer Bildschirm außer in der Abschaltzeit; fehlt etwas, kommt der Rückfall (Logo, Uhr, Datum).

### Zustände auf den Zabbix-Folien

Überall gleich, immer als Zeichen und Wort, Farbe nur zusätzlich:

- **ok** – Haken, `--success` (grün)
- **leicht** (nur Schweregrade „Information“/„Warnung“ und „erhöht“ beim WAN) – `--warning`
- **Hinweis / hoch / eingeschränkt** – Ausrufezeichen, `--screen-important` (orange)
- **Problem / kritisch / unten** – Ausrufezeichen, `--danger` (rot)
- **unbekannt / ohne Daten** – Fragezeichen, `--ink-muted` (grau)
- Auslastung: „hoch“ ab 80 %, „kritisch“ ab 90 %, als Wort neben der Zahl.

Kacheln (Titel, großer Wert, Zeile darunter) kommen aus `ZabbixKachel.svelte`.

## Was Tests prüfen

- `lib/bedienregeln.test.ts` – keine Unterstreichung an Knöpfen, Hauptknopf in der Titelzeile, leere Listen mit `Leer`
- `lib/hilfe-ueberall.test.ts` – das „i“ der Hilfe an jeder Seite
- `lib/links.test.ts` – Linkarten in Tabellen, Aktionen als Knöpfe
- ein Test gegen Inline-Styles (die CSP verwirft sie)
- E2E mit axe-core für jeden Screen; Player-Tests prüfen, dass nichts über den Rand ragt

## Layout-Prüfung (ab 0.133.7)

Jede Prüfung mit `expectNoSeriousA11yViolations` prüft auch das Layout (`e2e/tests/layout.ts`), in allen drei Profilen:

- Nichts ragt aus einem gerahmten Element (Karte, Hinweis, Feld, Knopf).
- Kein Text bricht Buchstabe für Buchstabe um (zu schmale Spalte).
- Kein Text wird von seinem eigenen Kasten abgeschnitten, außer mit Auslassungszeichen (`text-overflow: ellipsis`).
- Gerahmte Elemente nebeneinander oder untereinander haben mindestens 4 px (`space-1`) Abstand. Gehören sie absichtlich zusammen (Feld mit Knopf, Umschalter-Gruppe), bekommt die Gruppe `data-verbunden`.
- Breite Tabellen mit vielen Spalten bekommen `tabelle-rahmen breit`: Ihre Zeilen werden schon unter 900 px zu Karten (sonst erst unter 640 px).
- Frei platzierte Elemente (z. B. Knoten im Karten-Editor) liegen in einem Bereich mit `data-verbunden`.
