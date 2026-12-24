# Gebrauchstauglichkeit – ISO 9241

Prüfung bei jedem größeren Feature und vor jedem Minor-Release. Grundlage: ISO 9241-110 (Interaktionsprinzipien) und ISO 9241-11 (Effektivität, Effizienz, Zufriedenstellung, Messung vor Version 1.0).

> **Stand:** Etappen 1 bis 3, je Funktion selbst geprüft (Tabelle und Abschnitte unten); Prüfung mit Testpersonen steht aus.

Status: ✅ erfüllt · ⚠️ teilweise · ❌ offen
| Kampagnen (Verwaltung) | 7.5 | 11.12.2026 (selbst) | Aufgabenangemessen: fünf Schritte in der Reihenfolge der Arbeit, Hochladen direkt im Schritt Material. Selbstbeschreibend: jede Hochformat-Option mit einem Satz Erklärung, Vorschau der Leiste. Fehlertolerant: Fehlendes rot mit Link zum Schritt, Veröffentlichen erst vollständig, Beenden mit Bestätigung. Erwartungskonform: Ende ergibt sich automatisch und steht in der Liste |
| Vorlagen durchspielen | 7.4 | 11.12.2026 (selbst) | Aufgabenangemessen: alle Produktionen einer Vorlage nacheinander prüfen, ohne Playlist. Selbstbeschreibend: Stelle „2 von 12“ und nächste Vorstellung, Hinweise in Worten. Steuerbar: Blättern, Automatisch weiter anhaltbar. Erwartungskonform: dieselbe Player-Oberfläche wie auf den Bildschirmen; Übernehmen nimmt genau die gezeigten Einstellungen |
| Navigation auf derselben Seite | – | 11.12.2026 (selbst) | Erwartungskonformität: Filtern, Blättern, Reiter und Bestätigungen springen nicht mehr nach oben; die Stelle und der Fokus bleiben. Steuerbarkeit: Filter füllen den Zurück-Knopf nicht, der Stand steht weiter in der Adresse (teilbar). |
| Bildschirme: Liste mit Seitenleiste, Wand | 6.4 | 11.12.2026 (selbst) | Aufgabenangemessen: die häufigen Handgriffe (Großansicht, neu laden, neu starten, Diagnose) direkt neben der Liste, ohne Seitenwechsel. Selbstbeschreibend: Inhalt im Format des Bildschirms, „Letzter Stand“ statt leerer Fläche ohne Meldung. Robust gegen Fehler: Neustart und Display aus mit Bestätigung; Seltenes und Gefährliches (Gerät tauschen, Ausmustern) bleibt auf der eigenen Seite. |
| Layouts und Zonen | 7.3 | 11.12.2026 (selbst) | Aufgabenangemessen: vier feste Layouts statt freier Gestaltung, je Gruppe einmal einstellen. Selbstbeschreibend: Bild der Zonen in jeder Wahl, Optionen von Seiten- und Fußleiste erscheinen nur beim passenden Layout, Vorschau quer und hoch mit echten Inhalten. Fehlerrobust: Fußleiste ohne Inhalt wird abgelehnt; ältere Player spielen Vollbild und werden in Flotte und Diagnose genannt. **Entfallen in 0.53.0:** Zonen je Gruppe wirkten auf alle Folien, auch auf Vorlagen mit eigenem Kopf und Fuß; künftig gehören Zonen zur Folie („Seite“). |
| Seiten | 7.3 | 11.12.2026 (selbst, nach Mockup) | Aufgabenangemessen: fünf feste Raster statt freier Gestaltung; Zonen für Medium, Text und Bausteine aus dem Spielplan; eine Seite in vielen Playlists, Änderung wirkt überall. Selbstbeschreibend: Raster als Bild, je Zone nur die Felder der gewählten Art, Vorschau quer und hoch mit der echten Oberfläche (gespeicherter Stand, so beschriftet); die Liste nennt fehlende Fassungen. Fehlerrobust: Fehler an der betroffenen Zone, eingegebene Werte bleiben stehen; Fußleiste nimmt nur kleine Inhalte; Seiten in Playlists und Medien in Seiten lassen sich nicht löschen (Meldung nennt die Playlist). Erwartungskonform: „Seite hinzufügen“ wie „Folie hinzufügen“; bestehende „Heute“-Folien laufen als Seite weiter. 0.55.0 (12.12.2026, nach Mockup): ein Schritt statt zwei (Raster nicht doppelt), Live-Vorschau des Entwurfs groß neben dem Formular – Rückmeldung bei jeder Änderung, nicht gefüllte Zonen als „noch leer“, Klick auf eine Zone öffnet ihre Felder (Steuerbarkeit, Selbstbeschreibungsfähigkeit); Stand „Ungespeicherte Änderungen“.  0.86.0: Ausrichtung des Texts und Anordnung der Fußleiste mit sofortiger Vorschau; doppelte „Nächste Vorstellung“ fällt automatisch weg, der Editor sagt warum am Haken (Selbstbeschreibungsfähigkeit, Fehlertoleranz). |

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
| Übersicht (Startseite) | 1 / 3 | 11.12.2026 (selbst, nach Mockup) | Aufgabenangemessen: „Braucht Aufmerksamkeit“ mit Knopf direkt zum Beheben (Diagnose, Zeitplan, Fokus-Folie mit vorgewählter Produktion). Selbstbeschreibend: Status als Wort, Zeitleiste zusätzlich in Worten („Jetzt: … · danach …“). Übersichtlich: Player als Kästchen in der Zeile ihrer Gruppe statt einer weiteren Liste; „Alles in Ordnung“ statt leerer Fläche. Rollengerecht: Redaktion ohne Geräte und System. Einrichtung (0.131.0): Lernförderlich: Reihenfolge aus „Einstieg 2“, Haken aus den Daten statt von Hand; Steuerbar: Schritte überspringen, Karte aus- und wieder einblenden; Erwartungskonform: „… öffnen“ führt auf die gewohnten Seiten. |
| Anmeldung (SSO, lokal mit zweitem Faktor) | 1 / 2 | 05.12.2026 (selbst) | Aufgabenangemessen: Firmenkonto mit einem Klick, lokales Konto aufgeklappt hinter einem Knopf. Selbstbeschreibend: Zustände „abgemeldet“ und „abgelaufen“ mit eigener Überschrift, Rückkehr zur Seite. Fehlerrobust: Meldungen sagen, was zu tun ist, verbleibende Versuche vor der Sperre werden genannt. Offen: Prüfung mit Testpersonen |
| Einladung und Einrichtung | 1 / 2 | 05.12.2026 (selbst) | Zwei Schritte (Passwort, zweiter Faktor), Passkey oder App frei wählbar, QR-Code mit Schlüssel als Text. Link wird nur einmal gezeigt, mit „Link kopieren“. Offen: Prüfung mit einer externen Testperson |
| Bildschirm koppeln | 1 / 3 | 05.12.2026 (selbst) | Drei sichtbare Schritte (Code, Gerät prüfen, anlegen). Code unempfindlich gegen Groß-/Kleinschreibung und Leerzeichen, ohne verwechselbare Zeichen. Gerät wird vor dem Anlegen angezeigt (Kennung, Netz, Zeit). Fehlende Gruppen oder Standorte werden vorher mit Link genannt. Offen: Test mit echtem Display |
| Bildschirm-Detail und Befehle | 1 / 3 | 05.12.2026 (selbst) | Status mit Wort und Grund, Befehle als Knöpfe mit Verben, Ergebnis erscheint ohne Neuladen. Sperren nur mit Bestätigung. Flottenbefehle (12/2026) als Sammelaktion mit Anzahl und Namen vor dem Senden. Ausmustern (12/2026) nur mit Bestätigung, der Dialog nennt Name und Kürzel und dass es nicht rückgängig zu machen ist; danach Rückmeldung in der Liste. Gruppe wechseln (12/2026) direkt am Bildschirm, mit Hinweis, dass die Gruppe die Zeitpläne bestimmt; die Rückmeldung nennt die neue Gruppe. Zeitpläne nennen je Gruppe ihre Bildschirme mit Kürzel. |
| Gruppe versetzt abspielen | 9.1 | 14.12.2026 (selbst, nach Mockup) | Aufgabenangemessen: eine Wahl je Gruppe statt Einträgen je Bildschirm; Reihenfolge so, wie man an den Bildschirmen vorbeigeht. Selbstbeschreibend: „beginnt bei Folie n“ je Bildschirm, Hinweis, wenn die Playlist weniger Folien als Bildschirme hat. Erwartungskonform: neben der Abschaltzeit, mit demselben Muster „Ändern“ › „Speichern“/„Abbrechen“. |
| Handbuch und Hilfe am Thema | 15.5 | 14.12.2026 (selbst, nach Mockup) | Lernförderlich: Hilfe genau dort, wo die Aufgabe ist („i“ an der Karte), in Schritten mit „Gut zu wissen“; Kapitel nach Rolle, eigene zuerst. Steuerbar: Seitenleiste nicht modal, Eingaben bleiben, Esc schließt. Selbstbeschreibend: Knopf zur passenden Seite in jedem Thema. |
| Notfall | 2 | 10.12.2026 (selbst) | Aufgabenangemessen: ein Knopf in der Kopfzeile, Vorlagen zuerst, Ziel in drei Stufen. Selbstbeschreibend: Vorschau im Bildschirm-Format, die Prüfung nennt die Bildschirme und wer die Meldung nicht zeigt (offline, ältere Version). Fehlerrobust: zweistufig mit Bestätigung, Band „Notfall aktiv“ auf jeder Seite, Beenden mit Rückfrage. Offen: Probe mit Brandschutz und Sicherheitsbeauftragten |
| Flotte & Diagnose | 3 | 10.12.2026 (selbst) | Aufgabenangemessen: Kennzahlen und Filter „Nur mit Hinweisen“ führen direkt zu den Playern, die Aufmerksamkeit brauchen; Diagnose mit einem Klick aus der Flotte oder dem Bildschirm. Selbstbeschreibend: Hinweise in Worten („Keine Meldung seit mehr als 5 Minuten“, „Update … fehlgeschlagen“), Schwellen an den Werten und in den Diagrammen. Steuerbar: Reiter verlinkbar, Rückweg zur Flotte und zum Bildschirm. Fehlerrobust: Befehle an Offline-Player werden angekündigt. Steuerbar: Display aus hält, bis „Display an“; die Knöpfe erscheinen nur, wenn das Gerät HDMI-CEC hat (keine Knöpfe, die nicht funktionieren können). Offen: Prüfung mit der IT |
| Medien hochladen und Fokuspunkt | 1 / 4 | 05.12.2026 (selbst) | Aufgabenangemessen: mehrere Dateien auf einmal (auch hineinziehen), Name je Datei aus dem Dateinamen vorbelegt, Fortschritt je Datei mit Abbrechen, Umrechnen läuft im Hintergrund und die Liste aktualisiert sich. Selbstbeschreibend: Formate und Grenzen am Feld, Vorschau zeigt beide Zuschnitte mit Rahmen, Hinweis bei zu kleinen Bildern. Fehlerrobust: falsche Art und zu große Dateien schon im Browser gemeldet, Hinweise zu Unschärfe und Ausschnitt vor dem Hochladen, eine fehlerhafte Datei hält die anderen nicht auf, Rückfrage vor dem Verlassen während des Hochladens, der Server prüft den Inhalt; verwendete Medien lassen sich nicht löschen, die Meldung nennt die Playlist. Offen: Video-Vorschau mit Zeitleiste, Prüfung mit der Redaktion |
| Medien-Übersicht und Details (0.85.0) | 7.1 | 13.12.2026 (selbst, nach Mockup) | Aufgabenangemessen: Suche, Filter und Sortierung auf dem Server, auch bei vielen Medien schnell; Sammelaktion statt Einzelklicks; Original herunterladen und Datei ersetzen ohne neues Medium (Verwendungen bleiben). Selbstbeschreibend: Filter mit Anzahl, Verwendung je Kachel, Vorschau im Display-Rahmen mit Anteil des Zuschnitts, „Verwendet in“ mit Stelle. Fehlerrobust: Löschen nur unbenutzter Medien, Sammel-Löschen mit Rückfrage und Toast, was bleibt; Ersetzen nur durch gleiche Art; Hinweise vor Ablauf von „Nutzbar bis“ und bei Kampagnen, die länger laufen. Erwartungskonform: Kacheln wie bei den Bildschirmen, Suche/Filter in der Adresse (Zurück-Knopf, Lesezeichen). Steuerbar: Raster oder Liste, „Weitere anzeigen“ statt Seitenzahlen |
| Playlist zusammenstellen | 1 / 4 | 05.12.2026 (selbst) | Folien in Ablaufreihenfolge mit Nummer, Reihenfolge per Pfeil-Knopf, Dauer je Bild direkt in der Zeile, Gesamtdauer im Kopf. Hinweise nennen Folien ohne Hoch- oder Querformat, die übersprungen werden. Assistent (0.25.0): vier Schritte mit Anzeige, wo man steht; jeder Schritt speichert, Zurück ist jederzeit möglich (Steuerbarkeit). Zuweisen an mehrere Gruppen auf einmal; bei einer Überschneidung bleibt alles, wie es war, die Meldung nennt die Gruppe (Fehlertoleranz). Prüfen zeigt Hinweise in Worten und die echte Oberfläche quer/hoch (Erwartungskonformität). Erwartungskonform (0.94.2): Einstellungen samt Name rechts oben, ohne Scrollen sichtbar und vor der Vorschau, die sie beeinflussen. |
| Zeitplan zuweisen, Abschaltzeit | 1 / 4 | 05.12.2026 (selbst) | Von der Playlist aus „Im Zeitplan zuweisen“ mit vorgewählter Playlist. Überschneidungen werden nicht gespeichert, die Meldung nennt den anderen Eintrag und was zu tun ist; Einträge in der Abschaltzeit ergeben eine Warnung. Was außerhalb der Einträge läuft (Logo, Uhr, Datum), steht auf der Seite. Eintragsarten (0.21.0): Die Art wird zuerst gewählt, nur passende Felder erscheinen, ein Hinweis erklärt sie (Aufgabenangemessenheit, Selbstbeschreibungsfähigkeit). Ein Eintrag „Bei Vorstellung“ nennt seine Spielstätten am Eintrag selbst (ab 0.73.0, vorher unsichtbar über die Anzeigegruppen der Gruppe); ohne Spielstätte wird er nicht gespeichert, die Meldung steht an der Auswahl (Fehlertoleranz, Selbstbeschreibungsfähigkeit). Vergangene Daten und Sonder-Überschneidungen werden abgewiesen, die eingegebenen Werte bleiben stehen. Ausnahmen (0.22.0): oben auf der Seite, weil sie alle Gruppen betreffen; der Hinweis erklärt den Vorrang (Gruppe vor Bereich, Sonder und Notfall gelten trotzdem); Überschneidung nennt die andere Ausnahme, eingegebene Werte bleiben stehen. Woche, Prüfung, Zeitreise (0.23.0): Die Prüfung steht oben und sagt in Worten, was fehlt und wo (Bildschirme mit Kürzel); die Woche zeigt das Ergebnis, die Ebenen nur auf Wunsch (Übersichtlichkeit); die Zeitreise erklärt, welche Ebene entscheidet (Selbstbeschreibungsfähigkeit). Vorschau (0.24.0): die echte Oberfläche im Bildschirmformat, damit man sieht, was am Gerät erscheint (Erwartungskonformität). |
| In anderen Bereich (0.75.0) | 1 / 2 | 13.12.2026 (selbst) | Selbstbeschreibend: die Karte erklärt Kopie und Verschieben in einem Satz und nennt, was das Verschieben sperrt. Fehlertolerant: Verschieben nur mit Bestätigung und nur, wenn nichts im alten Bereich bricht; Kopieren lässt das Original unangetastet. Erwartungskonform: nach dem Vorgang öffnet sich das neue Objekt. Offen: Sammelaktion für viele Objekte |
| Rolle „Wegweiser schalten“ (0.74.0) | 1 / 2 | 12.12.2026 (selbst) | Aufgabenangemessen: nur Schalten und Zeitpläne, sofort nach der Anmeldung auf der Liste der Wegweiser; keine leere Übersicht. Erwartungskonform: dieselbe Schaltseite wie für die Redaktion, nur ohne Bearbeiten. Steuerbar: „Gilt für“ einen Bildschirm und „angleichen“ wie bisher. Offen: Test vor Ort auf dem Handy |
| Hinweise neu (0.98.0) | 1 / 2 | 14.12.2026 (selbst, nach Mockup) | Aufgabenangemessen: Hinweise hängen am Ort statt an einer Playlist – „Wo“ heißt Foyer, nicht „welche Playlist läuft dort“; Vorlagen machen einen Hinweis zu einem Klick plus Ort. Selbstbeschreibend: vier benannte Schritte, Vorschau quer/hoch und ein Satz „Erscheint auf 5 Bildschirmen (Foyer) bis heute 24 Uhr“; Liste nach „Läuft jetzt“, „Geplant“, „Abgelaufen“. Erwartungskonform: Hinweise verschwinden zur gewählten Zeit von selbst, auch offline. Fehlertolerant: Fehler am Feld, Beenden mit Bestätigung, „Erneut zeigen“ statt Neuschreiben, höchstens 3 gleichzeitig je Ort mit Meldung. Steuerbar: Band oder Folie, ab sofort oder geplant. |
| Vorlagen: Einstellungen geordnet, Spielstätten im Dialog (0.77.0) | 1 / 2 | 13.12.2026 (selbst) | Erwartungskonform: gleiche Abschnitte in allen drei Vorlagen. Aufgabenangemessen: lange Liste nur bei Bedarf, Suche und Haus-Haken sparen Klicks. Fehlertolerant: „Abbrechen“/Esc verwirft, ungespeicherte Auswahl fragt beim Verlassen. Selbstbeschreibend: Satz zur Verknüpfung von Spielstätte und Sparte. |
| Gruppensuche im Verzeichnis (0.78.0) | 1 / 2 | 13.12.2026 (selbst) | Fehlertolerant: keine Kennungen mehr abtippen; Übernehmen füllt das Feld. Selbstbeschreibend: Karte erklärt Rechte und Dauer der Verbindung. Steuerbar: Verbindung nur auf Wunsch. |
| Gruppen und Spielstätten (0.73.0) | 1 / 3 | 12.12.2026 (selbst, nach Mockup) | Aufgabenangemessen: Eine Gruppe ist nur Ort und Zeitplan; welche Termine eine Folie zeigt, stellt man dort ein, wo man die Folie baut, und welche Vorstellungen einschalten, am Eintrag. Selbstbeschreibend: Karten nennen, was jetzt läuft und die Abschaltzeit in Worten; die Seite der Gruppe sammelt, was auf sie wirkt (nur lesend, mit Hinweis, wo man es ändert); neben jeder Spielstätte stehen ihre Termine. Erwartungskonform: An der Folie heißt „keine gewählt“ alle, beim Einschalten ist mindestens eine Pflicht – beides steht als Hinweis an der Auswahl. Fehlertolerant: übernommene Spielstätten tragen „Bitte prüfen“, bis jemand sie bestätigt; Terminarten lassen sich wieder einblenden. Offen: Test mit der Redaktion |
| Player: Koppeln, Rückfall, Identifizieren | 1 / 5 | 05.12.2026 (selbst) | Selbstbeschreibend: Der Code steht groß in zwei Gruppen am Display, darunter wo er einzugeben ist; ohne Server erscheint ein Hinweis statt eines leeren Bildes. Fehlerrobust: nie ein schwarzer Bildschirm außerhalb der Abschaltzeit – ohne Manifest, ohne Eintrag oder bei defekten Dateien Logo, Uhr und Datum; defekte Dateien werden übersprungen. „Identifizieren“ zeigt Kürzel und Namen 30 Sekunden bildschirmfüllend. Offen: Lesbarkeit aus der Entfernung am echten Display |
| Zabbix-Karte (0.115.0) | 8.3 | 15.12.2026 (selbst) | Aufgabenangemessen: Hintergrund aus den vorhandenen Medien, Hosts per Suche; neue Hosts in Reihen statt übereinander. Steuerbar: Maus oder Tastatur, Feinsteuerung über Zahlenfelder. Selbstbeschreibend: Zähler „2 von 60“, fehlende Hosts benannt, Zustand auf dem Bildschirm in Worten. Fehlertolerant: Wechsel der Quelle beginnt eine leere Karte, falsches Bild wird abgelehnt. Offen: Prüfung mit einem echten Netzplan |
| Zabbix-WAN (0.116.0) | 8.3 | 16.12.2026 (selbst, nach Mockup) | Aufgabenangemessen: keine Auswahl einzelner Werte, Leitungen ergeben sich aus den SD-WAN-Prüfungen. Selbstbeschreibend: Zustand und Urteil in Worten, Zusammenfassung in einem Satz, Hinweis, wenn keine Firewall SD-WAN meldet. Fehlertolerant: alte Werte als „Keine Daten“ statt als falscher Zustand. Offen: Prüfung mit echten Firewalls, Grenzwerte |
| Zabbix-Firewalls (0.117.0) | 8.3 | 16.12.2026 (selbst, nach Mockup) | Aufgabenangemessen: Firewalls erkennt die Folie an der Vorlage, keine Auswahl. Selbstbeschreibend: Zustand aus Zabbix als Wort, Auslastung mit Wort, Neustart mit Uhrzeit. Fehlertolerant: Firewalls ohne Daten stehen vorn statt hinter „+n weitere“. Offen: Prüfung mit echten Firewalls und HA-Clustern |
| Zabbix-WLAN (0.118.0) | 8.3 | 16.12.2026 (selbst, nach Mockup) | Aufgabenangemessen: alle APs aller Firewalls ohne Auswahl, Standorte mit Ausfall oben. Selbstbeschreibend: Zahlen in Worten, Grund je AP. Fehlertolerant: doppelte APs einmal, fehlende Daten nicht als Ausfall. Offen: Höchststand und Dauer des Ausfalls, Prüfung mit echten Controllern |
| Zabbix-Host-Gruppen und -Engpässe (0.119.0) | 8.3 | 16.12.2026 (selbst, nach Mockup) | Aufgabenangemessen: ohne Auswahl sofort ein Überblick, Auswahl über die Gruppen aus Zabbix statt einzelner Hosts. Selbstbeschreibend: Schweregrade und Auslastung in Worten, Zähler der Auswahl. Fehlertolerant: nur Gruppen aus dem Katalog speicherbar, fehlende werden benannt. Offen: Prüfung mit echten Gruppen, andere Vorlagen als Linux/Windows |
| Zabbix-Standorte (0.120.0) | 8.3 | 16.12.2026 (selbst, nach Mockup) | Aufgabenangemessen: Ziel meist automatisch am Namen, von Hand nur, was nicht passt. Selbstbeschreibend: „Automatisch: …“ zeigt das erkannte Ziel, Zähler „n Tunnel haben noch kein Ziel“. Fehlertolerant: „Nicht zeigen“ statt falscher Paare, verschwundene Tunnel bleiben sichtbar. Offen: Prüfung mit echten Tunnelnamen |
| Zabbix-Statistik (0.114.0) | 8.3 | 15.12.2026 (selbst) | Aufgabenangemessen: erst Host, dann Wert statt einer Liste aller Werte; höchstens 4, die Legende zählt mit. Selbstbeschreibend: Einheit am Wert, fehlende Werte benannt, Hinweis, wenn der Katalog noch lädt. Fehlertolerant: Speichern nur mit Werten aus dem Katalog, Wechsel der Quelle leert die Auswahl statt fremde Werte mitzunehmen. Offen: Lesbarkeit der Linie aus der Entfernung |
| Zabbix-Übersicht (0.113.0) | 8.3 | 15.12.2026 (selbst) | Aufgabenangemessen: zwei Felder (Quelle, Titel), die Quelle ist vorgewählt, wenn es nur eine gibt; die Vorlage erscheint nur, wo der Bereich eine Quelle hat. Selbstbeschreibend: „Stand HH:MM Uhr“ auf der Folie, alte oder fehlende Zahlen in Worten, Schweregrad als Wort; die Quelle nennt ihre Playlists. Fehlerrobust: fremde Quelle abgelehnt (Server und Datenbank), genutzte Quelle nicht löschbar, offline der letzte Stand. Offen: Prüfung am Display aus der Entfernung mit der IT |
| Vorlagen „Fokus“ und „Heute“ | 2b | 09.12.2026 (selbst) | Aufgabenangemessen: Die Redaktion wählt nur Produktion und wenige Optionen, Daten und Bild kommen aus der API, vergangene Termine fallen von selbst weg. Selbstbeschreibend: Auswahl nennt die Zahl der kommenden Termine; Hinweise an der Folie sagen, wenn sie übersprungen wird oder ohne Bild erscheint, und warum. Fehlerrobust: fehlende Produktion wird beim Speichern gemeldet; auf dem Bildschirm nie eine leere Vorlage, sondern überspringen, Hinweis oder Rückfall. Offen: Vorschau in der Verwaltung, Prüfung mit der Redaktion und am Display aus der Entfernung |
| Benutzer und SSO-Gruppen | 1 / 2 | 05.12.2026 (selbst) | Rollen als lesbarer Text („Redaktion · Öffentlich“), Herkunft der Rolle sichtbar („aus SSO-Gruppe“), Zurücksetzen und Löschen nur mit Bestätigung; gesperrte Konten (eigenes, letztes IT-Konto) ohne Knopf, mit Grund; Hinweis, wenn ein Firmenkonto bei der nächsten Anmeldung neu entsteht; Filter mit Anzahl, Sammelaktion. Offen: Suche bei vielen Konten |
| Erneuerung der Server-Zertifikate | 1 (nachgezogen) | 05.12.2026 (selbst) | Aufgabenangemessen: Gateway- und Manifest-Zertifikat erneuern sich ohne Zutun, die Ersteinrichtung braucht zwei Schritte weniger. Selbstbeschreibend: Die Übersicht warnt nur, wenn etwas zu tun ist, und nennt Zertifikat, Datum und den nächsten Schritt (Meldungen des Workers bzw. Anleitung „Zwischen-CA wechseln“). Offen: Kennzahl im Monitoring (Etappe 3) |
| Image-Updates (Verwaltung › Updates) | 6.6 (A/B) | 09.12.2026 (selbst) | Aufgabenangemessen: eine Datei aus dem Bau hochladen, Prüfen und Signieren läuft im Hintergrund, die Prüfsumme steht zum Abgleich daneben. Erwartungskonform: Ringe in fester Reihenfolge (Staging, Pilot, alle). Fehlertolerant: Freigabe nur mit Bestätigung; der Dialog warnt, wenn ein Ring übersprungen wird, der vorige erst kurz läuft oder dort ein Fehler/Zurücksetzen gemeldet ist; ein Player, dessen Update nicht startet, geht selbst zurück. Selbstbeschreibend: Stand je Bildschirm mit Wort und Grund. Offen: Test mit der IT am Pilot Ergänzt 23.12.2026: Agent-Pakete auf derselben Seite mit denselben Schritten wie Images; das Fenster sagt vor dem Bestätigen, ob das Gerät neu startet. Ergänzt 23.12.2026 (0.137.0, nach Mockup): Rollout und Bildschirme vor Versionen; ein geprüftes Paket steht mit dem nächsten Schritt oben, statt in der Versionstabelle gesucht zu werden; Status je Zelle nur einmal, Balken immer an derselben Stelle; Warnung vor dem nächsten Ring nennt die Bildschirme, die Probleme melden oder noch nicht aktuell sind. Ergänzt 23.12.2026 (0.139.0): „Aktuell“ und „Update nötig“ richten sich danach, ob sich an dem Teil etwas geändert hat, nicht nach der höheren Nummer; „Paket bauen“ wählt nur vor, was fehlt. Ergänzt 23.12.2026 (0.140.0): Während der Gesundheitsprüfung steht „Wird geprüft“ statt „Aktuell“, die Warnung vor dem nächsten Ring nennt diese Bildschirme; eine Version mit Zusatz fällt schon beim Auswählen der Datei auf. |

