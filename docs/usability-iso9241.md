# Gebrauchstauglichkeit – ISO 9241

Prüfung bei jedem größeren Feature und vor jedem Minor-Release. Grundlage: ISO 9241-110 (Interaktionsprinzipien) und ISO 9241-11 (Effektivität, Effizienz, Zufriedenstellung, Messung vor Version 1.0).

> **Stand:** Etappe 1, Phase 3. Anmeldung, Benutzerverwaltung und Koppeln selbst geprüft; Prüfung mit Testpersonen steht aus.

Status: ✅ erfüllt · ⚠️ teilweise · ❌ offen

## ISO 9241-110 – Interaktionsprinzipien

| Prinzip | Prüffrage | Status | Notiz |
|---|---|---|---|
| Aufgabenangemessenheit | Erledigt jede Rolle ihre Aufgabe ohne unnötige Schritte (Redaktion: Playlist veröffentlichen; IT: Bildschirm koppeln)? | ❌ | |
| Selbstbeschreibungsfähigkeit | Ist jederzeit klar, wo man ist, was ein Status bedeutet und was ein Bildschirm gerade zeigt? | ❌ | |
| Erwartungskonformität | Sehen gleiche Dinge gleich aus und verhalten sich gleich (Design-Bausteine)? | ❌ | |
| Erlernbarkeit | Kommt die Redaktion ohne Schulung zurecht? Hilft das Handbuch je Rolle? | ❌ | |
| Steuerbarkeit | Kann man abbrechen, zurückgehen, Änderungen vor dem Veröffentlichen prüfen (Vorschau)? | ❌ | |
| Robustheit gegen Benutzungsfehler | Werden Fehler verhindert (Prüfung von Zeitplänen, Bestätigung bei Gefährlichem)? Sagen Fehlermeldungen, was zu tun ist? | ❌ | |
| Benutzerbindung | Ist die Oberfläche ruhig und klar? Gibt es Rückmeldungen nach Aktionen? | ❌ | |

## Features

