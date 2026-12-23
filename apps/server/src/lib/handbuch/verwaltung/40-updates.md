---
id: verwaltung.updates
titel: Updates der Player
kurz: Image oder Agent-Paket bauen oder hochladen, prüfen, in Ringen freigeben – mit automatischem Zurücksetzen.
gruppe: Betrieb
seite: /verwaltung/updates | Updates öffnen
---
Ein Image-Update ersetzt das ganze System des Players. Es wird in die freie der zwei Systempartitionen geschrieben; Kopplung, VPN und Inhalte bleiben.

## Image oder Agent-Paket?
- **Agent-Paket:** nur Agent und Anzeige. Klein, schnell gebaut, der Player startet dafür nicht neu. Richtig für die meisten Änderungen.
- **Update-Paket (Image):** das ganze System mit Kernel, Diensten und Rechten; der Agent ist enthalten. Steht unter „Betrieb“ in den Änderungen, dass ein neues Image nötig ist, nimm dieses.
- Agent-Pakete gehen nur an Player mit Image ab 0.135.0. Ist für den Ring ein Image freigegeben, das gleich neu oder neuer ist, bekommt der Player nur das Image.

## Welche Version ist nötig?
- Server, Agent und Image haben eine gemeinsame Versionsnummer. Jede Version ändert aber nur einen Teil davon; welchen, steht in der Änderungsliste unter „Betrifft“.
- Spiele nur ein, was betroffen ist. Verschiedene Nummern nebeneinander sind normal: Ein Image 0.138.0 ist neben einem Server 0.139.0 in Ordnung, solange sich am Image nichts geändert hat.
- Die Karte **Versionsstände** oben auf der Seite zeigt je Teil, ab welcher Version er aktuell ist („nötig ab …“) und wie viele Bildschirme „Aktuell“ sind oder „Update nötig“ haben, mit dem nächsten Schritt.
- **Zuerst der Server, dann die Player:** Spiele auf Player nichts ein, was neuer ist als der Server.
- **Im Normalfall das Agent-Paket.** Ein Image nur, wenn „Betrifft“ das Image nennt, oder etwa einmal im Monat für Kernel und Bootloader.

## So geht's
1. Unter [Verwaltung › Updates](/verwaltung/updates) „Paket bauen“ (Agent-Paket oder Update-Paket für die Version des Servers) oder „Paket hochladen“.
2. Der Worker prüft Aufbau und Prüfsummen und signiert das Paket. Danach steht es oben in der Karte **Rollout**: „ist geprüft und bereit zur Freigabe“.
3. Dort mit „Für Ring 0 freigeben“ für **Ring 0** (Staging) freigeben, nach einem Tag ohne Probleme **Ring 1** (Pilot), dann **Ring 2** (alle).
4. Die Karte **Rollout** zeigt je Ring, wie viele Bildschirme aktuell sind, laden, warten oder Probleme melden. Image und Agent-Paket haben je eine Zeile.

## Was auf dem Player passiert
1. Laden und Einspielen zwischen 1 und 3 Uhr, danach Neustart in die neue Version.
2. **Gesundheitsprüfung:** Binnen 10 Minuten muss die Oberfläche laufen und das Gateway erreicht sein (oder ohne Netz das letzte Manifest spielen). Außerdem macht der Player bis zu 2 Minuten lang Bildschirmfotos: Eines muss ein Bild zeigen. Nachts kann dafür kurz eine helle Seite „Update wird geprüft. Gleich geht es weiter.“ erscheinen.
3. Klappt das dreimal nicht, startet der Player wieder die vorige Version – „zurückgesetzt“.

Bei einem Agent-Paket startet nur der Agent neu; das Bild setzt kurz aus. Auch hier zählt die Gesundheitsprüfung, und der Player geht notfalls auf den vorigen Agent zurück, zuletzt auf den aus dem Image.

