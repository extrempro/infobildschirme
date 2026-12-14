---
id: verwaltung.updates
titel: Updates der Player
kurz: Image bauen oder hochladen, prüfen, in Ringen freigeben – mit automatischem Zurücksetzen.
gruppe: Betrieb
seite: /verwaltung/updates | Updates öffnen
---
Ein Image-Update ersetzt das ganze System des Players. Es wird in die freie der zwei Systempartitionen geschrieben; Kopplung, VPN und Inhalte bleiben.

## So geht's
1. Unter [Verwaltung › Updates](/verwaltung/updates) „Image bauen“ (Update-Paket für die Version des Servers) oder „Paket hochladen“.
2. Der Worker prüft Aufbau und Prüfsummen und signiert das Paket. Danach steht es auf „Bereit zur Freigabe“.
3. Für **Ring 0** (Staging) freigeben, nach einem Tag ohne Probleme **Ring 1** (Pilot), dann **Ring 2** (alle).
4. Die Karte **Im Rollout** zeigt je Ring aktuell, bereit, lädt, Fehler, zurückgesetzt.

## Was auf dem Player passiert
1. Laden und Einspielen zwischen 1 und 3 Uhr, danach Neustart in die neue Version.
2. **Gesundheitsprüfung:** Binnen 10 Minuten muss die Oberfläche laufen und das Gateway erreicht sein (oder ohne Netz das letzte Manifest spielen).
3. Klappt das dreimal nicht, startet der Player wieder die vorige Version – „zurückgesetzt“.

## Gut zu wissen
- Den Ring eines Bildschirms stellst du in der Tabelle „Stand je Bildschirm“ ein (anhaken, „Ring ändern“). Vorgabe Ring 2.
- **Update jetzt einspielen** für einen Bildschirm in seiner Zeile, für mehrere als Sammelaktion der Flotte – nur für freigegebene Versionen.
- Die Seite warnt, wenn du einen Ring überspringst oder der vorige Ring Probleme meldet.
- Der Installations-Stick aus „Image bauen“ bleibt 24 Stunden zum Herunterladen.
- Debian-Pakete kommen unabhängig davon nachts per unattended-upgrades.
