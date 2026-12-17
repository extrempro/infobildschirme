---
id: verwaltung.datensicherung
titel: Datensicherung
kurz: Tägliche verschlüsselte Sicherung mit Kopie außer Haus – und wie du sie prüfst.
gruppe: Betrieb
seite: /verwaltung/datensicherung | Datensicherung öffnen
---
## So geht's
1. Unter [Verwaltung › Datensicherung](/verwaltung/datensicherung) Uhrzeit (Vorgabe 03:15), Aufbewahrung (Vorgabe 14 Läufe) und den letzten Lauf prüfen.
2. „Jetzt sichern“ startet einen Lauf sofort, z. B. vor einem größeren Update.
3. Zurückspielen geht nur per Kommando bei angehaltener App – die Anleitung steht auf der Seite.

## Was gesichert wird
- Die Datenbank und die neu hinzugekommenen Mediendateien, beide verschlüsselt. Zertifikate von Gateway und Manifest-Signatur nicht – sie entstehen jederzeit neu.
- Der Schlüssel der Wurzel-CA gehört nicht in die Sicherung, sondern offline in den Passwort-Tresor; auf der Seite trägst du unter „Ablage des Wurzel-CA-Schlüssels (offline, Tresor) geprüft am“ das Datum der letzten Prüfung ein und klickst „Eintragen“.
- Player brauchen keine Sicherung: Image neu aufspielen und koppeln.

## Gut zu wissen
- Ohne Kopie außer Haus erscheint eine rote Warnung.
- Einmal im Quartal einen Restore-Test auf der Staging-Instanz machen; die Seite zeigt, wann er fällig ist.
- Das Monitoring kann die letzte erfolgreiche Sicherung über `/metrics` überwachen.