## ISO 9241-11 – Messung (vor Version 1.0)

| Kennzahl | Ziel | Ergebnis |
|---|---|---|
| Effektivität: Redaktion legt eine Playlist an und weist sie einer Gruppe zu, ohne Hilfe | 100 % von 3 Testpersonen | |
| Effizienz: Folie hochladen bis veröffentlicht | unter 2 Minuten | |
| Effizienz: Notfall auslösen | unter 15 Sekunden | |
| Zufriedenstellung: Fragebogen (z. B. SUS) | Wert ≥ 75 | |

## 0.61.0 – Bereiche und Mitnutzung (12.12.2026, nach Mockup)

- **Aufgabenangemessenheit:** Bereiche anlegen ohne Entwicklung; je Bereich nur die Funktionen, die er braucht – Menüs bleiben schlank.
- **Fehlertoleranz:** Abschalten löscht nichts und fragt, wenn etwas läuft; Löschen nur nach dem Archivieren und nur unbenutzt; Kürzel-Vorschlag aus dem Namen.
- **Selbstbeschreibungsfähigkeit:** Liste zeigt Funktionen, Bildschirme und fehlende SSO-Gruppe; die Playlist nennt, wo sie mitläuft.
- **Erwartungskonformität:** Mitnutzung wie Kampagnen („jede n-te Folie“); Rechte, Abschaltzeit und Notfall bleiben beim Haupt-Bereich.

