---
id: vorlagen.zabbix
titel: Zabbix-Übersicht und Zabbix-Statistik
kurz: Folien mit Zahlen aus Zabbix – offene Probleme nach Schweregrad oder der Verlauf einzelner Werte, jede Minute neu.
gruppe: Folien gestalten
---

Die Zabbix-Übersicht zeigt auf den Bildschirmen, wie es um die überwachten Systeme steht; die Zabbix-Statistik zeigt den Verlauf einzelner Werte, z. B. Last oder freien Speicher. Die Zahlen holt der Server jede Minute von Zabbix; die Bildschirme fragen Zabbix nie selbst.

## Voraussetzung

Im Bereich der Playlist gibt es eine Zabbix-Datenquelle. Die IT legt sie unter Verwaltung › Datenquellen an. Ohne sie fehlt die Vorlage im Menü.

## So geht's

1. In der Playlist „Folien hinzufügen“, dann **Vorlagen** wählen.
2. „Zabbix-Übersicht …“.
3. **Datenquelle** wählen. Es stehen nur Quellen des eigenen Bereichs zur Wahl.
4. Optional einen **eigenen Titel** eintragen, sonst steht der Name der Datenquelle oben.
5. „Hinzufügen“.

## Was die Folie zeigt

- Oben Titel und **Stand** – die Uhrzeit der Zahlen.
- Sechs Kacheln: offene Probleme je Schweregrad von **Katastrophe** bis **Nicht klassifiziert**, jeweils mit Zahl und Wort.
- Die Zahl der überwachten Hosts.
- Die wichtigsten offenen Probleme mit Schweregrad, Host und Dauer, z. B. `seit 3 Std. 10 Min.` – im Querformat 4, im Hochformat 6. Was nicht passt, steht als „und … weitere Probleme“ darunter.
- Ohne offene Probleme: „Keine offenen Probleme.“

## Zabbix-Statistik

1. In der Playlist „Folien hinzufügen“, dann **Vorlagen** und „Zabbix-Statistik …“.
2. **Datenquelle** und **Zeitraum** wählen: „Letzte 6 Stunden“, „Letzte 24 Stunden“ oder „Letzte 7 Tage“.
3. Unter **Werte** erst den **Host**, dann den **Wert** wählen und „Wert übernehmen“. Bis zu 4 Werte; mit dem Papierkorb nimmst du einen wieder heraus.
4. „Hinzufügen“.

Auf der Folie bekommt jeder Wert ein eigenes Feld: Name und Host, der letzte Wert groß, darunter Minimum und Maximum im Zeitraum und der Verlauf als Linie mit Uhrzeiten (bei 7 Tagen mit Wochentag).

Die Auswahl kommt aus einer Liste, die der Server alle 15 Minuten aus Zabbix lädt (nur Werte mit Zahlen). Steht dort „Für diese Datenquelle liegen noch keine Werte vor.“, ist die Liste noch nicht geladen – kurz warten.

## Gut zu wissen

- Sind die Zahlen älter als 5 Minuten, steht darüber „Zahlen von … Uhr – Zabbix ist gerade nicht erreichbar.“ Der Bildschirm zeigt weiter den letzten Stand, auch nach einem Neustart ohne Netz.
- Gab es noch nie Zahlen, steht dort „Noch keine Zahlen von Zabbix.“
- Die Vorschau der Playlist zeigt die echten Zahlen der Datenquelle.
- Gibt es einen Wert in Zabbix nicht mehr, steht im Feld „Wert fehlt“; beim Bearbeiten heißt er „Wert gibt es in Zabbix nicht mehr“ und lässt sich entfernen.
- Eine Datenquelle, die auf einer Folie läuft, lässt sich nicht löschen. Unter Verwaltung › Datenquellen steht bei „Genutzt in“, welche Playlists sie zeigen.
