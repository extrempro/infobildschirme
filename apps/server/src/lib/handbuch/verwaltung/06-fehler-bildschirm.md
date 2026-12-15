---
id: fehler.bildschirm
titel: Was der Bildschirm zeigt – und was es bedeutet
kurz: Schwarz, Logo und Uhr, Startbild, Kopplungscode, alter Stand, Testbild – die Anzeigen am Display gedeutet.
gruppe: Fehlersuche
---
## Schwarz
- **Abschaltzeit oder Ausnahme „Displays aus“** – gewollt. Die Zeitreise der Gruppe zeigt es.
- **Display von der IT ausgeschaltet** – steht so in der Flotte. „Display an“ auf der Seite des Bildschirms.
- **Kein Signal** – Flotte zeigt „Display aus oder nicht angeschlossen“: Strom, Kabel und Eingang des Displays prüfen. Erst wenn das Display wieder da ist, kommt das Bild (bis zu etwa 4 Minuten).
- **„Bild schwarz“** in der Flotte – der Player prüft alle 10 Minuten ein Bildschirmfoto. Seite neu laden, sonst Player neu starten.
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