## 0.60.0 – Wegweiser kompakt schalten (12.12.2026, nach Mockup Variante A)

- **Aufgabenangemessenheit:** ein Klick je Symbol statt drei Knöpfen; die ganze Haustafel passt auf einen Blick.
- **Selbstbeschreibungsfähigkeit:** Zustand am Schalter, Piktogramm und Text, Legende unter der Tabelle; Farbe nur ergänzend.
- **Steuerbarkeit:** „Zeitplan folgen“ und „Wie alle“ erscheinen nur, wo es etwas zurückzunehmen gibt.

## 0.58.0 – Abschaltzeit am Wegweiser (12.12.2026, selbst)

- **Selbstbeschreibungsfähigkeit:** „Keine Abschaltzeit (immer an)“ als eigene Wahl statt leerer Felder; „Wie die Gruppe“ nennt die geltende Zeit der Gruppen.
- **Aufgabenangemessenheit:** Abschaltzeit dort, wo der Wegweiser gepflegt wird, ohne eigene Gruppe als Umweg; Darstellung wie die gewohnten Schilder im Haus.
- **Fehlertoleranz:** gleiche Zeiten werden abgelehnt (Fehler am Feld); Hinweis bei „immer an“.

## 0.57.0 – Wegweiser (12.12.2026, selbst, nach Mockup)

