---
id: vorlagen.zabbix
titel: Zabbix-Übersicht
kurz: Folie mit den offenen Problemen aus Zabbix – nach Schweregrad, mit Hosts und Dauer, jede Minute neu.
gruppe: Folien gestalten
---

Die Zabbix-Übersicht zeigt auf den Bildschirmen, wie es um die überwachten Systeme steht. Die Zahlen holt der Server jede Minute von Zabbix; die Bildschirme fragen Zabbix nie selbst.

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

## Gut zu wissen

- Sind die Zahlen älter als 5 Minuten, steht darüber „Zahlen von … Uhr – Zabbix ist gerade nicht erreichbar.“ Der Bildschirm zeigt weiter den letzten Stand, auch nach einem Neustart ohne Netz.
- Gab es noch nie Zahlen, steht dort „Noch keine Zahlen von Zabbix.“
- Die Vorschau der Playlist zeigt die echten Zahlen der Datenquelle.
- Eine Datenquelle, die auf einer Folie läuft, lässt sich nicht löschen. Unter Verwaltung › Datenquellen steht bei „Genutzt in“, welche Playlists sie zeigen.
