# Barrierefreiheit – WCAG 2.2 Stufe AA

Automatisch: axe-core in jedem E2E-Test (Profile Desktop, Tablet, Handy), Ziel: keine Verstöße „serious“ und „critical“ (`e2e/tests/a11y.ts`). Lighthouse CI mit Barrierefreiheit ≥ 95 folgt mit den ersten Screens der Verwaltung (Phase 2).
Automatische Tests finden nur einen Teil der Probleme. Diese Checkliste wird bei jedem neuen Screen manuell geprüft.

> **Stand:** Etappe 1, Phase 1. Es gibt nur die leere Übersicht. ✅ heißt: durch Umsetzung und automatische Tests belegt. ⚠️ heißt: umgesetzt, die manuelle Prüfung (Tastatur, Zoom, Screenreader, echte Geräte) steht aus.

Status: ✅ erfüllt · ⚠️ teilweise · ❌ offen · n/a nicht anwendbar

## Screens

| Screen | E2E mit axe-core | Manuell geprüft | Notiz |
|---|---|---|---|
| Übersicht (leer) | ✅ `e2e/tests/uebersicht.spec.ts` | ❌ | Nur Überschrift und Hinweis |

## Prüfpunkte

| Bereich | Prüfpunkt | Status | Notiz |
|---|---|---|---|
| Sprache | Sprache der Seite (3.1.1) | ✅ | `lang="de"` in `app.html`, E2E prüft das Attribut |
| Struktur | Überschriften-Hierarchie, Landmarks (header, main) | ✅ | axe-core; eine `h1` je Seite |
| Sprunglink | Zum Inhalt springen (2.4.1) | ✅ | Erster Fokus, führt per Enter auf `main`; E2E in allen Profilen |
| Fokus | Fokus sichtbar (2.4.7), 3 px in `accent` | ⚠️ | Globale Regel in `app.css`; manuelle Prüfung offen |
| Fokus | Fokus nicht verdeckt (2.4.11) | ⚠️ | Noch keine festen Leisten; erneut prüfen mit Navigation und Toasts (Phase 2) |
| Reflow | Kein Seitwärts-Scrollen bei 320 px (1.4.10) | ✅ | E2E prüft die Breite |
| Zoom | Text bis 200 % ohne Verlust (1.4.4) | ❌ | Manuelle Prüfung offen |
| Kontrast | Text 4,5:1, Bedienelemente 3:1 (1.4.3, 1.4.11) | ✅ | Farben aus den Design-Bausteinen; axe-core ohne Verstöße |
| Farbe | Keine Information nur über Farbe (1.4.1) | n/a | Noch keine Status-Anzeigen |
| Bewegung | `prefers-reduced-motion` beachtet (2.3.3) | ✅ | Globale Regel in `app.css` |
| Bewegung | Anmeldeseite: weicher Folienwechsel ohne Pause-Knopf (2.2.2) | n/a | **Bewusste Ausnahme** laut Spec 5.4; wird mit der Anmeldeseite (Phase 2) geführt |
| Ziele | Klickziele 44 px (2.5.8 und Design-Regel) | n/a | Noch keine Bedienelemente außer dem Sprunglink (44 px) |
| Formulare | Labels, Fehler mit `aria-invalid`/`aria-describedby` | n/a | Ab Phase 2 |
| Anmeldung | Barrierefreie Authentifizierung (3.3.8): Einfügen erlaubt, `autocomplete` | n/a | Ab Phase 2 |
| Meldungen | Toasts mit `role="status"`/`role="alert"`, 6 s, pausieren, schließbar (2.2.1, 4.1.3) | n/a | Ab Phase 2 |
| Hilfe | Hilfe an gleicher Stelle (3.2.6) | ❌ | Handbuch in der App folgt |