- **Aufgabenangemessenheit:** Schalten auf einer Seite: Ebene × Links/Mitte/Rechts wie auf dem Schild, je Symbol drei Knöpfe; feste Symbolliste statt freier Gestaltung.
- **Selbstbeschreibungsfähigkeit:** „jetzt an/aus“ je Symbol, Live-Vorschau mit dem gewählten Bildschirm, Hinweis unter „Gilt für“, was die Knöpfe bewirken; Zeitpläne als Satz („Mo–Fr 18:00–23:00“, „bei Vorstellungen …“).
- **Steuerbarkeit:** von Hand bis zum Zurückschalten; „Zeitplan“ bzw. „Wie alle“ und „Angleichen“ machen jede Abweichung rückgängig.
- **Fehlertoleranz:** Ende vor Anfang wird abgelehnt (Fokus ins Feld); ein Wegweiser in Benutzung lässt sich nicht löschen; ungespeicherter Aufbau fragt vor dem Verlassen.
- **Erwartungskonformität:** Aufbau wie der Seiten-Editor (Formular, Speichern, Abbrechen), Zuordnung am Bildschirm wie Gruppe und Montage.

## 0.56.0 – Bedienregeln und Struktur (12.12.2026, selbst, nach Mockup)

- **Selbstbeschreibungsfähigkeit:** Erfolg und Fehler immer sichtbar als Toast; Rollout-Karte zeigt den Stand je Ring ohne Suchen in der Tabelle.
- **Fehlertoleranz:** Verlassen fragt bei ungespeicherten Änderungen und laufenden Uploads; Fokus springt bei Fehlern ans erste Feld; Fokus-Folien ohne Termine werden erst nach 14 Tagen und mit Ankündigung entfernt.
- **Aufgabenangemessenheit:** weniger Spalten, Sammelaktionen (Ring ändern), Filter mit Anzahl; „Neu in der API“ entfällt zugunsten der Automatischen Auswahl.
- **Erwartungskonformität:** ganze Zeile klickbar wie in gängigen Anwendungen; Koppeln dort, wo neue Player erscheinen (Flotte).
- **Steuerbarkeit:** Vollbild der Großansicht mit Esc oder Knopf beenden; Seitenleiste der Verwaltung gruppiert.

