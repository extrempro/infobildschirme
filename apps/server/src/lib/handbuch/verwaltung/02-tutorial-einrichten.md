---
id: tutorial.it-einrichten
titel: Einstieg 2: Einrichten in der richtigen Reihenfolge
kurz: Bereiche, Zugang, Darstellung, Datenquelle, Standorte, Gruppen, erster Player – was wovon abhängt; die Karte „Einrichtung“ auf der Übersicht hakt mit.
gruppe: Einstieg
seite: /verwaltung/bereiche | Bereiche öffnen
---
Diese Reihenfolge vermeidet Umwege, weil jeder Schritt auf dem vorigen aufbaut.

## Karte „Einrichtung“ auf der Übersicht
Für die IT steht auf der [Übersicht](/) die Karte **Einrichtung** mit den Schritten dieser Seite. Den Haken setzt die App selbst, sobald ein Schritt erledigt ist (z. B. der erste Standort angelegt oder die erste Sicherung gelaufen). Jeder offene Schritt hat einen Knopf „… öffnen“ zur passenden Seite. Anmeldung und eigene CA richtest du außerhalb der App ein (siehe `deploy/README.md`), die Karte zeigt nur, ob sie angekommen sind.

- **Überspringen**: Brauchst du einen Schritt nicht (z. B. keine Spielplan-API), zählt er danach als erledigt und steht als „Übersprungen“ in der Liste. „Wieder aufnehmen“ macht das rückgängig.
- **Ausblenden**: blendet die ganze Karte für alle in der IT aus. Unter **System** steht dann die Zeile „Einrichtung“ mit dem Knopf „Einblenden“.
- Sind alle Schritte erledigt oder übersprungen, verschwindet die Karte von selbst.

Gut zu wissen: Überspringen und Ausblenden stehen im Protokoll.

## 1. Bereiche und Funktionen
1. Unter [Verwaltung › Bereiche](/verwaltung/bereiche) die Bereiche prüfen oder anlegen.
2. Je Bereich die **Funktionen** einschalten, die er braucht: Seiten, Wegweiser, Kampagnen, Fokus-Vorlagen, Monatsspielplan, Hinweise.

## 2. Zugang
1. [SSO-Gruppen](/verwaltung/gruppen): Gruppen des Identity Providers einer Rolle und einem Bereich (bzw. Standort) zuordnen.
2. Für Partner ohne Firmenkonto: [Einladungen](/verwaltung/einladungen) als lokales Konto mit zweitem Faktor.
3. Mit [Ansicht als …](thema:verwaltung.ansicht) prüfen, was eine Rolle sieht.

## 3. Aussehen und Daten
1. [Darstellung](/verwaltung/darstellung): Logo, Farben, Kopfzeile je Sparte, Web-Adresse, Schriften.
2. [Datenquelle](/verwaltung/datenquelle): Stand der Spielplan-API und Einlass je Bereich.
3. [Notfall-Texte](/verwaltung/notfall-texte) vorbereiten.

## 4. Orte
1. [Standorte](/verwaltung/standorte) für die räumliche Ordnung und die Rolle „Bildschirme pflegen“.
2. [Bildschirmgruppen](/bildschirme/gruppen) für Bildschirme mit gleichem Programm, je Bereich.

## 5. Erster Player
1. Player mit dem Installations-Stick aufsetzen, siehe [Einstieg 3](thema:tutorial.it-player).
2. [Koppeln](thema:bildschirme.koppeln) mit Name, Standort, Gruppe und Montage.
3. Die Redaktion plant Inhalte für die Gruppe ein.

## 6. Betrieb absichern
1. [Datensicherung](/verwaltung/datensicherung) mit Kopie außer Haus prüfen.
2. [Monitoring](thema:verwaltung.monitoring) an `/metrics` anbinden.
3. Einen Player in **Ring 0** für Updates festlegen.
