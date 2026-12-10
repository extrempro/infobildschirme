# Barrierefreiheit – WCAG 2.2 Stufe AA

Automatisch: axe-core in jedem E2E-Test (Profile Desktop, Tablet, Handy), Ziel: keine Verstöße „serious“ und „critical“ (`e2e/tests/a11y.ts`). Lighthouse CI mit Barrierefreiheit ≥ 95 folgt (offen, siehe unten).
Automatische Tests finden nur einen Teil der Probleme. Diese Checkliste wird bei jedem neuen Screen manuell geprüft.

> **Stand:** Etappe 1, Phase 5 (Player-Oberfläche). ✅ heißt: durch Umsetzung und automatische Tests belegt. ⚠️ heißt: umgesetzt, die manuelle Prüfung (Tastatur, Zoom, Screenreader, echte Geräte) steht aus.

Status: ✅ erfüllt · ⚠️ teilweise · ❌ offen · n/a nicht anwendbar

## Screens

| Screen | E2E mit axe-core (3 Profile) | Manuell geprüft | Notiz |
|---|---|---|---|
| Anmeldung (Start, lokales Konto offen, abgemeldet, Sitzung abgelaufen) | ✅ `anmeldung.spec.ts` | ❌ | Bewusste Ausnahme 2.2.2, siehe unten |
| Zweiter Faktor | ✅ `lokal.spec.ts` | ❌ | Passkey und Code |
| Einladung: Passwort festlegen | ✅ `lokal.spec.ts` | ❌ | |
| Einladung: zweiten Faktor einrichten | ✅ `lokal.spec.ts` | ❌ | QR-Code mit Schlüssel als Text |
| Übersicht | ✅ `uebersicht.spec.ts` | ❌ | Fußzeile mit Version als `footer` (contentinfo) auf allen Seiten nach der Anmeldung; Warnung zu Zertifikaten (nur Verwaltung) als benannte Region mit Überschrift, Zustand im Text, nicht nur über Farbe |
| Verwaltung › Benutzer, Benutzer-Detail | ✅ `lokal.spec.ts` | ❌ | |
| Verwaltung › Einladungen | ✅ `lokal.spec.ts` | ❌ | Einmal angezeigter Link |
| Verwaltung › SSO-Gruppen | ✅ `lokal.spec.ts` | ❌ | |
| Konto und Sicherheit | ✅ `lokal.spec.ts` | ❌ | |
| Bildschirme (Liste mit Gruppenfilter) | ✅ `bildschirme.spec.ts` | ❌ | Filter als Links mit `aria-current`, Status als Text |
| Bildschirm-Detail (Fakten, Gerät, Befehle, Sperren, Montage, Gruppe, Ausmustern) | ✅ `bildschirme.spec.ts` | ❌ | Sperren mit Bestätigungsdialog; Befehlsergebnisse als Tabelle; Montage als Radiogruppe mit `fieldset`/`legend` und Hinweis per `aria-describedby`, Region mit Überschrift |
| Verwaltung › Darstellung (Farben, Kopf je Sparte, Fuß, Schriften) | ✅ `darstellung.spec.ts` | ❌ | Felder mit sichtbarem Label, Kopf als echte Tabelle mit `th scope` und Feldnamen je Zeile; Farben zusätzlich als Text mit Kontrastwert (nicht nur Farbmuster); Fehler als `role="alert"`, Datei-Feld mit `aria-invalid`; Entfernen nur mit Bestätigungsdialog; zu helle Farben lehnt der Server ab (Kontrast ≥ 4,5 : 1) |
| Notfall (aktive Notfälle, Auslösen mit Prüfung und Vorschau, Beenden) und Verwaltung › Notfall-Texte | ✅ `notfall.spec.ts` | ❌ | Knopf „Notfall“ in der Kopfzeile als Link mit `aria-current`; Band „Notfall aktiv:“ auf jeder Seite als `role="status"` mit Wort, nicht nur Farbe; Ziel und Text als Radiogruppen mit `fieldset`/`legend`, Auswahlfelder mit Label; Vorschau als Bild mit Text als Namen; Prüfung als `role="status"`; Fehler als `role="alert"`; Auslösen und Beenden nur nach Bestätigung (roter Knopf, Dialog) |
| Bildschirme › Flotte (Kennzahlen, Filter, Tabelle, Excel-Export) | ✅ `flotte.spec.ts` | ❌ | Kennzahlen als Liste mit Namen; Filter als Links mit `aria-current`; Status als StatusChip mit Wort, Hinweise als Text; echte Tabelle mit `caption` und `th scope`, unter 640 px Karten ohne inneren Scrollbalken; Export als Link mit Verb; Sammelaktion als Formular mit sichtbaren Labels, Bestätigung mit Anzahl und Namen als `role="status"`, Senden-Knopf nennt die Anzahl, „Player neu starten“ mit rotem Knopf |
| Diagnose je Player (System, Netzwerk, Wiedergabe, Ereignisse, Fernaktionen, Screenshot, Logs) | ✅ `flotte.spec.ts`, `zusammenspiel.spec.ts` | ❌ | Reiter als Navigation mit Links und `aria-current="page"`; Werte als Beschreibungsliste; Diagramme als `figure` mit Titel und Zusammenfassung in Worten (zuletzt, niedrigster, höchster Wert), SVG `role="img"` mit derselben Beschreibung, Werte je Stunde als Tabelle in `details`; Schwelle als gestrichelte Linie **und** Text; Fehler-Ereignisse mit „Fehler:“ im Text; VPN-Problem mit „Achtung:“ im Text; Screenshot mit Alternativtext (Name und Zeit); Logs als geordnete Liste mit Zeit, Stufe in Worten und Quelle, Warnungen zusätzlich fett (nicht nur Farbe), Filter als Links mit `aria-current`, Download als Link; „Update jetzt einspielen“ (0.26.0) als Knopf mit Versionsnummer im Namen und Bestätigungsdialog, der die Folgen nennt |
| Bildschirm koppeln (Code, Gerät prüfen, anlegen) | ✅ `bildschirme.spec.ts` | ❌ | Montage als Radiogruppe mit `fieldset`/`legend`, Hinweis per `aria-describedby` |
| Gruppen, Standorte | ✅ `bildschirme.spec.ts` | ❌ | |
| Verwaltung › Datenquelle (Einstellungen, Stand, Abdeckung, Vorschau, Anzeigegruppen, Abruf-Protokoll); Gruppen › Termine aus dem Spielplan | ✅ `datenquelle.spec.ts` | ❌ | Adressfeld `type=url` mit Label, Fehler mit `aria-invalid`/`aria-describedby`; Ergebnis als StatusChip mit Wort; echte Tabellen mit `caption`; Vorschau-Auswahl als GET-Formular mit Label; Anzeigegruppen je Gruppe als `fieldset`/`legend` mit Kontrollkästchen (44 px), Speichern-Knopf mit Gruppennamen; Einlass je Bereich als Zahlenfeld mit sichtbarem Label (Bereich im Label), Fehler am Feld |
| Verwaltung › Updates (Hochladen mit Prüfung, Versionen und Freigabe, Stand je Bildschirm) | ✅ `updates.spec.ts` | ❌ | Datei-Feld mit Label und Hinweis, Fehler mit `aria-invalid`/`aria-describedby`; Fortschritt als `progress` mit Label, Abbrechen-Knopf; Prüfung und Stand als StatusChip mit Wort; Freigabe nur im Bestätigungsdialog (natives `dialog`, Auswahl mit Label, Warnung als Text); Ring je Bildschirm als Auswahl mit verstecktem Label und Speichern-Knopf; Löschen (0.26.0) nur, wo erlaubt (weggelassen statt ausgegraut), mit Bestätigungsdialog und Versionsnummer im Titel; echte Tabellen mit `caption` und `th scope`; Aktualisierung während der Prüfung über `role="status"` |
| Inhalte › Medien (Liste, Hochladen) | ✅ `inhalte.spec.ts` | ❌ | Datei-Feld mit Hinweis zu Formaten und Grenzen; Fortschritt als `progress` mit sichtbarem Label; Fehler am Feld mit `aria-invalid`; Status als Chip mit Wort („Wird umgerechnet“, „Fertig“, „Fehler“ mit Meldung) |
| Medium (Name, Fokuspunkt, Fassungen, Löschen) | ✅ `inhalte.spec.ts` | ❌ | Fokuspunkt per Klick **oder** Pfeiltasten auf der Bildfläche (Knopf mit Name, der die Werte nennt) **oder** Zahlenfelder; Rahmen der Zuschnitte durch Linienart unterschieden (durchgezogen/gestrichelt), Legende als Text; Fassungen mit Alternativtext; Videos ohne Ton, `controls` |
| Inhalte › Playlists (Liste, anlegen) | ✅ `inhalte.spec.ts` | ❌ | Zuweisung als Chip mit Wort („Entwurf“, „1 Eintrag“) |
| Playlist (Folien, Reihenfolge, Dauer, Zeitplan, Einstellungen) | ✅ `inhalte.spec.ts` | ❌ | Reihenfolge mit Pfeil-Knöpfen (kein Ziehen, 2.5.7), Name nennt Folie und Richtung; der Fokus bleibt beim Verschieben am Knopf der Folie; Dauer-Feld mit verstecktem Label je Folie und Fehler am Feld |
| Playlist-Assistent (Grunddaten, Zuweisen, Prüfen) | ✅ `inhalte.spec.ts` | ❌ | Schritte als `nav` mit geordneter Liste, aktueller Schritt mit `aria-current="step"`, erledigte als Links (zurück jederzeit); Auswahl als `fieldset`/`legend` mit Optionsfeldern und Kontrollkästchen (44 px); Gruppen mit ihren Bildschirmen im Label; Fehler als `role="alert"` und an den Feldern; Vorschau-Rahmen mit `title`, nicht fokussierbar; Warnungen zu Vorlagen-Folien (0.27.0) als Text mit „Achtung:“/„Hinweis:“ (`vorlagen.spec.ts`) |
| Playlist › Vorlage anlegen/bearbeiten (Fokus, Heute) | ✅ `vorlagen.spec.ts` | ❌ | Felder mit sichtbarem Label, Auswahl „ohne Termine“ als Radiogruppe mit `fieldset`/`legend`, Kontrollkästchen 44 px; Fehler am Feld mit `aria-invalid`/`aria-describedby`; Hinweise an der Folie in der Playlist als Text mit „Hinweis:“, nicht nur über Farbe |
| Zeitpläne (Einträge, Abschaltzeit je Gruppe) | ✅ `inhalte.spec.ts` | ❌ | Je Gruppe ein Abschnitt (Landmark mit Gruppennamen); native Zeitfelder; Überschneidung als `role="alert"` mit Name des anderen Eintrags; Beenden mit Bestätigungsdialog. Eintragsart (0.21.0) als `fieldset`/`legend` mit Optionsfeldern (44 px); Datum als natives Datumsfeld; der Hinweis zur gewählten Art ist per `aria-describedby` mit den Feldern verbunden; Art und Datum stehen als Text in der Tabelle, nicht nur als Farbe. Ausnahmen (0.22.0) als eigener Abschnitt mit Landmark; Auswahl „Gilt für“ mit `optgroup` je Bereich; Datumsfelder nativ; Wirkung als Text; Löschen mit Bestätigungsdialog |
| Zeitplan einer Gruppe (Woche, Prüfung, Zeitreise) | ✅ `inhalte.spec.ts` | ❌ | Leisten sind `aria-hidden`, dieselben Angaben stehen als Liste je Tag (Uhrzeit, Inhalt, Ebene); Ebene nie nur über Farbe (Text in der Leiste, Legende, Liste); „Ebenen“ als natives `details`/`summary` (44 px); Blättern als Links in einer `nav`; Zeitreise als GET-Formular mit nativen Feldern, Ergebnis als `role="status"`, Tabelle mit `th scope`. Vorschau-Rahmen (0.24.0) mit `title`, nicht fokussierbar – die Aussage steht als Text daneben; Format als `fieldset`/`legend` mit Optionsfeldern |
| Player-Oberfläche: Rückfall, Koppeln, Identifizieren, Testbild, Notfall (`role="alert"`, nur Text, keine Bewegung), Geräte-Info (Quer- und Hochformat) | ✅ `e2e/player/player.spec.ts` (axe-core) | ❌ | Nicht bedienbar (öffentliche Anzeige): Kontrast aus den Bildschirm-Tokens, `lang="de"`, Uhr als `time`, Sicherheitsrand 5 %, keine Bewegung außer dem weichen Folienwechsel (bei „Bewegung reduzieren“ ohne). Bilder und Videos der Redaktion haben noch keinen Alternativtext (offen). Vorlagen Fokus und Heute (`e2e/player/vorlagen.spec.ts`, axe-core): Bild mit Alternativtext aus der API, Termine als Tabelle mit verborgener Beschriftung (Fokus ab 0.28.0: „+ N“ mit verborgenem Text „weitere Termine“, Leitung als Beschreibungsliste, Farben der IT nur mit Kontrast ≥ 4,5 : 1), Titel als Überschrift, nie Text auf dem Bild, Mindestschrift 30 px (Bildnachweis 22 px laut Design-Bausteinen), Seiten statt Scrollen. Geräte-Info für die IT: per Tastatur ein- und ausblendbar (`Strg+Alt+I`, `Esc`), neu prüfen mit `T`; Prüfkette als geordnete Liste, Zustand je Schritt als Zeichen **und** Wort (für Screenreader „Fehler:“ usw.), fehlgeschlagener Schritt zusätzlich fett und umrandet; „Prüfe …“ als `role="status"`, Ausfall des Agents als `role="alert"` |
| Fehlerseite (Kein Zugriff) | ✅ `rechte.spec.ts` (Inhalt) | ❌ | axe noch nicht auf der Fehlerseite |