## 0.63.0 – Icons auf Knöpfen und im Menü (12.12.2026, nach Mockup Variante A)

- **Selbstbeschreibungsfähigkeit:** Icon und Wort zusammen; reine Icons nur, wo sie sich in jeder Zeile wiederholen, mit Tooltip.
- **Erwartungskonformität:** gleiche Bedeutung, gleiches Icon in der ganzen App (zentrale Zuordnung); gängige Symbole (Papierkorb, Stift, Diskette, Pfeile).
- **Lernförderlichkeit:** Das Wort bleibt, Icons werden nebenbei gelernt; Menüpunkte sind schneller zu finden.

## 0.64.0 – Zeitpläne neu gegliedert, Einträge bearbeiten (12.12.2026)

- **Aufgabenangemessenheit:** Die Startfrage „Was läuft gerade wo?“ beantwortet eine Zeitleiste über alle Gruppen; Formulare sind zu, bis man sie braucht.
- **Selbstbeschreibungsfähigkeit:** Die Woche zeigt vor dem Speichern gestrichelt, was ein Eintrag wirklich bewirkt – auch, wenn er verdeckt würde.
- **Steuerbarkeit / Fehlertoleranz:** Einträge lassen sich bearbeiten statt beenden und neu anlegen; Abbrechen schließt ohne Rückfrage, Verlassen mit Änderungen fragt nach.
- **Erwartungskonformität:** Hinzufügen und Bearbeiten nutzen dieselbe Fläche mit denselben Feldern.