| Feature | Etappe/Phase | Geprüft am | Ergebnis |
|---|---|---|---|
| Anmeldung (SSO, lokal mit zweitem Faktor) | 1 / 2 | 05.12.2026 (selbst) | Aufgabenangemessen: Firmenkonto mit einem Klick, lokales Konto aufgeklappt hinter einem Knopf. Selbstbeschreibend: Zustände „abgemeldet“ und „abgelaufen“ mit eigener Überschrift, Rückkehr zur Seite. Fehlerrobust: Meldungen sagen, was zu tun ist, verbleibende Versuche vor der Sperre werden genannt. Offen: Prüfung mit Testpersonen |
| Einladung und Einrichtung | 1 / 2 | 05.12.2026 (selbst) | Zwei Schritte (Passwort, zweiter Faktor), Passkey oder App frei wählbar, QR-Code mit Schlüssel als Text. Link wird nur einmal gezeigt, mit „Link kopieren“. Offen: Prüfung mit einer externen Testperson |
| Bildschirm koppeln | 1 / 3 | 05.12.2026 (selbst) | Drei sichtbare Schritte (Code, Gerät prüfen, anlegen). Code unempfindlich gegen Groß-/Kleinschreibung und Leerzeichen, ohne verwechselbare Zeichen. Gerät wird vor dem Anlegen angezeigt (Kennung, Netz, Zeit). Fehlende Gruppen oder Standorte werden vorher mit Link genannt. Offen: Test mit echtem Display |
| Bildschirm-Detail und Befehle | 1 / 3 | 05.12.2026 (selbst) | Status mit Wort und Grund, Befehle als Knöpfe mit Verben, Ergebnis erscheint ohne Neuladen. Sperren nur mit Bestätigung. Flottenbefehle (12/2026) als Sammelaktion mit Anzahl und Namen vor dem Senden. Ausmustern (12/2026) nur mit Bestätigung, der Dialog nennt Name und Kürzel und dass es nicht rückgängig zu machen ist; danach Rückmeldung in der Liste. Gruppe wechseln (12/2026) direkt am Bildschirm, mit Hinweis, dass die Gruppe die Zeitpläne bestimmt; die Rückmeldung nennt die neue Gruppe. Zeitpläne nennen je Gruppe ihre Bildschirme mit Kürzel. |
| Notfall | 2 | 10.12.2026 (selbst) | Aufgabenangemessen: ein Knopf in der Kopfzeile, Vorlagen zuerst, Ziel in drei Stufen. Selbstbeschreibend: Vorschau im Bildschirm-Format, die Prüfung nennt die Bildschirme und wer die Meldung nicht zeigt (offline, ältere Version). Fehlerrobust: zweistufig mit Bestätigung, Band „Notfall aktiv“ auf jeder Seite, Beenden mit Rückfrage. Offen: Probe mit Brandschutz und Sicherheitsbeauftragten |
| Flotte & Diagnose | 3 | 10.12.2026 (selbst) | Aufgabenangemessen: Kennzahlen und Filter „Nur mit Hinweisen“ führen direkt zu den Playern, die Aufmerksamkeit brauchen; Diagnose mit einem Klick aus der Flotte oder dem Bildschirm. Selbstbeschreibend: Hinweise in Worten („Keine Meldung seit mehr als 5 Minuten“, „Update … fehlgeschlagen“), Schwellen an den Werten und in den Diagrammen. Steuerbar: Reiter verlinkbar, Rückweg zur Flotte und zum Bildschirm. Fehlerrobust: Befehle an Offline-Player werden angekündigt. Steuerbar: Display aus hält, bis „Display an“; die Knöpfe erscheinen nur, wenn das Gerät HDMI-CEC hat (keine Knöpfe, die nicht funktionieren können). Offen: Prüfung mit der IT |
| Medien hochladen und Fokuspunkt | 1 / 4 | 05.12.2026 (selbst) | Aufgabenangemessen: Name wird aus dem Dateinamen vorbelegt, Fortschritt mit Abbrechen, Umrechnen läuft im Hintergrund und die Liste aktualisiert sich. Selbstbeschreibend: Formate und Grenzen am Feld, Vorschau zeigt beide Zuschnitte mit Rahmen, Hinweis bei zu kleinen Bildern. Fehlerrobust: falsche Art und zu große Dateien schon im Browser gemeldet, der Server prüft den Inhalt; verwendete Medien lassen sich nicht löschen, die Meldung nennt die Playlist. Offen: Video-Vorschau mit Zeitleiste, Prüfung mit der Redaktion |
| Playlist zusammenstellen | 1 / 4 | 05.12.2026 (selbst) | Folien in Ablaufreihenfolge mit Nummer, Reihenfolge per Pfeil-Knopf, Dauer je Bild direkt in der Zeile, Gesamtdauer im Kopf. Hinweise nennen Folien ohne Hoch- oder Querformat, die übersprungen werden. Der vollständige Assistent (Spec 7.2) folgt in Etappe 2. Offen: Vorschau quer/hoch |
| Zeitplan zuweisen, Abschaltzeit | 1 / 4 | 05.12.2026 (selbst) | Von der Playlist aus „Im Zeitplan zuweisen“ mit vorgewählter Playlist. Überschneidungen werden nicht gespeichert, die Meldung nennt den anderen Eintrag und was zu tun ist; Einträge in der Abschaltzeit ergeben eine Warnung. Was außerhalb der Einträge läuft (Logo, Uhr, Datum), steht auf der Seite. Eintragsarten (0.21.0): Die Art wird zuerst gewählt, nur passende Felder erscheinen, ein Hinweis erklärt sie (Aufgabenangemessenheit, Selbstbeschreibungsfähigkeit). Ein Eintrag aus dem Spielplan ohne Anzeigegruppen wird gespeichert, warnt aber, dass er so nie läuft, und sagt, wer es ändert. Vergangene Daten und Sonder-Überschneidungen werden abgewiesen, die eingegebenen Werte bleiben stehen. Ausnahmen (0.22.0): oben auf der Seite, weil sie alle Gruppen betreffen; der Hinweis erklärt den Vorrang (Gruppe vor Bereich, Sonder und Notfall gelten trotzdem); Überschneidung nennt die andere Ausnahme, eingegebene Werte bleiben stehen. Woche, Prüfung, Zeitreise (0.23.0): Die Prüfung steht oben und sagt in Worten, was fehlt und wo (Bildschirme mit Kürzel); die Woche zeigt das Ergebnis, die Ebenen nur auf Wunsch (Übersichtlichkeit); die Zeitreise erklärt, welche Ebene entscheidet (Selbstbeschreibungsfähigkeit). Offen: Vorschau der Player-Oberfläche in der Zeitreise |
| Player: Koppeln, Rückfall, Identifizieren | 1 / 5 | 05.12.2026 (selbst) | Selbstbeschreibend: Der Code steht groß in zwei Gruppen am Display, darunter wo er einzugeben ist; ohne Server erscheint ein Hinweis statt eines leeren Bildes. Fehlerrobust: nie ein schwarzer Bildschirm außerhalb der Abschaltzeit – ohne Manifest, ohne Eintrag oder bei defekten Dateien Logo, Uhr und Datum; defekte Dateien werden übersprungen. „Identifizieren“ zeigt Kürzel und Namen 30 Sekunden bildschirmfüllend. Offen: Lesbarkeit aus der Entfernung am echten Display |
| Vorlagen „Fokus“ und „Heute“ | 2b | 09.12.2026 (selbst) | Aufgabenangemessen: Die Redaktion wählt nur Produktion und wenige Optionen, Daten und Bild kommen aus der API, vergangene Termine fallen von selbst weg. Selbstbeschreibend: Auswahl nennt die Zahl der kommenden Termine; Hinweise an der Folie sagen, wenn sie übersprungen wird oder ohne Bild erscheint, und warum. Fehlerrobust: fehlende Produktion wird beim Speichern gemeldet; auf dem Bildschirm nie eine leere Vorlage, sondern überspringen, Hinweis oder Rückfall. Offen: Vorschau in der Verwaltung, Prüfung mit der Redaktion und am Display aus der Entfernung |
| Benutzer und SSO-Gruppen | 1 / 2 | 05.12.2026 (selbst) | Rollen als lesbarer Text („Redaktion · Öffentlich“), Herkunft der Rolle sichtbar („aus SSO-Gruppe“), Zurücksetzen nur mit Bestätigung. Offen: Filter und Suche bei vielen Konten |
| Erneuerung der Server-Zertifikate | 1 (nachgezogen) | 05.12.2026 (selbst) | Aufgabenangemessen: Gateway- und Manifest-Zertifikat erneuern sich ohne Zutun, die Ersteinrichtung braucht zwei Schritte weniger. Selbstbeschreibend: Die Übersicht warnt nur, wenn etwas zu tun ist, und nennt Zertifikat, Datum und den nächsten Schritt (Meldungen des Workers bzw. Anleitung „Zwischen-CA wechseln“). Offen: Kennzahl im Monitoring (Etappe 3) |
| Image-Updates (Verwaltung › Updates) | 6.6 (A/B) | 09.12.2026 (selbst) | Aufgabenangemessen: eine Datei aus dem Bau hochladen, Prüfen und Signieren läuft im Hintergrund, die Prüfsumme steht zum Abgleich daneben. Erwartungskonform: Ringe in fester Reihenfolge (Staging, Pilot, alle). Fehlertolerant: Freigabe nur mit Bestätigung; der Dialog warnt, wenn ein Ring übersprungen wird, der vorige erst kurz läuft oder dort ein Fehler/Zurücksetzen gemeldet ist; ein Player, dessen Update nicht startet, geht selbst zurück. Selbstbeschreibend: Stand je Bildschirm mit Wort und Grund. Offen: Test mit der IT am Pilot |

## ISO 9241-11 – Messung (vor Version 1.0)

| Kennzahl | Ziel | Ergebnis |
|---|---|---|
| Effektivität: Redaktion legt eine Playlist an und weist sie einer Gruppe zu, ohne Hilfe | 100 % von 3 Testpersonen | |
| Effizienz: Folie hochladen bis veröffentlicht | unter 2 Minuten | |
| Effizienz: Notfall auslösen | unter 15 Sekunden | |
| Zufriedenstellung: Fragebogen (z. B. SUS) | Wert ≥ 75 | |