## Gut zu wissen
- Die Prüfung mit Bildschirmfoto gibt es ab Player 0.138.0, und erst, wenn auf dem Gerät schon einmal ein Bildschirmfoto gelungen ist. Das Update **auf** 0.138.0 selbst sichert sie also noch nicht ab. Sieh dir das Bild in Ring 0 weiterhin selbst an.
- Ist bei einem Update kein Display erkannt, gilt es ohne Foto als gesund, sobald der Player den Server erreicht. In der Diagnose steht dann „Bild noch nicht geprüft“. Ein falscher Eingang oder ein defektes Kabel fällt der Prüfung nicht auf.
- Dieselbe Version gibt es unter „Versionen“ bis zu zweimal, als Image und als Agent-Paket. Beide gibst du getrennt frei.
- „Stand je Bildschirm“ hat je eine Spalte für Image und Agent. „wie Image“ heißt: Der Agent hat dieselbe Version wie das Image. „Aktuell“: Seit dieser Version hat sich an dem Teil nichts geändert. „Update nötig“ mit „nötig ab …“: Es gibt eine Änderung, aber für diesen Ring ist noch nichts Passendes freigegeben.
- Probleme stehen beim Öffnen der Seite oben, dann laufende und wartende Updates. Während du die Seite offen hast, bleibt die Reihenfolge, damit dir keine Zeile wegspringt. Mit „Probleme“ und „In Arbeit“ filterst du.
- „gemeldet …“ steht nur dort, wo es hilft: nach einem Fehler, einem Zurücksetzen oder wenn sich ein Gerät beim Laden oder Einspielen länger als 5 Minuten nicht gemeldet hat.
- Prüfsumme, Secure Boot, „Freigabe ändern“ und „Löschen“ findest du unter „Versionen“ hinter „Details“.
- Eine Version, deren Freigabe du zurückgezogen hast, bietet die Seite nicht von selbst wieder an. Freigeben kannst du sie weiter über „Details“, „Freigabe ändern“.
- **„Wird geprüft“** heißt: Die neue Version läuft, muss sich aber noch bewähren und kann zurückgehen. Das dauert meist wenige Minuten, höchstens etwa zehn. Gib den nächsten Ring erst frei, wenn dort „Aktuell“ steht.
- Die Version eines Pakets besteht aus drei Zahlen, z. B. 0.140.0. Pakete mit einem Zusatz wie 0.140.0-test lehnt die Verwaltung beim Hochladen ab.
- „Noch keine Meldung vom Gerät“ beim Agent-Paket ist beim ersten Mal normal: Agent 0.135 spielt Pakete ein, meldet den Weg aber noch nicht. Läuft die neue Version, steht dort „Aktuell“. Bleibt es länger als eine Nacht bei „Wartet“, sieh in der Diagnose des Bildschirms nach.
- Den Ring eines Bildschirms stellst du in der Tabelle „Stand je Bildschirm“ ein (anhaken, „Ring ändern“). Vorgabe Ring 2.
- **Update jetzt einspielen** für einen Bildschirm in seiner Zeile, für mehrere als Sammelaktion der Flotte – nur für freigegebene Versionen.
- Meldet ein Bildschirm „Fehler“ oder „Zurückgesetzt“, steht in seiner Zeile „Erneut versuchen“: Das Gerät vergisst den Fehler und versucht die Version im nächsten Nacht-Fenster noch einmal; mit „Jetzt einspielen“ sofort. Das geht ab Player 0.122.0.
- Ziehst du eine Freigabe zurück („nicht freigeben“), bricht ein Player, der sie gerade lädt, den Download ab und löscht, was er schon geladen hat. Ein Einspielen, das schon läuft, wird nicht unterbrochen.
- Vor dem Freigeben warnt die Seite, wenn du einen Ring überspringst, ein Bildschirm in einem früheren Ring einen Fehler oder ein Zurücksetzen meldet oder die Version noch nicht hat, oder wenn der vorige Ring sie erst kurz hat. Sie nennt die Bildschirme. Mit „Trotzdem freigeben“ geht es weiter.
- Der Installations-Stick aus „Paket bauen“ bleibt 24 Stunden zum Herunterladen. Weil er VPN- und WLAN-Schlüssel enthält, lädst du ihn nur in den ersten 15 Minuten nach der Anmeldung herunter. Neben „Stick herunterladen“ steht, bis wann („mit dieser Anmeldung bis …“; „Stick bis …“ nennt, wann er gelöscht wird); danach wechselt der Knopf von selbst zu „Neu anmelden zum Herunterladen“.
- Einen wartenden oder laufenden Bau beendest du mit „Bau abbrechen“. Der Bau-Dienst hält binnen weniger Sekunden an und verwirft, was er gebaut hat; danach kannst du gleich neu bauen. Wird der Bau-Dienst während eines Baus neu gestartet (z. B. bei einem Update), endet der Bau mit „Abgebrochen: Bau-Dienst wurde während des Baus neu gestartet“.
- Unter „Details“ steht je Image, bis wann das Secure-Boot-Zertifikat gilt, mit dem das Image signiert ist, und sein Fingerabdruck („Secure Boot bis … · Fingerabdruck“). Ohne Zertifikat (unsigniertes Image oder vor 0.126.0 gebaut) steht dort „Secure Boot: kein Zertifikat im Paket“.
- Steht bei einer Version „Anderes Zertifikat als …“, wurde die Version mit einem anderen Schlüssel signiert als die Version davor. Geräte, auf denen noch das alte Zertifikat eingetragen ist, starten sie nicht und gehen auf die vorige Version zurück. Nur freigeben, wenn alle Geräte das neue Zertifikat haben.
- **Zertifikat läuft ab:** Ein Jahr vor dem Ablauf steht oben „Das Secure-Boot-Zertifikat von … läuft am … ab.“ Die Player starten auch danach weiter, die Firmware prüft das Datum nicht. Ein neues Zertifikat heißt: jedes Gerät vor Ort neu eintragen (wie beim Einrichten, Setup-Modus). Das lohnt sich nur mit Grund, etwa wenn der Schlüssel bekannt geworden ist. Einzelheiten in der Image-Anleitung (`os-image/README.md`, „Zertifikat läuft ab“).
- „Paket bauen“ wählt vor, was den Playern fehlt. Steht dort „Für die Player ist nichts zu bauen“, reicht das Update des Servers.
- **Baudatum:** Unter „Versionen“ steht je Image „gebaut …“ (ab 0.139.0, bei älteren fehlt es).
- Debian-Pakete kommen unabhängig davon nachts per unattended-upgrades. **Kernel und Bootloader nicht:** Die kommen nur mit einem neuen Image. Baue deshalb etwa einmal im Monat eines, auch wenn „Betrifft“ das Image nicht nennt. Das geht nur mit einer Serverversion, für die es noch kein Image gibt, denn gebaut wird immer mit der Nummer des Servers. Von selbst passiert das nicht.