## 0.65.0 – Ansicht als … (12.12.2026)

- **Aufgabenangemessenheit:** Die IT prüft Rechte und Berechnungen (Zeitpläne, Bereiche, Hinweise) genau so, wie eine Redaktion sie sieht – ohne zweites Konto.
- **Fehlertoleranz:** Nur lesen; jede Änderung wird abgelehnt und erklärt.
- **Selbstbeschreibungsfähigkeit:** Ein fester Balken sagt jederzeit, in wessen Ansicht man ist und wann sie endet.

## 0.67.0 – Pfad statt Zurück-Links (12.12.2026)

- **Selbstbeschreibungsfähigkeit:** Jede Unterseite zeigt, wo sie liegt; einheitliche Wörter statt „Zurück zu …“, „Alle …“, „Zur …“.
- **Steuerbarkeit:** Jeder Schritt des Pfads ist erreichbar, nicht nur der vorige.
- **Erwartungskonformität:** Verweise auf andere Seiten sehen überall gleich aus (Knopf „… öffnen“ in der Titelzeile).

## 0.68.0 – Liste für die Redaktion, Flotte für die IT (12.12.2026)

- **Aufgabenangemessenheit:** Die Liste zeigt, was die Bildschirme zeigen (nach Ort, mit Bild), die Flotte, ob die Technik stimmt – keine doppelten Angaben.
- **Selbstbeschreibungsfähigkeit:** Status in Alltagssprache; Störungen sagen, wer sich kümmert.
- **Fehlertoleranz / Steuerbarkeit:** Lücken im Zeitplan direkt mit „Eintrag hinzufügen“; Sammelaktionen über Haken mit Bestätigung.

## 0.69.0 – Diagnose Teil 1 (12.12.2026)

- **Selbstbeschreibungsfähigkeit:** Neustartgrund, Uhr und Bildschirm-Signal in Worten; bei Abweichung oder fehlendem Signal steht der nächste Schritt dabei („Kabel, Eingang oder Strom am Bildschirm prüfen“).
- **Aufgabenangemessenheit:** Der Selbsttest bündelt die häufigsten Ursachen eines dunklen Bildschirms in einem Knopf; das Ergebnis steht dort, wo die IT ohnehin nachsieht (Letzte Befehle).
- **Erwartungskonformität:** „Unerwartet“ sagt ehrlich „Absturz oder Stromausfall“, statt eine Ursache zu raten.

## 0.70.0 – Diagnose 2a (12.12.2026)