## Prüfpunkte

| Bereich | Prüfpunkt | Status | Notiz |
|---|---|---|---|
| Sprache | Sprache der Seite (3.1.1) | ✅ | `lang="de"`, E2E prüft das Attribut |
| Struktur | Überschriften, Landmarks (header, nav, main) | ✅ | axe-core; eine `h1` je Seite; Navigation mit Namen („Hauptbereiche“, „Unterbereiche: …“) |
| Sprunglink | Zum Inhalt springen (2.4.1) | ✅ | Erster Fokus, führt auf `main`; E2E in allen Profilen |
| Navigation | Aktueller Bereich erkennbar | ✅ | `aria-current="page"` in Haupt- und Unterleiste; Leiste scrollt nie seitwärts, unter 760 px Menü-Knopf |
| Menüs | Bereichsumschalter, Kontomenü, Menü am Handy | ⚠️ | Disclosure-Muster: Knopf mit `aria-expanded`/`aria-controls`, Esc schließt und gibt den Fokus zurück, Klick außerhalb schließt. Bereichswahl als Knöpfe mit `aria-pressed`. Screenreader-Prüfung offen |
| Dialoge | Bestätigung bei Gefährlichem („Zugang zurücksetzen“) | ⚠️ | Natives `<dialog>` mit `showModal()`: Fokus bleibt im Dialog, Esc schließt, Fokus kehrt zurück; Titel und Text über `aria-labelledby`/`aria-describedby` |
| Fokus | Fokus sichtbar (2.4.7), 3 px in `accent` | ⚠️ | Globale Regel; manuelle Prüfung offen |
| Fokus | Fokus nicht verdeckt (2.4.11) | ⚠️ | Toast unten mittig verdeckt kurz Inhalt; manuell prüfen |
| Reflow | Kein Seitwärts-Scrollen bei 320 px (1.4.10) | ✅ | E2E für Übersicht, Benutzer, Anmeldung; Tabellen werden unter 640 px zu Karten (keine inneren Scrollbalken) |
| Tabellen | Echte Tabellen | ✅ | `caption` (versteckt), `th scope="col"`/`scope="row"`; Karten am Handy behalten die Tabellensemantik, Beschriftung je Zelle per `data-label` |
| Zoom | Text bis 200 % (1.4.4) | ❌ | Manuelle Prüfung offen |
| Kontrast | Text 4,5:1, Bedienelemente 3:1 (1.4.3, 1.4.11) | ✅ | Farben aus den Design-Bausteinen; axe-core ohne Verstöße |
| Farbe | Keine Information nur über Farbe (1.4.1) | ✅ | Status als Text („Aktiv“, „Gesperrt“, „Eingeladen“); Bildschirm-Status als Chip mit Wort („Online“, „Warnung“ mit Grund, „Offline“, „Noch nie verbunden“) |
| Aktualisierung | Inhalt ändert sich ohne Zutun (Befehlsergebnis, Umrechnen von Medien) | ⚠️ | Seite lädt nur, solange ein Befehl auf sein Ergebnis wartet (höchstens 20 s) bzw. solange Medien umgerechnet werden (alle 3 s, nur bei sichtbarem Tab); Hinweis „Wird umgerechnet“ in einem `role="status"`-Bereich; Ansage für Screenreader noch prüfen |
| Ziehen | Keine Funktion nur durch Ziehen (2.5.7) | ✅ | Reihenfolge der Folien mit Pfeil-Knöpfen; Fokuspunkt auch per Tastatur und Zahlenfeld |
| Bewegung | `prefers-reduced-motion` (2.3.3) | ✅ | Global; Anmeldebild steht still (E2E prüft `animation: none`) |
| Bewegung | Anmeldeseite: weicher Folienwechsel ohne Pause-Knopf (2.2.2) | ⚠️ | **Bewusste Ausnahme** laut Spec 5.4: rein dekorativ, 12 s Zyklus, steht bei „Bewegung reduzieren“ still |
| Ziele | Klickflächen 44 px | ✅ | Knöpfe, Felder, Menüeinträge `--size-touch`; Textknöpfe („Entfernen“) ebenfalls 44 px hoch |
| Formulare | Sichtbare Labels, Fehler mit `aria-invalid`/`aria-describedby` | ✅ | Fehlermeldungen als `role="alert"`, sagen was zu tun ist; E2E prüft `aria-invalid` beim Code |
| Anmeldung | Barrierefreie Authentifizierung (3.3.8) | ✅ | Firmenkonto ohne Eingabe; lokal mit `autocomplete` (`username`, `current-password`, `new-password`, `one-time-code`), Einfügen erlaubt, Passkey als Alternative zum Code; QR-Code mit Schlüssel als Text |
| Meldungen | Toast (2.2.1, 4.1.3) | ✅ | `role="status"`, 6 s, pausiert bei Maus/Fokus, Schließen-Knopf „Meldung schließen“ (44 px), kein Fokuswechsel; Fehler sind Hinweise mit `role="alert"` |
| Seitenwechsel | Ansage bei Navigation | ✅ | SvelteKit-Ansage; ihr Verstecken steht wegen der strikten CSP in `app.css` statt inline |
| Hilfe | Hilfe an gleicher Stelle (3.2.6) | ❌ | Handbuch in der App folgt |
| Lighthouse | Barrierefreiheit ≥ 95 | ❌ | Lighthouse CI noch nicht eingerichtet |
