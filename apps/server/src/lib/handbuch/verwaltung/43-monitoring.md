---
id: verwaltung.monitoring
titel: Monitoring und Alarme
kurz: Die App alarmiert nicht selbst – sie liefert Messwerte je Bildschirm an euer Monitoring.
gruppe: Betrieb
---
In der App gibt es bewusst keine Alarme und keine Grenzwert-Seite. Alarme richtest du im Monitoring ein.

## So geht's
1. Auf dem Server `METRICS_TOKEN` setzen. Ohne Token ist der Endpunkt aus.
2. Das Monitoring fragt `/metrics` mit dem Token als Bearer ab.
3. Grenzen wie in der Flotte einrichten, z. B. offline über 15 Minuten während der Sendezeit, Paketverlust über 5 %, SSD-Verschleiß ab 80 %.

## Was geliefert wird
- Je Bildschirm (Kürzel, Name, Gruppe): Verbindung, Messwerte der Diagnose, Zahl der Hinweise. Nicht gemeldete Werte fehlen.
- Geräte mit „Kopplung nötig“ oder bald abgelaufenem Zertifikat.
- Letzter Spielplan-Abruf, letzte erfolgreiche Sicherung, Kopie außer Haus.

## Gut zu wissen
- Die Anleitung zur Einbindung steht in der Betriebsdokumentation (`deploy/README.md`).
