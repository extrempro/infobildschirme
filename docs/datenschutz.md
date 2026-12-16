# Datenschutz (DSGVO)

> Vorlage. Rechtsgrundlagen, Fristen und Bewertung sind mit dem Datenschutzbeauftragten abzustimmen. Einträge mit **[OFFEN]** sind noch nicht entschieden. Die Einführung ist mitbestimmungspflichtig (Spec 16).

> **Stand:** Etappen 1 bis 3 umgesetzt (Dezember 2026).

## 1. Zweck der Verarbeitung

- Anmeldung und Rechte der Personen, die Inhalte für Infobildschirme pflegen
- Nachweis von Änderungen und Aktionen (Protokoll)
- Betrieb der Player (Status, Screenshots, technische Logs)

## 2. Verarbeitete personenbezogene Daten

| Daten | Tabelle | Herkunft | Zweck | Speicherdauer | Status |
|---|---|---|---|---|---|
| Anzeigename, E-Mail, Kennung beim Identity Provider (`oidc_sub`) | `benutzer` | Anmeldung (SSO) oder Einladung | Anmeldung, Zuordnung von Aktionen | bis zum Löschen durch die IT (Verwaltung › Benutzer); Firmenkonten ohne Rolle auf Wunsch automatisch nach 30–730 Tagen ohne Anmeldung (Spec 5.2a). Das Protokoll behält den Namen bis zu seiner Aufbewahrungsfrist | in Betrieb |
| Gruppen-Kennungen aus der letzten SSO-Anmeldung | `benutzer.idp_gruppen` | ID-Token | Rollen sofort anpassen, wenn sich die Zuordnung ändert | bis zur nächsten Anmeldung | in Betrieb |
| Passwort-Hash (Argon2id), Fehlversuche, Sperre | `benutzer` | lokale Konten | Anmeldung, Schutz vor Raten | solange Zugang besteht | in Betrieb |
| Passkeys (öffentlicher Schlüssel, Name, Zeitpunkte), TOTP-Geheimnis (verschlüsselt) | `passkeys`, `totp` | lokale Konten | zweiter Faktor | solange Zugang besteht oder bis zum Zurücksetzen | in Betrieb |
| Einladungen (Zeitpunkte, wer eingeladen hat) | `einladungen` | Verwaltung | Nachweis, Einrichtung | solange Zugang besteht **[OFFEN]** | in Betrieb |
| Laufende Anmeldeschritte | `anmeldevorgaenge` | Anmeldung | SSO, zweiter Faktor, Einrichtung | 10–30 Minuten, danach stündlich gelöscht | in Betrieb |
| Rollen je Bereich oder Standort | `rollen_zuweisungen` | Gruppen des Identity Providers, Einladung | Berechtigung | solange Zugang besteht | in Betrieb |
| Sitzung (nur Hash des Tokens), letzte Aktivität, gekürzte IP | `sitzungen` | Anmeldung | Sitzung führen, Sicherheit | bis Ablauf (30 Min. Leerlauf, max. 8 Std.) oder Abmeldung; abgelaufene stündlich gelöscht | in Betrieb |
| Aktionen (wer, wann, was, Ergebnis, vorher/nachher), gekürzte IP | `audit_log` | Anwendung | Nachweis, Sicherheit | 90 Tage, einstellbar 30–3650; stündliche Bereinigung (`protokoll.bereinigen`) | in Betrieb |
| Befehle an Bildschirme (wer, wann, welcher Befehl, Ergebnis) | `befehle` | Verwaltung | Nachweis, Fehlersuche | **[OFFEN]** (Aufräumen mit den Aufträgen) | in Betrieb |
| Kopplungsanfragen (Gerätekennung, gekürzte Adresse der Anfrage) | `kopplungen` | Player | Koppeln | wartende und abgelehnte nach 24 Std. gelöscht (`kopplungen.aufraeumen`); bestätigte **[OFFEN]** | in Betrieb |
| Bilder und Videos (können Personen zeigen); wer hochgeladen hat | `medien`, `dateien`, Volume `medien` | Redaktion (Upload) | Anzeige auf den Bildschirmen | bis zum Löschen durch die Redaktion; Dateien ohne Verwendung einen Tag danach. Ablauf der Bildrechte („Rechte bis“) bisher nur bei Kampagnen **[OFFEN]** | in Betrieb |
| Namen aus dem Spielplan (Leitungsteam, Besetzung, musikalische Leitung, Bildnachweis) | `spielplan_produktionen`, `spielplan_termine`, Manifest (Leitungsteam, Besetzung und Bildnachweis der eingeplanten Produktionen) | Spielplan-API (öffentlicher Spielplan) | Anzeige auf den Bildschirmen (Spec 16: erlaubt) | solange die API sie liefert; Termine verschwinden mit dem nächsten Abruf, nicht mehr gelieferte Produktionen bleiben ohne Termine **[OFFEN: Löschfrist]** | in Betrieb |
| Produktionsbilder der Spielplan-API (können Personen zeigen) | `spielplan_bilder`, Dateien, Manifest | Spielplan-API (öffentlicher Spielplan) | Anzeige auf den Bildschirmen | bis die Produktion kein Bild mehr hat oder entfernt wird; Dateien nach einem Tag ohne Verweis gelöscht | in Betrieb |
| Problem- und Host-Namen aus Zabbix (in der Regel Systemnamen; ein Problemtext kann im Einzelfall einen Benutzernamen enthalten) (0.113.0) | `datenquellen.stand`, Antwort `/v1/live`, `live.json` auf dem Player | Zabbix (nur die Host-Gruppen, die der API-Benutzer lesen darf) | Anzeige auf Bildschirmen des Bereichs der Quelle (in der Regel IT) | jede Minute überschrieben; auf dem Player bis zur nächsten Antwort | in Betrieb |
| Namen von Firewalls, Schnittstellen und SD-WAN-Prüfungen, Standort-Tag, Messwerte der Leitungen (0.116.0) | `datenquellen.stand`, Antwort `/v1/live`, `live.json` auf dem Player | Zabbix (Vorlage „FortiGate by SNMP“) | Anzeige auf Bildschirmen des Bereichs der Quelle | jede Minute überschrieben | in Betrieb; keine Personendaten |
| Name, Standort-Tag, Auslastung, Laufzeit, HA und schwerster Schweregrad je Firewall (0.117.0) | `datenquellen.stand`, Antwort `/v1/live`, `live.json` auf dem Player | Zabbix (Vorlage „FortiGate by SNMP“) | Anzeige auf Bildschirmen des Bereichs der Quelle | jede Minute überschrieben | in Betrieb; keine Personendaten |
| Namen der Access Points, Standort-Tag, Zahl verbundener Geräte je Standort (0.118.0) | `datenquellen.stand`, Antwort `/v1/live`, `live.json` auf dem Player | Zabbix (Vorlage „FortiGate by SNMP“) | Anzeige auf Bildschirmen des Bereichs der Quelle | jede Minute überschrieben | in Betrieb; nur Anzahlen, keine Geräte- oder Personendaten |
| Namen der Host-Gruppen, Anzahl Hosts je Schweregrad, Hostnamen und Auslastung der fünf höchsten Werte (0.119.0) | `datenquellen_gruppen`, `datenquellen.stand`, Antwort `/v1/live`, `live.json` auf dem Player | Zabbix | Auswahl in der Redaktion, Anzeige auf Bildschirmen des Bereichs der Quelle | Katalog alle 15 Minuten, Stand jede Minute überschrieben | in Betrieb; Systemnamen, keine Personendaten |
| Namen der Firewalls und VPN-Tunnel, Standort-Tag, Zustand je Tunnel, Zuordnung der Folie (0.120.0) | `datenquellen_tunnel`, `datenquellen.stand`, `folien.einstellungen`, Antwort `/v1/live`, Manifest | Zabbix, Redaktion | Zuordnung im Editor, Anzeige auf Bildschirmen des Bereichs der Quelle | Katalog alle 15 Minuten, Stand jede Minute überschrieben | in Betrieb; keine Personendaten |
| Abruf-Protokoll der Spielplan-API (Zeit, Ergebnis, Anzahlen, ohne Personendaten) | `api_abrufe` | Worker | Betrieb, Fehlersuche | 30 Tage | in Betrieb |
| Beschreibung einer Gruppe (Freitext, z. B. wo die Bildschirme hängen; keine Personendaten vorgesehen) und Terminarten mit Anzahl (ohne Personendaten) | `gruppen.beschreibung`, `terminarten` | IT, Worker | Verwaltung der Bildschirme, Ausblenden von Terminarten | solange die Gruppe besteht; Terminarten bleiben mit Anzahl 0, wenn die API sie nicht mehr liefert | in Betrieb |
| Bereiche (Name, Kürzel, Beschreibung, Funktionen, Archiv) und Mitnutzung von Bildschirmen (Bereich, Playlist, Zeitfenster; wer angelegt hat) | `bereiche`, `bildschirm_mitnutzung` | Verwaltung (IT) | Aufteilung der Inhalte, Sendezeit anderer Bereiche | bis zum Löschen; keine Personendaten außer der Kennung der anlegenden Person | in Betrieb |
| Wegweiser (Ebenen, Symbole, Schaltungen, Zeitpläne; wer geschaltet hat nur im Protokoll) | `wegweiser*` | Redaktion | Anzeige auf ausgewählten Bildschirmen | bis zum Löschen durch die Redaktion | in Betrieb |
| Hinweise des Personals (Titel, Text, Symbol, Art, ab/bis, Orte; Freitext, keine Personendaten vorgesehen; wer angelegt/geändert/beendet hat nur im Protokoll) und Vorlagen der Redaktion | `hinweise`, `hinweis_gruppen`, `hinweis_vorlagen` | Redaktion, Rolle „Hinweise schreiben“ | Anzeige auf den Bildschirmen der gewählten Gruppen | abgelaufene Hinweise 30 Tage, dann löscht der Worker; Vorlagen bis zum Löschen | in Betrieb |
| Fußleisten (Name, drei Plätze, bis zu drei kurze Texte – Freitext, keine Personendaten vorgesehen; wer angelegt hat als Kennung) und ihre Wahl an Playlists | `fussleisten`, `playlists.fussleiste_id` | Redaktion | Anzeige unter den Folien einer Playlist | bis zum Löschen; keine Personendaten außer der Kennung der anlegenden Person | in Betrieb |
| Gruppensuche: Zugriffstoken der IT-Person für das Verzeichnis (delegiert) und Suchtreffer (Gruppenname, Beschreibung, Kennung – keine Mitglieder) | nur Arbeitsspeicher des Servers; Protokoll `gruppensuche_verbunden` | IT | Kennung einer Gruppe für eine Zuordnung finden | Token höchstens 1 Stunde bzw. bis Neustart; Treffer nur für die Anzeige | in Betrieb |
| Manifeste je Bildschirm (Namen von Bildschirm, Playlists, keine Personendaten) | `manifeste` | Worker | Abspielen auf dem Player | jeweils der aktuelle Stand | in Betrieb |
| Daten auf dem Player: Geräteschlüssel, Zertifikat, Manifest, Medien, technische Logs (journald) | Datenpartition des Players | Kopplung, Synchronisation | Abspielen ohne Netz | Medien bis 7 Tage nach der letzten Verwendung; keine Personendaten außer Abgebildeten in Medien. Datenpartition verschlüsselt (LUKS2, Schlüssel im TPM, nur mit Secure Boot; ab 0.123.0 für neu installierte Geräte, ältere nach Neuinstallation) | in Betrieb |
| Verlauf der Messwerte je Bildschirm (Temperatur, Speicher, Signal, Laufzeit, Latenz, Arbeitsspeicher, CPU-Last; im letzten Stand auch Uhr-Abweichung, Startgrund, HDMI-Modell des Bildschirms, Zähler der Oberfläche und Ergebnis der Bildprüfung – die Bildschirmfotos der Prüfung bleiben im Speicher des Players und werden nicht gespeichert oder übertragen –, Netz-, Hardware- und Sync-Kennzahlen des Geräts, auch über `/metrics` an das Monitoring der IT (nur mit Token, ohne Adressen); auf Anforderung oder bei hoher Last die Namen der größten Programme mit Speicher und CPU – technische Programmnamen, im Protokoll wie andere Geräteereignisse; ohne Personendaten); letzter Stand von Netz (Geräte-IP, Router, VPN-Zustand) und Wiedergabe (Playlist, Folie) | `player_messwerte` | Player (Heartbeat) | Fehlersuche (Diagnose) | 14 Tage (`messwerte.bereinigen`, stündlich) | in Betrieb |
| Notfälle (Text, Ziel, wer ausgelöst und beendet hat, Zeiten) und Notfall-Vorlagen | `notfaelle`, `notfall_texte`, Protokoll | Rolle Notfall, IT | Sicherheit, Nachweis | Notfälle bleiben als Nachweis **[OFFEN: Löschfrist]**; Protokoll nach Aufbewahrung | in Betrieb |
| Screenshots der Bildschirme (was öffentlich angezeigt wird; nur auf Anforderung der IT) | `screenshots` | Player | Fehlersuche | 30 Tage (`diagnose.bereinigen`, täglich) | in Betrieb – Nutzung erst nach Vereinbarung mit dem Betriebsrat |
| Technische Logs (ohne Personendaten): Logs der Player auf Anforderung der IT (eigene Dienste, VPN, Netz, Kernel-Warnungen der letzten Stunde) | `player_logs`; Server: Monitoring | Player, Server | Fehlersuche, Betrieb | 14 Tage (`diagnose.bereinigen`) | in Betrieb – Nutzung erst nach Vereinbarung mit dem Betriebsrat |
| Sicherungen: Kopie der ganzen Datenbank und aller Dateien (damit alle Daten dieser Liste), verschlüsselt | Volume `sicherung`, Object Storage des Hosters (Kopie außer Haus), `sicherungen` | Worker | Wiederherstellung nach Ausfall | Anzahl Läufe (Vorgabe 14, einstellbar 3–365); Gelöschtes verschwindet aus den Sicherungen erst mit dem Ablauf der Läufe, die es noch enthalten | in Betrieb |
| Kürzel von Personen in Plänen (Bereich C) | `plaene` | Upload | Anzeige in Räumen für Beschäftigte | bis Ablauf der Gültigkeit **[OFFEN]** | Etappe 4 |

