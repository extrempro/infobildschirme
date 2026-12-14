---
id: fehler.inhalte
titel: Inhalt erscheint nicht
kurz: Eine Folie, Kampagne oder Playlist fehlt auf einem Bildschirm – die häufigsten Gründe der Reihe nach.
gruppe: Fehlersuche
---
Prüfe der Reihe nach. Die **Großansicht** zeigt, was laut Manifest laufen soll; die **Zeitreise** der Gruppe, welche Ebene gerade entscheidet.

## Der Zeitplan sagt etwas anderes
- Ein **Sonder-Eintrag**, eine **Ausnahme** oder die **Abschaltzeit** gilt gerade.
- Der Eintrag gilt an diesem Tag nicht (Tage, Gültigkeit) oder es ist kein Vorstellungstag (Eintrag „Aus dem Spielplan“).
- Der Bildschirm zeigt einen **Wegweiser** statt der Playlists (Seite des Bildschirms, „Anzeige“).

## Die Folie wird übersprungen
- **Falsches Format:** keine Hochformat-Fassung für einen Hochformat-Bildschirm (oder umgekehrt). Die Playlist nennt das an der Folie.
- **Noch in Arbeit:** Das Medium wird noch umgerechnet.
- **Nutzbar bis** ist vorbei.
- **Vorlage ohne Termine** in den gewählten Spielstätten oder im Zeitfenster.
- **Funktion abgeschaltet:** Ist z. B. „Monatsspielplan“ im Bereich aus, laufen solche Folien nicht ([Bereiche](thema:verwaltung.bereiche)).

## Eine Kampagne fehlt
- Sie läuft nur in **Standard-Einträgen**, zur gewählten Tageszeit, zwischen Start und Ende.
- Veröffentlicht „ab der nächsten Nacht“? Dann erst morgen.
- Das Material ist auf dem Gerät noch nicht vollständig geladen – die Kampagnen-Liste zeigt „bereit auf x von y“.

## Der Bildschirm hat den neuen Stand nicht
- **Offline** – siehe Flotte.
- Große Dateien noch im Download; Diagnose › Wiedergabe › Inhalte zeigt, was noch fehlt.
- **Manifest nicht gebaut:** Fehlt die Manifest-Signatur, baut der Worker keine Manifeste. Worker-Log und Übersicht prüfen.

## Spielplan-Daten fehlen oder sind alt
- [Datenquelle](/verwaltung/datenquelle): letzter Abruf und Fehler. Die Übersicht warnt, wenn die API nicht antwortet. Die Bildschirme behalten bis dahin den letzten Stand.