- **Aufgabenangemessenheit:** 7 Tage zeigen schleichende Probleme; die Erreichbarkeit in % fasst den Zustand in einer Zahl zusammen, die Zeiten mit Ausfall stehen in der Tabelle.
- **Selbstbeschreibungsfähigkeit:** „Bild schwarz“ / „Bild hängt“ als Hinweis und Ereignis, mit Zeit der letzten Prüfung.
- **Steuerbarkeit:** Zeitraum per Umschalter, die Wahl steht in der Adresse (teilbar, Zurück funktioniert).

## 0.71.0 – Diagnose 2b (12.12.2026)

- **Aufgabenangemessenheit:** Netz, Inhalte und Hardware stehen in dem Reiter, in dem die IT danach sucht; Grenzwerte stehen neben dem Wert.
- **Selbstbeschreibungsfähigkeit:** Fehler sagen, was sie bedeuten („Der Player findet den Server nicht über seinen Namen“); „seit dem Start“ macht klar, worauf sich Zähler beziehen.

## 0.79.0 – Diagnose aufgeräumt (13.12.2026)

- **Aufgabenangemessenheit:** Die fünf Fragen jeder Diagnose stehen oben „Auf einen Blick“; Werte absolut mit Einheit, kein Umrechnen.
- **Selbstbeschreibungsfähigkeit:** Fehlende Werte nennen ihren Grund („braucht Agent ab …“) statt „–“; Achsen mit Einheit und Uhrzeit, Wert unter dem Zeiger.
- **Erwartungskonformität:** Gleiche Gliederung in allen Reitern (Abschnitte mit Überschrift); Fernaktionen nach Wirkung getrennt.
- **Fehlertoleranz:** „Player neu starten“ fragt vorher; nicht unterstützte Befehle sagen, welche Agent-Version nötig ist.

## 0.82.0 – Rückfragen und Großansicht (13.12.2026)

- **Selbstbeschreibungsfähigkeit:** Der Freigabe-Dialog sagt zur Auswahl, was passiert, und warnt passend zum gewählten Ring.
- **Erwartungskonformität:** Rot nur für Gefährliches; Felder stehen über den Knöpfen wie in jedem anderen Formular.
- **Aufgabenangemessenheit:** Die Großansicht gibt der Vorschau den Platz; Bedienung in einer Zeile darüber.

## 0.84.0 – Bau aus der Verwaltung (13.12.2026)

- **Aufgabenangemessenheit:** Bauen, Prüfen und Freigeben an einer Stelle; kein eigener Bau-Rechner nötig.
- **Fehlertoleranz:** Gebaut wird immer die Version des Servers; ein Bau-Dienst anderer Version lehnt ab. Das Update ist danach nicht freigegeben.
- **Selbstbeschreibungsfähigkeit:** Zustand und Protokoll des Baus live auf der Seite; Hinweis, dass der Stick Schlüssel enthält und nach 24 Stunden verschwindet.

## 0.88.0 – Fußleiste an der Playlist (13.12.2026)

- **Aufgabenangemessenheit:** Eine Fußleiste wird einmal angelegt und an Playlists gewählt; sie steht unter allen Folien, statt auf jeder Seite neu eingestellt zu werden.
- **Erwartungskonformität:** Drei feste Plätze (Links, Mitte, Rechts) zeigen genau, was wo steht; die frühere „Anordnung“ entfällt.
- **Fehlertoleranz:** Doppelte Inhalte oder eine leere Fußleiste werden am Platz abgelehnt, die Eingaben bleiben stehen; eine verwendete Fußleiste lässt sich nicht löschen. Das Update wählt nicht still: Hatten die Seiten verschiedene Fußleisten, bittet die Playlist um Prüfung.
- **Selbstbeschreibungsfähigkeit:** Die Liste nennt die Plätze im Klartext und wo die Fußleiste läuft.

## 0.89.0 – Texte in der Fußleiste (13.12.2026)

- **Fehlertoleranz:** Die Länge wird beim Tippen je Format geprüft; zu lange Texte lassen sich nicht speichern statt auf dem Bildschirm abgeschnitten zu werden. Ein wichtiger Text braucht ein Enddatum.
- **Selbstbeschreibungsfähigkeit:** Unter jedem Text steht in Worten, ob er passt, kleiner wird oder läuft; die Liste zeigt „Wichtig bis …“.
- **Steuerbarkeit:** Dauer je Text und Lauftext stellt die Redaktion je Fußleiste ein.

## 0.90.0 – Darstellung überarbeitet (13.12.2026)

- **Selbstbeschreibungsfähigkeit:** Die Vorschau zeigt beim Tippen, wie Farben, Kopf, Adresse und „Wichtig“ wirken; der Stand neben „Speichern“ sagt, ob noch etwas offen ist.
- **Fehlertoleranz:** Zu helle Farben werden beim Tippen erkannt; statt nur abzulehnen, schlägt die Seite eine passende dunklere Farbe vor.
- **Aufgabenangemessenheit:** Ein Speichern für alles, was zusammengehört.

## 0.91.0 – Playlist bearbeiten (13.12.2026)

- **Steuerbarkeit:** Reihenfolge und Dauer erst mit „Speichern“, jederzeit „Verwerfen“; Ziehen, Pfeile oder Tastatur nach Wahl.
- **Selbstbeschreibungsfähigkeit:** Beim Ziehen zeigen Lücke, Nummern und Ablaufbalken, wo die Folie landet; die Speicherleiste sagt, dass etwas offen ist.
- **Aufgabenangemessenheit:** Mehrere Medien auf einmal hinzufügen, mit Vorschau, Suche und Filter, an der gewünschten Stelle.
- **Fehlertoleranz:** Ungültige Dauer am Feld; ungespeicherte Reihenfolge bleibt beim Hinzufügen erhalten; Entfernen mit Bestätigung.

## 0.91.0 – Verwaltung › Standorte (13.12.2026)

- **Selbstbeschreibungsfähigkeit:** Die Liste zeigt je Standort Zustand der Bildschirme, Gruppen und wer pflegen darf; Zustände immer als Wort.
- **Aufgabenangemessenheit:** Bildschirme gesammelt an einen anderen Standort verschieben; Kürzel wird vorgeschlagen.
- **Fehlertoleranz:** Vergebenes Kürzel am Feld; Löschen nur leer und mit Bestätigung, sonst mit Grund.

## 0.92.2 – Anmeldeseite (14.12.2026)

