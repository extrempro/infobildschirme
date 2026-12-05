# Datenschutz (DSGVO)

> Vorlage. Rechtsgrundlagen, Fristen und Bewertung sind mit dem Datenschutzbeauftragten abzustimmen. Einträge mit **[OFFEN]** sind noch nicht entschieden. Die Einführung ist mitbestimmungspflichtig (Spec 16).

> **Stand:** Etappe 1, Phase 3. Anmeldung, Konten und Bildschirme.

## 1. Zweck der Verarbeitung

- Anmeldung und Rechte der Personen, die Inhalte für Infobildschirme pflegen
- Nachweis von Änderungen und Aktionen (Protokoll)
- Betrieb der Player (Status, Screenshots, technische Logs) – ab Etappe 1, Phase 3

## 2. Verarbeitete personenbezogene Daten

| Daten | Tabelle | Herkunft | Zweck | Speicherdauer | Status |
|---|---|---|---|---|---|
| Anzeigename, E-Mail, Kennung beim Identity Provider (`oidc_sub`) | `benutzer` | Anmeldung (SSO) oder Einladung | Anmeldung, Zuordnung von Aktionen | solange Zugang besteht **[OFFEN]** | in Betrieb |
| Gruppen-Kennungen aus der letzten SSO-Anmeldung | `benutzer.idp_gruppen` | ID-Token | Rollen sofort anpassen, wenn sich die Zuordnung ändert | bis zur nächsten Anmeldung | in Betrieb |
| Passwort-Hash (Argon2id), Fehlversuche, Sperre | `benutzer` | lokale Konten | Anmeldung, Schutz vor Raten | solange Zugang besteht | in Betrieb |
| Passkeys (öffentlicher Schlüssel, Name, Zeitpunkte), TOTP-Geheimnis (verschlüsselt) | `passkeys`, `totp` | lokale Konten | zweiter Faktor | solange Zugang besteht oder bis zum Zurücksetzen | in Betrieb |
| Einladungen (Zeitpunkte, wer eingeladen hat) | `einladungen` | Verwaltung | Nachweis, Einrichtung | solange Zugang besteht **[OFFEN]** | in Betrieb |
| Laufende Anmeldeschritte | `anmeldevorgaenge` | Anmeldung | SSO, zweiter Faktor, Einrichtung | 10–30 Minuten, danach gelöscht | in Betrieb |
| Rollen je Bereich oder Standort | `rollen_zuweisungen` | Gruppen des Identity Providers, Einladung | Berechtigung | solange Zugang besteht | in Betrieb |
| Sitzung (nur Hash des Tokens), letzte Aktivität, gekürzte IP | `sitzungen` | Anmeldung | Sitzung führen, Sicherheit | bis Ablauf (30 Min. Leerlauf, max. 8 Std.) oder Abmeldung | in Betrieb |
| Aktionen (wer, wann, was, Ergebnis, vorher/nachher), gekürzte IP | `audit_log` | Anwendung | Nachweis, Sicherheit | 90 Tage, einstellbar 30–3650; stündliche Bereinigung (Auftrag folgt in Phase 4) | in Betrieb |
| Befehle an Bildschirme (wer, wann, welcher Befehl, Ergebnis) | `befehle` | Verwaltung | Nachweis, Fehlersuche | **[OFFEN]** (Aufräumen mit den Aufträgen) | in Betrieb |
| Kopplungsanfragen (Gerätekennung, gekürzte Adresse der Anfrage) | `kopplungen` | Player | Koppeln | **[OFFEN]** (wartende nach 24 Std. löschen, Auftrag folgt) | in Betrieb |
| Screenshots der Bildschirme | `screenshots` | Player | Fehlersuche | 30 Tage | Etappe 3 |
| Technische Logs (ohne Personendaten) | – | Player, Server | Betrieb | 14 Tage | Phase 3 |
| Kürzel von Personen in Plänen (Bereich C) | `plaene` | Upload | Anzeige in Räumen für Beschäftigte | bis Ablauf der Gültigkeit **[OFFEN]** | Etappe 4 |

## 3. Technische und organisatorische Maßnahmen

- Zugriff nach Bereich in der Datenbank (Row Level Security), Rechte serverseitig
- Protokoll nur anhängen, Löschung nur durch die Bereinigung
- IP-Adressen im Protokoll und in Sitzungen nur gekürzt
- Verschlüsselte Sicherungen (ab Etappe 3), Geheimnisse als Docker-Secrets
- Abgelaufene Sitzungen und Anmeldeschritte werden noch nicht regelmäßig aufgeräumt (folgt mit den Aufträgen in Phase 4) **[OFFEN]**
- Keine Auswertung von Personen über Protokoll, Screenshots oder Logs (Vereinbarung mit dem Betriebsrat) **[OFFEN]**

## 4. Offene Punkte

- Verarbeitungsverzeichnis anlegen **[OFFEN]**
- Schriften werden von der App selbst ausgeliefert (kein externer Schriftendienst)
- Auftragsverarbeitung mit dem Cloud-Hoster **[OFFEN]**
- Bereich C: Verantwortlichkeit klären, falls ein eigener Träger zuständig ist **[OFFEN]**
- Vereinbarung mit dem Betriebsrat: Zweck, Leserechte und Aufbewahrung des Protokolls **[OFFEN]**
