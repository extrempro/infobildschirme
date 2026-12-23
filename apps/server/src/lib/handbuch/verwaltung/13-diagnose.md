---
id: bildschirme.diagnose
titel: Diagnose lesen
kurz: Auf einen Blick, System, Netzwerk, Wiedergabe, Ereignisse – und welche Fernaktionen wann helfen.
gruppe: Bildschirme
---
Die Diagnose eines Players erreichst du über die Flotte oder die Seite des Bildschirms („Diagnose öffnen“). Nur für die IT.

## Auf einen Blick
- **Erreichbar**, **Anzeige**, **Inhalte**, **Netz** und der wichtigste **Hinweis** – jeweils mit Wort, nicht nur Farbe.

## Reiter System
- **Gerät:** Image- und Agent-Version, letzter Start mit Grund (Neustart durch die IT, normal, unerwartet – Absturz oder Stromausfall –, nach Update, Watchdog).
- **Hardware jetzt:** Temperatur, Drosselung durch Hitze, Speicher absolut und in Prozent, Arbeitsspeicher, CPU-Last, SSD-Zustand, Bildschirm-Signal (HDMI mit Modell und Auflösung), Uhr.
- **Modell** und **Ausstattung** (unter Gerät): Hersteller und Modell mit Board und BIOS, CPU, Arbeitsspeicher und SSD. Der Player meldet sie bei jeder Verbindung; ein anderes Modell oder BIOS steht in den Ereignissen.
- **Secure Boot:** **An** – der Player startet nur von uns signierte Software. **Setup-Modus** – die Schlüssel in der Firmware sind gelöscht, aber unsere noch nicht eingetragen; neu starten, dann trägt der Player sie ein. **Aus** – im BIOS einschalten (siehe Einstieg, Stufe 3).
- **Datenpartition:** **Verschlüsselt** – Schlüssel im TPM, nur mit Secure Boot. **Verschlüsselt, neu angelegt** – der Schlüssel passte nicht mehr, das Gerät wurde neu eingerichtet. **Nicht verschlüsselt** mit Grund: vor 0.123.0 eingerichtet (mit dem Stick neu installieren), kein TPM 2.0 (im BIOS einschalten) oder Secure Boot aus.
- **Eingang am Display:** welchen Eingang der Player hält (oder „wird übernommen“ / „nicht korrigiert“) und was er zuletzt korrigiert hat, z. B. „zuletzt HDMI 2 auf HDMI 1 gestellt“. Einstellen auf der Seite des Bildschirms.
- **Display-Steuerung:** wie der Player das Display steuern kann – **RS232 (Samsung MDC)** mit Modell, an/aus, Eingang und Temperatur des Displays, **HDMI-CEC** mit an/Standby, oder **Keine**. Der Player prüft das einmal nach dem Start; danach nur, wenn du „Display prüfen“ wählst.
- **Größte Programme:** „Prozesse anzeigen“ listet die fünf größten nach Speicher und CPU. Bei Dauerlast über 90 % misst der Player selbst.
- **Verlauf:** 24 Stunden oder 7 Tage; Lücken „keine Meldung“ schraffiert.

## Reiter Netzwerk
- Kabel oder WLAN (mit Signal, Kanal, Band), Adresse, Router, VPN, Latenz.
- **Qualität 24 Stunden:** Paketverlust, Abbrüche (letzte 2 und 24 Stunden), Namensauflösung. Unter **Verlauf** zeigt eine Kurve die Abbrüche je zwei Stunden – daran siehst du, ob es an einer Uhrzeit, am Signal oder am Kanal liegt.
- **Erreichbarkeit** als Streifen; Lücken über 12 Minuten zählen als nicht erreichbar.

## Reiter Wiedergabe
- **Jetzt:** was die Oberfläche zeigt, Playlist, Folie x von n, letzter Folienwechsel, Bildprüfung (alle 2 Minuten). „Letzter Folienwechsel“ gerade eben, aber das Display steht? Dann hängt die Bildausgabe; der Player startet die Anzeige nach wenigen Minuten selbst neu.
- **Inhalte:** letzter Abgleich, noch zu ladende Dateien und Größe, verworfene Dateien, ein neuer, noch nicht übernommener Stand. Kann der Player den neuen Stand nicht übernehmen, steht dort **Problem beim Laden** mit dem Grund, z. B. „Neuer Stand abgelehnt: …“ oder „Datei … nicht geladen: …“ (ab Player 0.119.1). Steht dort nur **lädt neuen Stand**, lädt er noch oder wartet auf das Nacht-Fenster.
- **Update:** Version jetzt und Ziel.

## Ereignisse und Logs
- Ereignisse mit Filter (Fehler, Befehle, Verbindung): Starts, Abbrüche, Bild schwarz/hängt, Neustart der Anzeige, Drosselung, Befehle mit Ergebnis, Anmeldungen an der [Notfall-Konsole](thema:bildschirme.notfall-konsole).
- „Logs der letzten Stunde anfordern“ holt das Systemprotokoll des Players.

## Fernaktionen
- **Neuen Screenshot anfordern** – was der Bildschirm wirklich zeigt.
- **Selbsttest** – DNS, Zeitabgleich, freier Speicher, HDMI, Zertifikat, Inhalte als ✓/✗; mit Display-Steuerung auch „Display steuerbar per …“.
- **Display prüfen** – sucht erneut nach einem Samsung-Display am seriellen Kabel (RS232) und fragt per HDMI-CEC. Das Ergebnis steht unter „Letzte Display-Prüfung“, z. B. „✓ Display per RS232 (MDC) an ttyS0: QM43C, an, Eingang HDMI 1“ oder „✗ Kein Display per RS232 – Kabel und „RS232C IN“ am Display prüfen“. Antwortet ein Display per CEC nicht, am Display „Anynet+ (HDMI-CEC)“ einschalten.
- **Identifizieren**, **Testbild** – am Display prüfen.
- **Seite neu laden** – Oberfläche neu, Gerät bleibt an. Erster Versuch bei hängendem Bild.
- **Player neu starten** – mit Bestätigung.
- **Display aus / an** – nur, wenn der Player das Display steuern kann: zuerst über **RS232** (Samsung MDC), sonst über **HDMI-CEC**. Die Meldung nennt den Weg, z. B. „Display aus per RS232“. Auch die Abschaltzeit schaltet das Display so aus und wieder an. Bleibt RS232 stumm, versucht der Player HDMI-CEC.

## Gut zu wissen
- „noch nicht gemeldet“ heißt: Der Player hat den Wert noch nie geschickt – oft ist der Agent zu alt; die Diagnose nennt dann die nötige Version.
- Screenshots und Logs verlassen den Player nur auf Anforderung und werden nach 30 bzw. 14 Tagen gelöscht.
