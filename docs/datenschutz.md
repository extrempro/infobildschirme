# Datenschutz (DSGVO)

> Vorlage. Rechtsgrundlagen, Fristen und Bewertung sind mit dem Datenschutzbeauftragten abzustimmen. Einträge mit **[OFFEN]** sind noch nicht entschieden. Die Einführung ist mitbestimmungspflichtig (Spec 16).

> **Stand:** Etappe 1, Phase 1. Die Tabellen sind angelegt, es werden noch keine Personendaten verarbeitet.

## 1. Zweck der Verarbeitung

- Anmeldung und Rechte der Personen, die Inhalte für Infobildschirme pflegen
- Nachweis von Änderungen und Aktionen (Protokoll)
- Betrieb der Player (Status, Screenshots, technische Logs) – ab Etappe 1, Phase 3

## 2. Verarbeitete personenbezogene Daten

| Daten | Tabelle | Herkunft | Zweck | Speicherdauer | Status |
|---|---|---|---|---|---|
| Anzeigename, E-Mail, Kennung beim Identity Provider (`oidc_sub`) | `benutzer` | Anmeldung (SSO) oder Einladung | Anmeldung, Zuordnung von Aktionen | solange Zugang besteht **[OFFEN]** | angelegt |
| Rollen je Bereich oder Standort | `rollen_zuweisungen` | Gruppen des Identity Providers, Einladung | Berechtigung | solange Zugang besteht | angelegt |
| Sitzung (nur Hash des Tokens), letzte Aktivität, gekürzte IP | `sitzungen` | Anmeldung | Sitzung führen, Sicherheit | bis Ablauf oder Abmeldung | angelegt |
| Aktionen (wer, wann, was, Ergebnis, vorher/nachher), gekürzte IP | `audit_log` | Anwendung | Nachweis, Sicherheit | 90 Tage, einstellbar 30–3650; stündliche Bereinigung | angelegt |
| Screenshots der Bildschirme | `screenshots` | Player | Fehlersuche | 30 Tage | Phase 3 |
| Technische Logs (ohne Personendaten) | – | Player, Server | Betrieb | 14 Tage | Phase 3 |
| Kürzel von Personen in Plänen (Bereich C) | `plaene` | Upload | Anzeige in Räumen für Beschäftigte | bis Ablauf der Gültigkeit **[OFFEN]** | Etappe 4 |

## 3. Technische und organisatorische Maßnahmen

- Zugriff nach Bereich in der Datenbank (Row Level Security), Rechte serverseitig
- Protokoll nur anhängen, Löschung nur durch die Bereinigung
- IP-Adressen im Protokoll und in Sitzungen nur gekürzt
- Verschlüsselte Sicherungen (ab Etappe 3), Geheimnisse als Docker-Secrets
- Keine Auswertung von Personen über Protokoll, Screenshots oder Logs (Vereinbarung mit dem Betriebsrat) **[OFFEN]**

## 4. Offene Punkte

- Verarbeitungsverzeichnis anlegen **[OFFEN]**
- Auftragsverarbeitung mit dem Cloud-Hoster **[OFFEN]**
- Bereich C: Verantwortlichkeit klären, falls ein eigener Träger zuständig ist **[OFFEN]**
- Vereinbarung mit dem Betriebsrat: Zweck, Leserechte und Aufbewahrung des Protokolls **[OFFEN]**