- **Selbstbeschreibungsfähigkeit:** Die Karte beginnt mit der Aufgabe („Bei Infobildschirme anmelden“) und dem Hauptweg; Hinweise ohne Fachbegriffe („Firmenkonto“ statt „Identity Provider“).
- **Erwartungskonformität:** Das lokale Konto steht nach „oder“ mit dem Zweck („Für eingeladene Partner und den Notzugang der IT“), nicht unter dem Namen eines Bereichs.

## 0.93.0 – Links (14.12.2026)

- **Selbstbeschreibungsfähigkeit:** Jede Art von Link sieht gleich aus: Namen fett, „Mehr“ mit ›, Aktionen als Knopf mit Icon und Verb.
- **Erwartungskonformität:** Unterstrichen ist nur noch, was mitten im Satz steht; Tabellen und Karten wirken ruhiger.


## 0.127.1 – Rundgang Bedienregeln (16.12.2026, selbst)

- **Erwartungskonformität:** Der Hauptknopf („… anlegen“) steht auf allen Listen rechts in der Titelzeile, auch bei Playlists, Seiten, Kampagnen und Wegweiser. Knöpfe, die Links sind, haben keine Unterstreichung mehr (wie echte Knöpfe). Hauptseiten haben keinen Pfad (Hinweise), „Bildschirm koppeln“ zeigt den Pfad „Bildschirme › Koppeln“ passend zum markierten Menüpunkt.
- **Selbstbeschreibungsfähigkeit:** Leere Listen sagen in einem Satz, was fehlt und mit welchem Knopf es weitergeht (`Leer.svelte`); die Zeitpläne verlinken die IT direkt zu den Gruppen.
- **Benutzerbindung:** Die Versionszeile steht auch auf kurzen Seiten unten am Fenster.
- **Bewusst gelassen:** Bei Medien und Updates ist die Fläche zum Hochladen offen, solange es noch nichts gibt – der erste Schritt ohne Klick.
- Tests: `lib/bedienregeln.test.ts` (Unterstreichung, Lage des Hauptknopfs, leere Listen).
- **Offen:** Gruppierung der Navigation „Inhalte“ (8 Unterpunkte, Entwurf auf der Design-Fläche), Begriffe „Gruppen“/„Vorlagen“, Notfall-Formular schrittweise, Test mit echten Personen.

## 0.128.0 – Navigation „Inhalte“ gruppiert (17.12.2026, selbst; Entwurf Variante A abgestimmt)

- **Aufgabenangemessenheit:** „Inhalte“ öffnet die Playlists (Hauptaufgabe der Redaktion) statt der Medien; die 8 Unterpunkte stehen in drei Gruppen: Planen (Playlists, Kampagnen, Hinweise), Bausteine (Medien, Seiten, Fußleisten, Vorlagen), Dauerhaft (Wegweiser).
- **Erwartungskonformität:** dieselbe gruppierte Seitenleiste wie unter Verwaltung (Regel „mehr als 6 Unterpunkte“); auf dem Handy eine Zeile „Inhalte: …“ zum Aufklappen statt drei Zeilen Reiter – der Seitentitel rückt nach oben.
- Rollen mit wenigen Rechten (nur Hinweise oder Wegweiser) sehen wie bisher nur ihre Punkte als Hauptbereiche.
- Tests: `lib/nav.test.ts` (Gruppen, Wegfall ohne Funktion), E2E über die Seitenleiste (`unterbereich` in `e2e/tests/helpers.ts`).

## 0.129.0 – Begriffe, Notfall-Formular, Zabbix-Kacheln (17.12.2026, selbst; abgestimmt)

- **Selbstbeschreibungsfähigkeit:** eindeutige Begriffe – „Bildschirmgruppen“ (Menü, Titel, Pfad) neben SSO- und Host-Gruppen; „Textvorlagen“ für fertige Hinweise neben den Folien-Vorlagen.
- **Aufgabenangemessenheit / Fehlertoleranz:** Notfall auslösen zeigt die Auswahl für Standort oder Gruppe und das Feld „Text der Meldung“ erst, wenn die Option gewählt ist – weniger Felder in einer Stresssituation.
- **Erwartungskonformität:** Zustände der Zabbix-Folien überall in denselben Farben (Hinweis orange, Problem rot), Kacheln aus einer Komponente (`ZabbixKachel.svelte`).
- **Richtlinie:** `docs/gestaltung.md` fasst die Gestaltungsregeln für Menschen zusammen.

## 0.130.0 – Seitenleiste auch bei Bildschirme (17.12.2026, auf Wunsch)

- **Erwartungskonformität:** Bildschirme hat für die IT jetzt dieselbe Seitenleiste wie Inhalte und Verwaltung (Liste, Bildschirmgruppen, Flotte; eine Gruppe ohne Überschrift). Preis: rund 220 px weniger Breite für Kacheln und Wand – bewusst in Kauf genommen. Die Redaktion hat nur „Liste“ und sieht weiter keine Leiste.

## 0.132.0 – Elemente unterscheidbar (18.12.2026, nach Prüfung und Mockup)

- **Selbstbeschreibungsfähigkeit:** Aktion, Link und Filter sehen verschieden aus: Knöpfe gerahmt oder gefüllt, „Mehr“-Links blau mit ›, Filter grau gefüllt. Bestätigen („Speichern“, „Übernehmen“) grün, Neues blau.
- **Erwartungskonformität:** Status überall als Chip mit Wort; Hinweise zeigen ihre Art als Symbol.
- **Wahrnehmbarkeit (ISO 9241-125):** Karten heben sich mit Rand und leichtem Schatten von der Seite ab; Rahmen sekundärer Knöpfe 3,7:1. Gemessen vorher: Karte zu Seite 1,10:1, Knopfrand 1,37:1.
- **Offen:** Bestätigung mit echten Nutzerinnen und Nutzern im Pilot.

## Bedienung eines Bildschirms (12/2026)

- **Selbstbeschreibungsfähigkeit:** Jede Geräteart mit einem Satz erklärt; ein bleibender Hinweis sagt, dass ein Terminal am Gerät noch nicht wirkt.
- **Aufgabenangemessenheit:** Das Adressfeld erscheint nur bei „Terminal“. Ein Profil steht nicht zur Auswahl, solange es nur eines gibt.
- **Fehlertoleranz:** Vor dem Zurückstellen auf „Bildschirm“ steht da, dass die Adresse gelöscht wird; Fehlermeldungen nennen ein Beispiel.