## 3. Technische und organisatorische Maßnahmen

- Zugriff nach Bereich in der Datenbank (Row Level Security), Rechte serverseitig
- Protokoll nur anhängen, Löschung nur durch die Bereinigung
- IP-Adressen im Protokoll und in Sitzungen nur gekürzt
- Verschlüsselte Sicherungen (GnuPG, AES-256; Passphrase getrennt im Passwort-Tresor), Geheimnisse als Docker-Secrets; Kopie außer Haus nur verschlüsselt (Auftragsverarbeitung mit dem Hoster)
- Abgelaufene Sitzungen und Anmeldeschritte werden stündlich gelöscht (`anmeldung.aufraeumen`)
- Der **Bildnachweis** eines Mediums (optional) kann den Namen einer Fotografin oder eines Fotografen enthalten. Er dient dem Nachweis der Nutzungsrechte (berechtigtes Interesse/Vertrag), ist nur für Berechtigte des Bereichs sichtbar, geht nicht auf die Bildschirme und wird mit dem Medium gelöscht. Wer ein Medium ersetzt, steht im Protokoll.
- Hochgeladene Bilder werden neu kodiert; Metadaten (EXIF, z. B. Ort und Kamera) und bei Videos die Tonspur werden entfernt. Die Originale bleiben bis zum Löschen des Mediums in der Medienablage (für neue Zuschnitte)
- „Ansicht als …“: Die IT sieht nur, was sie mit ihrer Rolle ohnehin sehen darf, aus Sicht eines Kontos (nur lesen, höchstens 30 Minuten, Beginn und Ende im Protokoll). Keine Einsicht in Zugangsdaten, Passkeys, zweite Faktoren oder Sitzungen des Kontos. Für die Vereinbarung mit dem Betriebsrat aufnehmen **[OFFEN]**
- Keine Auswertung von Personen über Protokoll, Screenshots oder Logs (Vereinbarung mit dem Betriebsrat) **[OFFEN]**

## 4. Offene Punkte

- Verarbeitungsverzeichnis anlegen **[OFFEN]**
- Schriften werden von der App selbst ausgeliefert (kein externer Schriftendienst)
- Auftragsverarbeitung mit dem Cloud-Hoster **[OFFEN]**
- Bereich C: Verantwortlichkeit klären, falls ein eigener Träger zuständig ist **[OFFEN]**
- Bildrechte und Einwilligungen abgebildeter Personen: Verantwortung der Redaktion; Feld „Rechte bis“ mit automatischem Ausblenden gibt es bisher nur bei Kampagnen **[OFFEN]**
- Vereinbarung mit dem Betriebsrat: Zweck, Leserechte und Aufbewahrung des Protokolls **[OFFEN]**
