---
id: fehler.bildschirm
titel: Was der Bildschirm zeigt – und was es bedeutet
kurz: Schwarz, Logo und Uhr, Startbild, Kopplungscode, alter Stand, Testbild – die Anzeigen am Display gedeutet.
gruppe: Fehlersuche
---
## Schwarz
Der Reihe nach:
- **Abschaltzeit oder Ausnahme „Displays aus“** – gewollt. Die Zeitreise der Gruppe zeigt es.
- **Display von der IT ausgeschaltet** – steht so in der Flotte und in der Geräte-Info („von der IT ausgeschaltet“). „Display an“ auf der Seite des Bildschirms oder in der Diagnose.
- **Display im Standby, obwohl es an sein soll** – in der Diagnose „Display prüfen“, dann „Display an“. Vor Ort geht dasselbe in der [Notfall-Konsole](thema:bildschirme.notfall-konsole) unter `D`. Lässt sich ein Samsung-Display über RS232 aus-, aber nicht wieder einschalten, die Standby-Einstellung am Display prüfen.
- **Kein Signal** – Flotte zeigt „Display aus oder nicht angeschlossen“: Strom, Kabel und Eingang des Displays prüfen. Erst wenn das Display wieder da ist, kommt das Bild (bis zu etwa 4 Minuten).
- **„Bild schwarz“** in der Flotte – der Player prüft alle 10 Minuten ein Bildschirmfoto. Seite neu laden, sonst Player neu starten.
- **Kurz schwarz beim Start** – normal: Zwischen Startbild und erster Folie lädt die Anzeige einige Sekunden. Bleibt er schwarz und läuft Version 0.135.2, den Player auf 0.135.3 aktualisieren: Diese Version zeigt nach dem Start kein Bild.
- Gar nichts, auch kein Startbild: Strom oder Hardware des Players.

## Logo, Uhr und Datum (Rückfall)
- Gerade gilt **keine Playlist**: Lücke im Zeitplan, Ausnahme „Nur Rückfall“ oder alle Folien übersprungen (falsches Format, Vorlagen ohne Termine).
- Ein Player mit zu altem Image versteht neue Teile des Manifests nicht und zeigt den Rückfall, bis er aktualisiert ist – in der Flotte als „Agent veraltet“.

## Startbild bleibt stehen
- Erst die [Geräte-Info](thema:bildschirme.geraete-info) öffnen (`Strg+Alt+I`) – sie nennt den Schritt, an dem es hängt.
- **„Netzwerk wird verbunden …“** – kein Netz: Kabel, Switch-Port, DHCP.
- **„VPN-Anmeldung …“** – das Gerät erreicht das VPN nicht oder die Anmeldung schlägt fehl.
- **„Startfehler – bitte IT informieren“** – die Oberfläche startet nicht. Player neu starten; hilft das nicht, Logs anfordern oder Gerät neu aufsetzen.

## Kopplungscode
- **Groß in der Mitte:** Das Gerät ist nicht gekoppelt. [Koppeln](thema:bildschirme.koppeln).
- **Klein am Rand, Inhalt läuft weiter:** Das Zertifikat wurde abgelehnt (abgelaufen, nach CA-Wechsel). Der Bildschirm steht als „Kopplung nötig“; „Neu koppeln“ auf seiner Seite.

## Alter Stand
- Der Player ist **offline** oder hat den neuen Stand noch nicht vollständig geladen. Er schaltet erst um, wenn alle Dateien da und geprüft sind.
- Flotte: „Neuer Inhaltsstand seit über 24 Std. nicht übernommen“ – Speicher voll, Prüfsummenfehler oder Download bricht ab. Diagnose › Wiedergabe › Inhalte zeigt, was fehlt.

## Gewollte Sonderanzeigen
- **Name groß** – jemand hat „Identifizieren“ gesendet.
- **Prüfbild** – „Testbild“, endet nach 60 Sekunden.
- **Vollflächige Meldung** – ein Notfall ist aktiv; siehe Band oben in der Verwaltung.
