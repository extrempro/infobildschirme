---
id: tutorial.it-player
titel: Einstieg 3: Ein Player vom Auspacken bis zum Betrieb
kurz: Installieren, starten, koppeln, prüfen – und was das Gerät dabei anzeigt.
gruppe: Einstieg
seite: /bildschirme/koppeln | Player koppeln
---
## Installieren
1. Unter [Verwaltung › Updates](/verwaltung/updates) mit „Image bauen“ einen **Installations-Stick** erzeugen (24 Stunden zum Herunterladen) und mit balenaEtcher auf einen Stick schreiben.
2. Den Player vom Stick starten. Der Installer bietet nur eingebaute Datenträger an, schreibt erst nach Eingabe „JA“ und prüft das Geschriebene.
3. Stick ziehen und neu starten.

## Absichern (je Gerät einmal)
1. Im BIOS/UEFI ein **Firmware-Passwort** setzen (im Passwort-Tresor ablegen).
2. **Nur von der internen Platte starten**, Start von USB ausschalten.
3. **Secure Boot** (nur mit einem signierten Image): Secure Boot ausschalten, unter Secure Boot alle Schlüssel löschen (Setup-Modus) und neu starten. Der Player trägt die eigenen Schlüssel selbst ein und startet einmal neu. Danach Secure Boot einschalten, falls es nicht schon an ist. `sudo bootctl status` zeigt dann `Secure Boot: enabled (user)`. Bei einem BIOS von AMI (Aptio) vorher **Secure Boot Mode** auf **Custom** und **Factory Key Provision** auf **Disabled** stellen, dann **Reset To Setup Mode** – sonst kommen die Werksschlüssel zurück und der Player trägt nichts ein. Erst an einem Gerät ausprobieren, Einzelheiten in der Image-Anleitung (`os-image/README.md`).
4. **Daten verschlüsseln** (ab 0.123.0, von selbst): Beim ersten Start mit Secure Boot verschlüsselt der Player seine Datenpartition. Das Startbild zeigt „Daten werden verschlüsselt: … % - noch etwa … Min. - bitte nicht ausschalten“ (Prozent und Restzeit ab 0.133.6); das dauert je nach SSD einige Minuten. In dieser Zeit ist der Player in der Verwaltung offline und per SSH nicht erreichbar. Den Schlüssel hält der TPM-Chip und gibt ihn nur mit unserem Secure Boot frei. Im BIOS muss dafür der TPM an sein (oft „PTT“ oder „fTPM“).
- Meldet das Gerät nach dem Einschalten ein ungültiges Zertifikat und startet nicht, wurden die Schlüssel noch nicht eingetragen: Secure Boot wieder aus, Schlüssel löschen wie in Schritt 3, neu starten.
- Ohne diese Sperre könnte jemand von einem eigenen Stick starten und die Daten des Players lesen, z. B. die VPN-Identität. Mit der Verschlüsselung hilft auch das Ausbauen der SSD nicht mehr.
- Zeigt ein Player beim Start „Enter root password for system maintenance“, hat er mit 0.133.1 bis 0.133.3 beim Verschlüsseln aufgegeben. Mit dem Installations-Stick ab 0.133.4 neu installieren und „Gerät behalten“ wählen; beim ersten Start verschlüsselt er dann fertig (einige Minuten, nicht ausschalten).
- Player, die vor 0.123.0 eingerichtet wurden, bleiben unverschlüsselt; die Flotte zeigt „Daten nicht verschlüsselt“. Verschlüsseln: mit dem Installations-Stick neu installieren und „Gerät behalten“ wählen.
- Lässt sich die verschlüsselte Datenpartition nicht mehr öffnen, obwohl Secure Boot an ist (Hauptplatine getauscht, TPM im BIOS gelöscht), legt der Player sie neu an und zeigt einen Kopplungscode: neu koppeln. Ist Secure Boot aus, bleibt das Startbild bei „Secure Boot ist aus - die Daten bleiben verschlossen“ stehen; Secure Boot wieder einschalten genügt. Mit Secure Boot startet ohnehin nur noch, was mit unserem Schlüssel signiert ist, auch kein fremder Stick. Zum Neuaufsetzen mit dem Installations-Stick die USB-Sperre kurz aufheben.

## Erster Start
- Das **Startbild** (weißer Grund, Logo) zeigt den Fortschritt: „System startet …“, „Netzwerk wird verbunden …“, „VPN-Anmeldung …“, „Anzeige startet …“.
- Bleibt es bei **„Startfehler – bitte IT informieren“** stehen, startet die Oberfläche nicht.
- Der Rechnername ist `player-` plus die letzten vier Stellen der MAC-Adresse – so findest du das Gerät im VPN und beim DHCP-Server.

## Koppeln
1. Der Player zeigt einen **Kopplungscode** aus 6 Zeichen. Er verfällt nach 15 Minuten; das Gerät holt sich dann einen neuen.
2. [Bildschirme › Player koppeln](/bildschirme/koppeln): Code eingeben, Gerät prüfen.
3. Name, Standort, Gruppe und **Montage** festlegen: Querformat (0° oder 180°) oder Hochformat (90° oder 270°) – je nachdem, wie das Display hängt.
4. Bestätigen. Der Player holt sein Zertifikat, verbindet sich mit dem Gateway und spielt ab.

## Prüfen
1. Die Seite des Bildschirms zeigt Status, Gerät und Zertifikat.
2. „Identifizieren“ blendet den Namen groß ein – so prüfst du, ob der richtige Bildschirm gemeint ist.
3. „Testbild“ zeigt 60 Sekunden ein Prüfbild für Format, Drehung und Schärfe.
4. Die **Diagnose** zeigt Netz, Inhalte und Hardware; „Selbsttest“ prüft DNS, Zeit, Speicher, HDMI, Zertifikat und Inhalte. Unter System › Gerät stehen Modell, BIOS und **Secure Boot** – nach Schritt 3 oben muss dort „An“ stehen.
5. **Display-Steuerung:** Hat das Display einen RS232-Eingang (Samsung, z. B. „RS232C IN“), das serielle Kabel zum Player stecken – dann schaltet der Player das Display in der Abschaltzeit sicher aus und an. Ohne Kabel versucht er HDMI-CEC. „Display prüfen“ in der Diagnose zeigt, welcher Weg geht; „Display aus“ und „Display an“ einmal ausprobieren.
6. Vor Ort hilft die [Geräte-Info](thema:bildschirme.geraete-info) (`Strg+Alt+I`).

## Weiter
[Einstieg 4: Täglicher Betrieb](thema:tutorial.it-betrieb).
