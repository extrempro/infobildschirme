---
id: start.it
titel: Einstieg 1: Wie das System aufgebaut ist
kurz: Server, Worker, Gateway und Player – wer mit wem spricht, was offline weiterläuft und wo du hinschaust, wenn etwas fehlt.
gruppe: Einstieg
seite: /bildschirme/flotte | Flotte öffnen
---
Dieser Einstieg erklärt in drei Teilen, wie die Teile zusammenspielen. Wer das einmal verstanden hat, findet Fehler deutlich schneller.

## Die Teile
- **Server (Verwaltung):** die Weboberfläche und die API. Speichert alles in PostgreSQL; jede Abfrage sieht nur die Bereiche der angemeldeten Person (Row Level Security).
- **Worker:** erledigt die Arbeit im Hintergrund – Medien umrechnen, Spielplan abrufen, Manifeste bauen, Updates prüfen, Zertifikate erneuern, Sicherung, Aufräumen.
- **Gateway:** eigener Dienst mit eigenem TLS-Port. Die Player verbinden sich dorthin – nur ausgehend, mit Gerätezertifikat (mTLS). Über die Verbindung laufen Meldungen (alle 30 Sekunden), Befehle, Manifeste und Dateien.
- **Player:** Mini-PC am Display mit schreibgeschütztem Debian, dem **Agent** (Dienst für Verbindung, Abgleich, Messwerte, Befehle) und der **Oberfläche** im Chromium-Kiosk.

## Der Weg eines Inhalts
1. Die Redaktion ändert etwas, z. B. eine Playlist.
2. Die Datenbank meldet die Änderung, der Worker baut die **Manifeste** der betroffenen Bildschirme neu und signiert sie.
3. Das Gateway meldet dem Player die neue Version.
4. Der Agent lädt Manifest und fehlende Dateien, prüft Signatur und Prüfsummen und schaltet erst um, wenn alles vollständig ist.
5. Die Oberfläche rechnet aus dem Manifest selbst aus, was gerade läuft – nach der eigenen Uhr.

## Was offline weiterläuft
- Ohne Netz spielt der Player den **letzten vollständigen Stand** weiter. Zeitplan, Abschaltzeit, Ausnahmen, Hinweise und Termine rechnet er selbst; vergangene Termine fallen weg.
- Er bekommt aber keine Änderungen, keinen Notfall und keine Befehle. In der Verwaltung steht er als **offline**.
- Deshalb ist eine richtige Uhr wichtig: Weicht sie ab, laufen Einträge zur falschen Zeit. Die Flotte meldet Abweichungen ab 30 Sekunden.

## Wo du hinschaust
- **Übersicht** – „Braucht Aufmerksamkeit“: Zertifikate, Spielplan-API, Geräte, Player offline.
- **Bildschirme › Flotte** – Zustand aller Player auf einen Blick.
- **Diagnose** eines Players – alles über ein Gerät.
- **Verwaltung › Protokoll** – wer hat wann was geändert.
- **Monitoring** – über `/metrics` für Alarme außerhalb der App.

## Weiter
[Einstieg 2: Einrichten](thema:tutorial.it-einrichten).
