---
id: vorlagen.zabbix
titel: Zabbix-Übersicht, -Statistik und -Karte
kurz: Folien mit Zahlen aus Zabbix – offene Probleme, der Verlauf einzelner Werte oder eine eigene Karte mit dem Zustand der Hosts.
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

## Zabbix-Karte

Eine eigene Karte, z. B. ein Netzplan oder ein Grundriss: Hosts aus Zabbix auf einem Bild aus den Medien oder auf einem Raster, mit Linien verbunden.

1. In der Playlist „Folien hinzufügen“, dann **Vorlagen** und „Zabbix-Karte …“.
2. **Datenquelle**, **Format** (Querformat oder Hochformat) und **Hintergrund** wählen. Als Hintergrund gehen fertige Bilder des Bereichs, die es im gewählten Format gibt; sonst „Kein Bild (Raster)“.
3. Unter **Host hinzufügen** den Host suchen und wählen, dann „Host übernehmen“. Bis zu 60 Hosts.
4. Hosts an ihren Platz bringen: anklicken und ziehen, oder mit `Tab` wählen und mit den Pfeiltasten verschieben (mit `Umschalt` in Schritten von 5 %). Genau geht es mit **Von links (%)** und **Von oben (%)**.
5. Für Linien den Host wählen, bei **Verbinden mit** den anderen Host wählen und „Verbindung anlegen“.
6. Optional eine **Beschriftung** je Host, sonst steht der Name aus Zabbix dort.
7. „Hinzufügen“.

Auf dem Bildschirm zeigt jeder Host seinen Zustand: ein Haken bei keinem Problem, bei Problemen ein Ausrufezeichen mit dem schwersten Schweregrad als Wort, z. B. **Hoch**. Linien zu Hosts mit Problemen sind gestrichelt. Unten steht die Zusammenfassung, z. B. „1 Host mit Problemen · 12 ohne Problem“.

## Gut zu wissen

- Sind die Zahlen älter als 5 Minuten, steht darüber „Zahlen von … Uhr – Zabbix ist gerade nicht erreichbar.“ Der Bildschirm zeigt weiter den letzten Stand, auch nach einem Neustart ohne Netz.
- Gab es noch nie Zahlen, steht dort „Noch keine Zahlen von Zabbix.“
- Die Vorschau der Playlist zeigt die echten Zahlen der Datenquelle.
- Gibt es einen Wert in Zabbix nicht mehr, steht im Feld „Wert fehlt“; beim Bearbeiten heißt er „Wert gibt es in Zabbix nicht mehr“ und lässt sich entfernen.
- Hosts, die es in Zabbix nicht mehr gibt, stehen im Editor mit „gibt es in Zabbix nicht mehr“ und auf dem Bildschirm mit „Fehlt in Zabbix“. Entferne sie oder setze einen anderen Host.
- Die Positionen gelten für das Format der Karte. Läuft die Folie auf einem Bildschirm im anderen Format, steht die Karte verkleinert in der Mitte.
- Eine Datenquelle, die auf einer Folie läuft, lässt sich nicht löschen. Unter Verwaltung › Datenquellen steht bei „Genutzt in“, welche Playlists sie zeigen.
