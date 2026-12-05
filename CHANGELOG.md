# Änderungen

Alle nennenswerten Änderungen an der App. Versionen nach [SemVer](https://semver.org/lang/de/), Aufbau nach [Keep a Changelog](https://keepachangelog.com/de/1.1.0/). Reine Änderungen am Repository (CI, Werkzeuge) stehen nicht hier.

## [Unveröffentlicht]

## [0.1.0] – 2026-12-05

Etappe 1: Grundgerüst. Ein gekoppelter Player spielt eine Playlist, auch ohne Netz (Spec 19).

### Hinzugefügt

- **Anmeldung:** mit Firmenkonto (OIDC, Rollen aus Gruppen des Identity Providers) und mit lokalem Konto per Einladung (Passwort und Pflicht zum zweiten Faktor: Passkey oder Authenticator-App). Sitzungen mit 30 Minuten Leerlauf, höchstens 8 Stunden.
- **Bereiche und Rollen:** Öffentlich, Intern, Bereich C; Rollen Verwaltung, Bildschirme pflegen, Redaktion, Notfall auslösen, Lokale Redaktion. Zugriff je Bereich in der Datenbank (Row Level Security). Bereichsumschalter im Kopf.
- **Verwaltung:** Benutzer, Einladungen, Zuordnung von SSO-Gruppen, Standorte, Gruppen.
- **Bildschirme:** Koppeln per Code vom Display, eigene Zertifizierungsstelle (Gerätezertifikate), Liste mit Status (Online, Warnung, Offline, Noch nie verbunden, Gesperrt), Detail mit Messwerten, Befehle (Seite neu laden, Player neu starten, Identifizieren) mit Ergebnis, Gerät sperren.
- **Player-Gateway:** eigener Dienst mit gegenseitiger Zertifikatsprüfung (mTLS); Heartbeat, Befehle, Meldung neuer Manifest-Versionen, Manifest und Dateien für die Player.
- **Inhalte:** Bilder und Videos hochladen (am Inhalt geprüft), Bilder werden quer und hoch um einen Fokuspunkt zugeschnitten, Videos ohne Ton in H.264 bis 1080p umgerechnet. Playlists mit Folien, Reihenfolge per Pfeil-Knöpfen, Dauer je Bild.
- **Zeitpläne:** je Gruppe Abschaltzeit (auch „Am Wochenende aus“) und tägliche Einträge mit Uhrzeit; Überschneidungen werden abgelehnt, Einträge in der Abschaltzeit ergeben eine Warnung.
- **Manifest:** je Bildschirm signiert (eigenes Zertifikat), neue Version nur bei geänderten Inhalten, gebündelt gebaut.
- **Hintergrundaufträge:** Medien umrechnen, Manifeste bauen, Protokoll bereinigen, Kopplungen, Sitzungen und ungenutzte Dateien aufräumen.
- **Protokoll:** Aktionen mit Person, Bereich, Ergebnis und vorher/nachher; nur anhängen, Aufbewahrung 90 Tage (einstellbar).
- **Player-Agent:** koppelt das Gerät, hält die Verbindung zum Gateway, lädt Manifest und Dateien geprüft und fortsetzbar, liefert die Oberfläche an den Kiosk, führt Befehle aus, startet den Kiosk bei Hängern neu, schaltet das Display in der Abschaltzeit aus (HDMI-CEC, wo vorhanden).
- **Player-Oberfläche:** spielt aus dem lokalen Manifest und rechnet selbst aus, was läuft; Abschaltzeit, Rückfall mit Logo, Uhr und Datum, Kopplungscode, Identifizieren; spielt ohne Netz den letzten Stand weiter.
- **Player-Image:** Definition für Debian 13 mit cage und Chromium-Kiosk, schreibgeschützter Systempartition und automatischen Updates (noch nicht auf Hardware geprüft).

[Unveröffentlicht]: https://github.com/extrempro/infobildschirme/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/extrempro/infobildschirme/releases/tag/v0.1.0
