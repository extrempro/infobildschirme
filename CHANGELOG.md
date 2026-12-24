# Änderungen

Alle nennenswerten Änderungen an der App. Versionen nach [SemVer](https://semver.org/lang/de/), Aufbau nach [Keep a Changelog](https://keepachangelog.com/de/1.1.0/). Reine Änderungen am Repository (CI, Werkzeuge) stehen nicht hier.

## [Unveröffentlicht]

**Betrifft:** Server

### Neu

- **Geräteart „Terminal“:** Unter Bildschirm › „Bedienung öffnen“ legt die IT fest, dass ein Gerät ein Touch-Terminal für das Intranet ist, und trägt die Adresse der Terminalansicht ein. Am Gerät ändert das noch nichts; die Anzeige folgt mit einem späteren Player-Update.

## [0.140.0] – 2026-12-23

**Betrifft:** Server, Agent

### Geändert

- **„Wird geprüft“ statt „Aktuell“:** Läuft ein neues Image oder Agent-Paket, ist die Gesundheitsprüfung aber noch offen, zeigen Verwaltung › Updates und die Diagnose das jetzt an. Bisher stand dort schon „Aktuell“, obwohl der Player noch zurückgehen konnte. Vor der Freigabe für den nächsten Ring nennt eine Warnung die Bildschirme, die noch geprüft werden.
- **Versionen mit Zusatz** wie 0.41.0-rc1 lehnt die Verwaltung beim Hochladen ab. Bisher nahm sie solche Pakete an, bot dann aber kein „Jetzt einspielen“ an.

### Betrieb

- Zuerst den Server aktualisieren, dann ein Agent-Paket bauen und **zuerst nur für Ring 0** freigeben. „Wird geprüft“ erscheint, sobald der neue Agent läuft, also schon bei diesem Paket.

## [0.139.0] – 2026-12-23

**Betrifft:** Server

### Neu

- **Versionsstände je Teil:** Verwaltung › Updates zeigt für Image und Agent, ab welcher Version sie aktuell sind, und je Bildschirm „Aktuell“ oder „Update nötig“. Eine ältere Nummer zählt nicht mehr als Rückstand, solange sich an diesem Teil nichts geändert hat.
- **Baudatum des Images** unter „Versionen“, für Images ab 0.139.0.
- **Änderungsliste:** Jede Version ab 0.135.0 nennt unter „Betrifft“ die Teile, die sie ändert: Server, Agent, Image.

### Geändert

- **Paket bauen:** Vorausgewählt ist nur noch, was den Playern fehlt. Fehlt nichts, sagt die Seite das.

### Betrieb

- Server und Bau-Dienst wie gewohnt auf dieselbe Version bringen (Migration 0075 läuft von selbst). Diese Version ändert an den Playern nichts. Haben sie 0.138.0 noch nicht, baue das Image jetzt als 0.139.0; die Hinweise zu Ring 0 unter 0.138.0 gelten dafür genauso.
- Update-Pakete, die mit 0.139.0 oder neuer gebaut sind, nimmt ein älterer Server nicht an.

## [0.138.0] – 2026-12-23

**Betrifft:** Server, Agent, Image

### Neu

- **Bildprüfung nach Updates:** Ein neues Image oder Agent-Paket gilt erst als gesund, wenn der Bildschirm nachweislich ein Bild zeigt. Bleibt er schwarz, geht der Player von selbst auf die vorige Version zurück, und unter Verwaltung › Updates steht der Grund. Nachts kann dafür kurz eine helle Prüfseite erscheinen.
- **„Bild noch nicht geprüft“** steht in der Diagnose, solange der Player kein Bild prüfen konnte, zum Beispiel ohne erkanntes Display.

### Behoben

- **Fehlalarm „Namensauflösung (DNS) fehlgeschlagen“** nach dem Start: Der Player prüft den Namen jetzt noch einmal, sobald er verbunden ist.
- Nach dem Zurücksetzen eines Agent-Pakets startet auch die Anzeige neu und bleibt nicht auf der kaputten Seite stehen.

### Betrieb

- Zuerst den Server aktualisieren, dann ein Update-Paket (**Image**) bauen: Das sofortige Zurücksetzen steckt teils im Image. Ein Agent-Paket allein bringt die Bildprüfung und die DNS-Korrektur, geht im Fehlerfall aber erst nach 10 Minuten zurück.
- **Zuerst nur auf einem Player in Ring 0** einspielen und das Bild selbst ansehen: Das Update auf 0.138.0 ist noch nicht durch die neue Prüfung abgesichert.
- Vor Ring 1 dort das Zurücksetzen mit einem absichtlich kaputten Image prüfen.

## [0.137.0] – 2026-12-23

**Betrifft:** Server

### Neu

- **Nächster Schritt oben:** Ein geprüftes Paket steht unter Verwaltung › Updates jetzt in der Karte „Rollout“ und lässt sich dort mit „Für Ring 0 freigeben“ freigeben. Zurückgezogene Versionen bietet die Seite nicht wieder an.
- **Warnung vor dem nächsten Ring:** Vor dem Freigeben nennt die Seite Bildschirme früherer Ringe, die einen Fehler oder ein Zurücksetzen melden oder die Version noch nicht haben. Freigeben geht trotzdem.

### Geändert

- **Updates übersichtlicher:** Rollout und Bildschirme stehen vor den Versionen. „Stand je Bildschirm“ hat eigene Spalten für Image und Agent, zeigt den Status nur einmal und Probleme zuerst. „Paket bauen“ (bisher „Image bauen“) und „Paket hochladen“ sind Knöpfe oben. Prüfsumme, Secure Boot, „Freigabe ändern“ und „Löschen“ stehen unter „Details“.

### Betrieb

- Nur den Server aktualisieren. Für die Player ist nichts zu tun.

## [0.136.0] – 2026-12-23

**Betrifft:** Server, Agent

### Neu

- **Agent-Pakete in der Verwaltung:** Unter Verwaltung › Updates baust du jetzt auch reine Agent-Pakete (Agent und Anzeige), lädst sie hoch und gibst sie in Ringen frei. Der Player startet dafür nicht neu. Die Seite zeigt Image und Agent je Bildschirm getrennt, mit „Jetzt einspielen“ und „Erneut versuchen“.

### Geändert

- **Updates:** Der Stand eines Images richtet sich nach dem Image, das der Player meldet, nicht mehr nach der Version seines Agents.

### Betrieb

- Zuerst Server **und Bau-Dienst** aktualisieren (Migration 0074 läuft von selbst). Erst danach Pakete für die Player freigeben.
- Agent-Pakete gehen nur an Player mit Image ab 0.135.0. Das erste **nur für Ring 0** freigeben: Bis der neue Agent läuft, steht dort „Noch keine Meldung vom Gerät“.
- Ohne Bau-Dienst: `os-image/build-im-container.sh <Version> --agent`.

## [0.135.3] – 2026-12-23

**Betrifft:** Image

### Behoben

- **Kein Bild nach dem Update auf 0.135.2:** Player blieben nach dem Start schwarz. Die Änderung am Startbild aus 0.135.2 ist zurückgenommen; der Bildschirm kann beim Start wieder einige Sekunden schwarz sein.

### Betrieb

- **0.135.2 nicht freigeben** und eine bestehende Freigabe zurückziehen. Update-Paket (Image) 0.135.3 bauen, **zuerst auf einem einzelnen Player in Ring 0** einspielen, neu starten und das Bild ansehen, erst dann weiter freigeben. Die Gesundheitsprüfung erkennt diesen Fehler nicht.

## [0.135.2] – 2026-12-23

**Betrifft:** Image

### Behoben

- **Schwarzer Bildschirm beim Start:** Das Startbild mit Logo bleibt jetzt stehen, bis die Anzeige startet. Bisher endete es zu früh, und der Bildschirm blieb so lange schwarz. Einige Sekunden Schwarz bleiben, bis das erste Bild kommt.

### Betrieb

- Die Änderung steckt im Image: Update-Paket (Image) bauen und freigeben, **zuerst nur für Ring 0**. Am Server ist dafür nichts zu tun.

## [0.135.1] – 2026-12-23

**Betrifft:** Agent

### Geändert

- **Schneller wieder verbunden:** Nach einem Netzausfall wartet der Player zwischen zwei Verbindungsversuchen höchstens 45 Sekunden. Bisher konnten es bis zu 7,5 Minuten sein, obwohl das Netz längst wieder da war. Im Log steht jetzt, wann der nächste Versuch kommt.

### Betrieb

- Die Änderung steckt im Agent: Server aktualisieren, dann das Update-Paket (Image) bauen und freigeben, **zuerst nur für Ring 0**.

## [0.135.0] – 2026-12-23

**Betrifft:** Server, Agent, Image

### Neu

- **Agent-Updates ohne Betriebssystem, Etappe 1 (Player):** Player können Agent und Oberfläche getrennt vom Image aktualisieren, ohne Neustart des Geräts und mit automatischem Zurücksetzen. Bauen und Freigeben in der Verwaltung folgt; bis dahin ändert sich im Betrieb nichts.

### Betrieb

- Den Server aktualisieren, dann das Update-Paket (Image) bauen und **zuerst nur für Ring 0** freigeben: Der Agent startet auf jedem Player über einen neuen Weg. Erst Player mit diesem Image können später reine Agent-Updates annehmen.

## [0.134.2] – 2026-12-23

### Neu

- **Hängendes Bild heilt sich selbst:** Der Player prüft sein Bild jetzt alle 2 statt 10 Minuten. Steht es, obwohl die Folien wechseln, oder ist kein Bildschirmfoto mehr möglich, startet er die Anzeige neu – höchstens dreimal je Stunde, mit Eintrag in den Ereignissen der Diagnose.

### Geändert

- **Kreis bis zur nächsten Folie** (Zabbix-Folien, Monatsspielplan): Er rückt einmal je Sekunde weiter, statt ständig neu gezeichnet zu werden. Das entlastet die Bildausgabe, die sonst eher hängen bleibt.
- **Diagnose:** Gelingt dem Player kein Bildschirmfoto, steht bei „Bildprüfung“ jetzt „Bildschirmfoto gescheitert“ statt „noch nicht gemeldet“.

### Behoben

- **Start ohne Netz:** Player warteten beim Start auf alle Netzwerkanschlüsse, im WLAN deshalb jedes Mal zwei Minuten auf das nicht gesteckte Kabel. Die Anzeige startet jetzt sofort mit dem letzten Inhalt, auch ganz ohne Netz.
- Die Bildprüfung hielt ein Bild fälschlich für stehend, wenn bei zwei Prüfungen zufällig dieselbe Folie lief.

### Betrieb

- **Reihenfolge: zuerst den Server aktualisieren, dann die Player.** Ein älterer Server kennt den neuen Zustand der Bildprüfung nicht und lehnt die Meldungen eines Players ab, der ihn schickt.
- Danach das Update-Paket bauen und für die Player freigeben (Agent, Oberfläche und Image ändern sich).

## [0.134.1] – 2026-12-23

### Geändert

- Verwaltung › Protokoll: Der Hinweis bei der Aufbewahrungsdauer nennt nur noch die Grenzen (30 bis 3650 Tage). Die Mitbestimmung regelt der Betreiber außerhalb dieses Projekts; Spec und Datenschutz sind angepasst.

### Betrieb

- Nur der Server; keine Schritte von Hand. Die Player brauchen kein Update.

## [0.134.0] – 2026-12-23

### Neu

- **Geräte-Info:** Die Zeile „VPN-Verbindung“ zeigt, ob der Player den Server direkt oder über ein Relay erreicht, z. B. „Verbunden (vpn0), direkt zum Server“.
- **Netztests am Player:** `ping` und `tracepath` sind im Image, für die IT per SSH und in der Shell der Notfall-Konsole.

### Betrieb

- **Vor dem Bau des Images** in `os-image/lokal/bau.conf` die neue Zeile `VPN_STATUS="…"` mit dem Statusbefehl des VPN-Clients und JSON-Ausgabe eintragen (Beispiel in `os-image/README.md`, „VPN-Client“). Ohne sie bleibt die Anzeige wie bisher.
- Danach das Update-Paket bauen und für die Player freigeben; am Server ist nichts zu tun.

## [0.133.8] – 2026-12-22

### Neu

- **Zabbix-Folien:** Unten rechts füllt sich ein Kreis bis zur nächsten Folie, wie der Seitenkreis im Monatsspielplan. Er zeigt die tatsächliche Restzeit, auch im gemeinsamen Takt mehrerer Bildschirme; läuft nur eine Folie, gibt es keinen.

### Betrieb

- Player aktualisieren (Oberfläche); der Server braucht nichts.

## [0.133.7] – 2026-12-22

### Behoben

- **Diagnose-Verlauf:** Die Beschriftung der y-Achse lief bei langen Werten („20.000 ms“, „15 Abbrüche“) aus der Karte; Werte, die nicht negativ sein können, zeigten „-5 Abbrüche“. Die Achse ist jetzt so breit wie ihr längster Text und beginnt bei 0.
- **Playlist:** Eine Fehlermeldung an der Dauer drückte den Namen der Folie auf einen Buchstaben Breite. Die Speicherleiste nennt ungültige Dauern („So nicht speicherbar – Folie 5: zwischen 3 und 600 Sekunden.“).
- Weitere Stellen, die die neue Layout-Prüfung fand: Tabellen mit Abstand zur folgenden Karte, Knöpfe in den Zeilen der Updates, Hinweis und Knopf unter „Anmeldung“ eines Bereichs, Suche in Medien und Felder auf dem Handy nicht breiter als die Karte, Laufband der Darstellungs-Vorschau mit Auslassungszeichen, Chips der Wegweiser mit Abstand, Datenquellen-Tabelle auf dem Handy als Karten, Flotte auf dem Tablet als Karten (breite Tabelle), „Braucht Aufmerksamkeit“ auf dem Handy, Auswahl in „Ansicht als“ nicht breiter als die Karte.

### Intern

- E2E-Layout-Prüfung auf jedem geprüften Screen: Überlauf aus Rahmen, Buchstaben-Umbruch, abgeschnittener Text, aneinanderklebende Rahmen.
- Test, dass Abstände nur aus den Design-Tokens kommen (Ausnahmen mit Grund).

### Betrieb

- Nur der Server; keine Schritte von Hand.

## [0.133.6] – 2026-12-22

### Behoben

- **Fortschritt beim Verschlüsseln:** Das Startbild zeigte keine Prozentzahl, weil das Skript die Ausgabe von cryptsetup falsch las. Jetzt steht dort z. B. „Daten werden verschlüsselt: 37 % - noch etwa 4 Min. - bitte nicht ausschalten“.

### Betrieb

- Player aktualisieren. Wirkt nur bei Playern, die noch nicht verschlüsselt sind.

## [0.133.5] – 2026-12-22

### Behoben

- **Zabbix-Folien mit alten Zahlen:** Seit 0.133.0 wurden die Live-Daten mit den 7-Tage-Verläufen der Standort-Folien so groß, dass Player sie verwarfen und alte Zahlen zeigten. Die Verkehrswerte sind jetzt gerundet, und Player nehmen bis 2 MiB statt 256 KiB. Das Gateway warnt im Log, bevor ein Player an die Grenze kommt.

### Geändert

- Alte Zahlen auf Zabbix-Folien nennen die Ursache: „keine neuen Daten vom Server“ (Bildschirm erreicht den Server nicht) oder wie bisher „Zabbix ist gerade nicht erreichbar“.
- Das Abruf-Protokoll einer Datenquelle zeigt die Dauer jedes Abrufs.

### Betrieb

- Server zuerst aktualisieren – die gerundeten Werte helfen sofort auch älteren Playern. Danach die Player (höhere Grenze, neuer Hinweis).
- Im Log des Gateways auf „Live-Daten für Player … KiB“ achten.

## [0.133.4] – 2026-12-22

### Behoben

- **Notfallmodus beim Verschlüsseln der Datenpartition:** Ab 0.133.1 verschlüsseln Player mit Secure Boot und TPM ihre Datenpartition beim ersten Start. systemd wartete dabei nur 90 s auf `/var` und ging dann in den Notfallmodus („Enter root password for system maintenance“); jeder weitere Start brach wieder ab. Jetzt wartet es, bis das Verschlüsseln fertig ist.
- **Startbild beim Verschlüsseln:** Der Fortschritt wird nur noch bei neuer Prozentzahl gemeldet (vorher bei jeder Zeile von cryptsetup; das Startbild war dabei abgestürzt).
- **Installations-Stick, „Gerät behalten“:** Eine Datenpartition, deren Verschlüsseln unterbrochen wurde, ließ sich nicht öffnen („Die Daten des Players sind verschlüsselt und lassen sich mit diesem Stick nicht öffnen.“). Der Stick öffnet sie jetzt; scheitert es trotzdem, nennt die Meldung den Grund.

### Betrieb

- **0.133.1 bis 0.133.3 nicht mehr an Player verteilen**, deren Datenpartition noch unverschlüsselt ist (Secure Boot an, TPM, eingerichtet mit 0.123.0 oder neuer): Freigaben dieser Versionen zurückziehen und 0.133.4 freigeben.
- **Player im Notfallmodus:** Ein Update erreicht sie nicht (ohne `/var` läuft der Agent nicht). Stick mit 0.133.4 bauen, damit neu installieren und „Gerät behalten“ wählen; beim ersten Start verschlüsselt der Player fertig (einige Minuten, Startbild im Querformat, nicht ausschalten). Ohne Stick: so oft aus- und einschalten, bis das Verschlüsseln in einem Start fertig wird – jeder Start kommt rund 90 s weiter.

## [0.133.3] – 2026-12-22

### Behoben

- **Installations-Stick herunterladen:** War die Anmeldung beim Klick älter als 15 Minuten, speicherte der Browser statt des Sticks die Seite als `updates.htm`. Jetzt erscheint die Seite mit dem Hinweis „Zum Herunterladen des Sticks meldest du dich bitte neu an.“ bzw. die Meldung, dass es den Stick nicht mehr gibt.
- Neben „Stick herunterladen“ steht, bis wann die Anmeldung dafür reicht („mit dieser Anmeldung bis …“); danach wechselt der Knopf von selbst zu „Neu anmelden zum Herunterladen“. Die Löschzeit heißt jetzt „Stick bis …“.

### Betrieb

- Nur der Server; keine Schritte von Hand.

## [0.133.2] – 2026-12-22

### Behoben

- **WLAN im Dauerbetrieb:** Beim Wechsel des Access Points verlor der Player jedes Mal seine Adresse und fragte neu per DHCP; VPN und Downloads rissen ab. Er behält Adresse und Routen jetzt bei kurzen Unterbrechungen bis 3 s.
- **WLAN-Abbrüche bei gutem Signal:** Das Funkmodul spart keinen Strom mehr. Im Stromsparbetrieb verlieren manche Karten und USB-Sticks den Access Point und trennen die Verbindung.

### Betrieb

- Neues Update-Paket bzw. Image für die Player einspielen. Wirkt nur bei Playern, die über WLAN verbunden sind.
- Prüfen nach einer Stunde: `journalctl -u iwd --since -1h | grep -c "reason: 4"` zählt Abbrüche vom Gerät; „DHCP lease lost“ sollte beim Wechsel nicht mehr erscheinen. Bleiben Abbrüche bei gutem Signal, die Hardware tauschen (siehe `os-image/README.md`, „WLAN“).

## [0.133.1] – 2026-12-22

### Behoben

- **Bildschirmfoto und Bildprüfung am Player:** `grim` aus Debian 13 kann kein JPEG schreiben („jpeg support disabled“). Dadurch scheiterte jedes Bildschirmfoto – in der Diagnose und bei der Bildprüfung alle 10 Minuten, die ein schwarzes oder hängendes Bild erkennen soll. Der Dienst schreibt jetzt PNG, der Agent wandelt es in JPEG um.
- **Verschlüsselung der Datenpartition:** Sie scheiterte bei jedem Start mit „cryptsetup init: Cannot create temporary header file LUKS2-temp-….new.“, weil cryptsetup die Datei im schreibgeschützten `/` anlegen wollte. Das Skript arbeitet jetzt im Ordner `/run/infobildschirme-daten`.

### Betrieb

- Neues Update-Paket bzw. Image für die Player einspielen (Ringe wie gewohnt).
- Beim ersten Start mit 0.133.1 verschlüsseln Player mit Secure Boot und TPM ihre Datenpartition an Ort und Stelle (nur Geräte, die mit 0.123.0 oder neuer eingerichtet wurden). Das dauert je nach Größe einige Minuten; das Startbild zeigt „Daten werden verschlüsselt - bitte nicht ausschalten“, noch ungedreht im Querformat. Nicht ausschalten – ein Stromausfall wird beim nächsten Start fortgesetzt.

## [0.133.0] – 2026-12-22

### Geändert

- **Standort-Verbindungen über 7 Tage:** Die Karten der Folie zeigen „Unterbrechungen, 7 Tage“ und „Datenverkehr, 7 Tage“ statt 24 Stunden. Die Unterbrechungen stehen als Band mit einem Abschnitt je Stunde, Mitternacht ist eine feine Lücke, darunter die Wochentage und „Heute“; im Verkehr markieren Linien die Tage.

### Betrieb

- Server und Player in beliebiger Reihenfolge: Player vor 0.133.0 zeigen weiter 24 Stunden, Player ab 0.133.0 mit einem Server vor 0.133.0 ebenso. Die Woche erscheint, sobald beide 0.133.0 haben und der nächste Abruf (jede Minute) gelaufen ist.
- Der Abruf fragt bei Zabbix 7 Tage Trends statt 24 Stunden ab (bis zu 100 Tunnel, je Wert 167 Zeilen). Zabbix hält Trends standardmäßig 365 Tage; wer sie kürzer hält als 7 Tage, sieht vorne Lücken.

## [0.132.1] – 2026-12-18

### Behoben

- **Hinweis „Neue Version“:** Der Knopf „Neu laden“ war seit 0.132.0 weiß auf weiß; er steht wieder hell auf dem dunklen Hinweis.
- **Bildschirm-Vorlagen:** Trennlinien in Listen, Monatsspielplan und Zabbix-Folien sind wieder fein (seit 0.132.0 waren sie mit dem dunkleren Knopfrand gezeichnet). Neuer Token `line-soft` für Linien ohne Bedienbedeutung, auch für die Muster in den Zeitbalken.
- **Auswahl-Pillen** (z. B. Ausrichtung) sehen aus wie die Filter-Pillen: grau gefüllt ohne Rahmen. Der Chip „Geplant“ hat wie die anderen einen Rand.

### Betrieb

- Server und Player-Oberfläche (Vorlagen); keine Schritte von Hand.

## [0.132.0] – 2026-12-18

### Geändert

- **Besser unterscheidbar:** Karten, Tabellen und Kennzahlen heben sich mit Rand und leichtem Schatten von der etwas dunkleren Seite ab. Sekundäre Knöpfe haben einen deutlich sichtbaren Rand.
- **Aktionen sehen wie Knöpfe aus:** Textknöpfe wie „Ausblenden“, „Überspringen“ oder „Abbrechen“ sind jetzt gerahmt; blauer Text mit › führt nur noch weiter.
- **Filter** sind grau gefüllte Pillen, der aktive schwarz. Menü-Knöpfe (Bereich, Konto) bleiben weiß mit Rand.
- **„Speichern“ und „Übernehmen“ sind grün**, Neues anlegen bleibt blau.
- **Status** steht überall als Chip, auch in der Benutzerliste („Aktiv“, „Eingeladen“, „Gesperrt“, „Deaktiviert“); Chips und Hinweise haben einen Rand, Hinweise zeigen ihre Art als Symbol.
- **Seitenleiste** ohne eigene Karte; der gewählte Punkt liegt weiß und gerahmt auf der Seite.
- „Mehr“-Links in den Kennzahlen der Übersicht sind blau wie überall.
- Leere Listen halten Abstand zur Karte darunter; auf dem Handy steht die Zeile mit „Notfall“, Bereich und Konto bündig links.

### Betrieb

- Nur der Server; keine Schritte von Hand.

## [0.131.2] – 2026-12-18

### Behoben

- **Übersicht:** Der Link „Datensicherung“ in der Karte „System“ führte auf „Seite nicht gefunden“; er öffnet jetzt die Datensicherung. Ein neuer Test prüft jedes feste Link-Ziel in Seiten, Menü und Handbuch gegen die vorhandenen Seiten.

### Betrieb

- Nur der Server; keine Schritte von Hand.

## [0.131.1] – 2026-12-17

### Geändert

- **Netz-Folien ohne Herstellernamen:** Editor, Meldungen auf dem Bildschirm und Handbuch sprechen von der „SNMP-Vorlage der Firewalls in Zabbix“. Auf der Firewall-Folie heißt die Meldung jetzt „Zabbix meldet keine Firewall mit SNMP-Werten.“
- **Handbuch an die Oberfläche angeglichen:** „Als Excel exportieren“ im Protokoll, das Prüfdatum der Wurzel-CA-Ablage in der Datensicherung, der Filter „Nur Produktionen mit Hinweisen …“ bei den Vorlagen, „Quer und hoch“ statt „Beides“ und „hoch“ statt „hochkant“ bei den Seiten (auch in der Warnung zu fehlenden Fassungen).

### Betrieb

- Nur der Server und das Player-Image (Meldungstext); keine Schritte von Hand.

## [0.131.0] – 2026-12-17

### Neu

- **Einrichtung auf der Übersicht (IT):** Eine Checkliste mit den Schritten von „Einstieg 2“ – von Anmeldung und eigener CA über Logo, Spielplan-API, Standorte und Bildschirmgruppen bis zum ersten Bildschirm, Ring 0 und der Datensicherung. Den Haken setzt die App selbst, jeder offene Schritt hat einen Knopf „… öffnen“. Schritte, die du nicht brauchst, kannst du überspringen; die ganze Karte lässt sich ausblenden und unter „System“ wieder einblenden. Sie verschwindet von selbst, wenn alles erledigt ist.

### Betrieb

- Nur der Server; keine Schritte von Hand. Wer schon eingerichtet ist, blendet die Karte einmal aus oder überspringt die offenen Schritte.

## [0.130.0] – 2026-12-17

### Geändert

- **Bildschirme mit Seitenleiste:** Liste, Bildschirmgruppen und Flotte stehen für die IT jetzt links wie unter Inhalte und Verwaltung, auf dem Handy aufklappbar unter „Bildschirme: …“.

### Betrieb

- Nur der Server; keine Schritte von Hand.

## [0.129.0] – 2026-12-17

### Geändert

- **Eindeutige Begriffe:** Die Gruppen von Bildschirmen heißen jetzt „Bildschirmgruppen“ (Menü, Titel, Pfad), die Vorlagen für Hinweise „Textvorlagen“. So sind sie nicht mehr mit SSO-Gruppen, Host-Gruppen und Folien-Vorlagen zu verwechseln.
- **Notfall auslösen:** Die Auswahl für Standort oder Gruppe und das Feld für den eigenen Text erscheinen erst, wenn du die Option wählst.
- **Zabbix-Folien:** Zustände haben überall dieselben Farben (Hinweis orange, Problem rot); auf der WLAN-Folie ist ein Access Point, der unten ist, jetzt rot statt orange.

### Betrieb

- Server und Player in beliebiger Reihenfolge; keine Schritte von Hand.

## [0.128.0] – 2026-12-17

### Geändert

- **Navigation „Inhalte“:** Die acht Unterpunkte stehen jetzt wie unter Verwaltung in einer Seitenleiste mit drei Gruppen – Planen (Playlists, Kampagnen, Hinweise), Bausteine (Medien, Seiten, Fußleisten, Vorlagen) und Dauerhaft (Wegweiser). Auf dem Handy klappt sie unter „Inhalte: …“ auf, statt drei Zeilen Reiter zu belegen.
- „Inhalte“ öffnet die Playlists statt der Medien.

### Betrieb

- Nur der Server; keine Schritte von Hand.

## [0.127.1] – 2026-12-16

### Geändert

- **Einheitlichere Verwaltung:** Der Knopf „… anlegen“ steht auf allen Listen rechts in der Titelzeile (jetzt auch bei Playlists, Seiten, Kampagnen und Wegweiser). Knöpfe wie „Kampagne anlegen“ oder „Als Excel exportieren“ sind nicht mehr unterstrichen.
- Leere Listen sagen, mit welchem Knopf es weitergeht; die Zeitpläne führen die IT ohne Gruppen direkt zu „Gruppe anlegen“.
- Die Hinweise haben keinen Pfad mehr über dem Titel, „Bildschirm koppeln“ zeigt „Bildschirme › Koppeln“.
- Die Versionszeile steht auch auf kurzen Seiten unten am Fenster.

### Betrieb

- Nur der Server; keine Schritte von Hand.

## [0.127.0] – 2026-12-16

### Neu

- **Folie „Zabbix-Netzwerk“:** Switche und Router der gewählten Host-Gruppen – Geräte erreichbar, je Standort der höchste Uplink, die am stärksten ausgelasteten Ports und Ports mit Fehlern. Ein Uplink ist ein Port, dessen Beschreibung mit „Uplink“ beginnt.

### Betrieb

- **Reihenfolge:** erst die Player auf 0.127.0 bringen, dann Netzwerk-Folien anlegen – ein älterer Player lehnt ein Manifest mit ihnen ab und zeigt weiter seinen letzten Stand.
- Keine Migration. Der Zabbix-Benutzer der Datenquelle braucht Leserechte auf die Host-Gruppen der Switche.
- Uplinks erscheinen nur, wenn die Port-Beschreibung am Switch mit „Uplink“ beginnt und die Zabbix-Vorlage den Tag `description` setzt (Standard-Vorlagen tun das).

## [0.126.0] – 2026-12-16

### Neu

- **Erinnerung an das Secure-Boot-Zertifikat:** Der Bau nennt, bis wann das Zertifikat gilt, und weist ein Jahr vorher darauf hin. Verwaltung › Updates zeigt je Version Ablaufdatum und Fingerabdruck, ein Jahr vor Ablauf einen Hinweis und „Anderes Zertifikat als …“, wenn eine Version mit einem anderen Schlüssel signiert ist.

### Betrieb

- Die Datenbank bekommt beim Start des Servers eine Spalte (Migration `0073_update_secure_boot`).
- Ablaufdatum und Fingerabdruck erscheinen erst für Update-Pakete, die mit 0.126.0 gebaut sind; ältere Versionen zeigen „Secure Boot: kein Zertifikat im Paket“.
- Server und Bau-Dienst gemeinsam aktualisieren: Ein Server bis 0.125.x lehnt Pakete mit `secure-boot.pem` als „unerwartete Datei“ ab. Player brauchen kein Update dafür.

## [0.125.0] – 2026-12-16

### Neu

- **Zabbix-WLAN mit Verlauf:** Bei wenigen Standorten zeigt die Folie unter der Tabelle die verbundenen Geräte der letzten 24 Stunden (mit Höchstwert und Uhrzeit) und die fünf Access Points mit den meisten Geräten.
- **Zabbix-Standorte mit 24 Stunden:** Bis 4 Verbindungen bekommt jede eine Karte mit den Unterbrechungen je Stunde und dem Datenverkehr (empfangen und gesendet) mit Skala. Ab 5 bleibt die Liste.

### Betrieb

- Server und Player in beliebiger Reihenfolge. Player bis 0.124.x zeigen weiter die bisherige Ansicht; ein Server bis 0.124.x liefert keinen Verlauf, die neuen Player zeigen dann ebenfalls die bisherige Ansicht.
- Der WLAN-Verlauf füllt sich ab dem Update innerhalb von 24 Stunden.
- Die Unterbrechungen brauchen Lesezugriff des Zabbix-Benutzers auf die Trends der Tunnel (Standard bei Leserechten auf die Hosts). Der Verkehr erscheint nur, wenn die Schnittstelle des Tunnels in Zabbix so heißt wie der Tunnel (bei IPsec der Phase-1-Name, Tag `interface`).

## [0.124.0] – 2026-12-16

### Geändert

- **Feste Maschinen-ID je Player:** Sie kommt jetzt aus der Firmware (UUID des Mainboards) statt bei jedem Start neu. Alte Journal-Ordner (einer je bisherigem Start) löscht der Player beim Start.

### Betrieb

- Nur die Player (Image-Update), der Server bleibt unberührt. Nach dem Update wechselt die Maschinen-ID ein letztes Mal; Kopplung und VPN hängen nicht daran.
- Neue Hardware: vorher prüfen, dass die UUIDs je Gerät verschieden sind (`os-image/README.md`, Abschnitt „Maschinen-ID“).

## [0.123.1] – 2026-12-16

### Behoben

- **Zabbix-WLAN zeigte nur einen Standort und zu wenige Access Points:** Access Points mit gleichem Namen an verschiedenen Standorten (z. B. `AP01`) wurden zu einem zusammengelegt. Jetzt zählt die Seriennummer; HA-Paare zählen weiter einmal.
- **Zabbix-Probleme wie in Zabbix:** Zahlen und Liste der offenen Probleme kommen aus derselben Abfrage und lassen Probleme von deaktivierten Triggern, Items oder Hosts weg – wie die Zabbix-Oberfläche. Ein dort nicht mehr sichtbares Problem steht nicht mehr auf der Folie.

### Betrieb

- Nur der Server. Die Folien stimmen nach dem nächsten Abruf (spätestens nach einer Minute).

## [0.123.0] – 2026-12-16

### Neu

- **Verschlüsselte Datenpartition (Stufe 3b):** Neu installierte Player verschlüsseln `/var` beim ersten Start mit Secure Boot; den Schlüssel hält der TPM und gibt ihn nur mit unserem Secure Boot frei. Fortschritt im Startbild, ein Stromausfall mittendrin schadet nicht.
- Diagnose › System zeigt „Datenpartition“ (verschlüsselt oder warum nicht), das Wartungsmenü „Daten“; die Flotte meldet „Daten nicht verschlüsselt“.
- Der Installations-Stick öffnet bei „Gerät behalten“ auch eine verschlüsselte Datenpartition (mit dem TPM).

### Behoben

- **Player bekamen bei jedem Neustart eine neue DHCP-Adresse:** Sie meldeten sich mit einer Kennung aus der Maschinen-ID, die bei schreibgeschützter Wurzel je Start neu ist. Jetzt mit der MAC-Adresse – Reservierungen beim DHCP-Server greifen wieder.

### Betrieb

- **Reihenfolge: erst der Server, dann die Player.** Ein Server bis 0.122.x lehnt die Meldungen von Playern mit 0.123.0 ab (neues Feld zur Datenpartition), sie erscheinen dann offline.
- Bestehende Player bleiben unverschlüsselt und zeigen in der Flotte den Hinweis „Daten nicht verschlüsselt“. Verschlüsseln: mit einem Stick ab 0.123.0 neu installieren, „Gerät behalten“ wählen, mit Secure Boot starten. Im BIOS muss der TPM an sein (oft „PTT“ oder „fTPM“).
- Die Verschlüsselung ist noch nicht an echter Hardware geprüft: erst an einem Gerät ausprobieren (Prüfliste in `os-image/README.md`, Abschnitt „Datenpartition verschlüsseln“).
- Die neue DHCP-Kennung wirkt nach dem Image-Update; die alten Leases laufen beim DHCP-Server von selbst ab.

## [0.122.0] – 2026-12-16

### Neu

- **„Bau abbrechen“** unter Verwaltung › Updates mit Bestätigung; der Bau-Dienst hält binnen Sekunden an und räumt auf.
- **„Erneut versuchen“** in der Zeile eines Bildschirms, der für ein Update „Fehler“ oder „Zurückgesetzt“ meldet: Das Gerät versucht die Version im nächsten Nacht-Fenster noch einmal (oder sofort mit „Jetzt einspielen“).

### Geändert

- **Zurückziehen einer Freigabe** bricht einen laufenden Download auf den Playern sofort ab und löscht das Paket. Ein Einspielen, das schon läuft, wird nicht unterbrochen.

### Behoben

- Ein Bau, den ein Neustart des Bau-Dienstes unterbrochen hat (z. B. durch ein Update), endet sofort als „Abgebrochen“ statt erst nach 3 Stunden.

### Betrieb

- **Server und Bau-Dienst (`BAU_IMAGE`) gemeinsam auf 0.122.0 bringen.** Ein Bau-Dienst bis 0.121.x kennt „Bau abbrechen“ nicht und baut weiter; der Auftrag ist dann aber schon als abgebrochen vermerkt.
- Datenbank-Migration `0072_update_erneut` läuft beim Start des Servers.
- „Erneut versuchen“ und der Abbruch beim Zurückziehen wirken erst auf Playern mit 0.122.0. Reihenfolge Server/Player egal.

## [0.121.0] – 2026-12-16

### Geändert

- **Zabbix-WLAN mit mehr Inhalt, ruhiger aufgebaut:** drei Kacheln (Access Points online, verbundene Geräte mit Schnitt je AP, Datenverkehr ↓/↑) und darunter eine Tabelle je Standort mit Access Points, Geräten, Verkehr und „Auffällig“ – unten, lädt Firmware, CPU oder Speicher ab 80 % („hoch“) bzw. 90 % („kritisch“). Die eigene Spalte „Unten“ entfällt.
- Player ignorieren in den Live-Daten Felder, die sie nicht kennen, statt die ganze Antwort abzulehnen.

### Betrieb

- **Reihenfolge: erst die Player auf 0.121.0, dann der Server.** Das Update-Paket der Player lässt sich auf dem bisherigen Server hochladen und verteilen. Ein Player bis 0.120.x lehnt die Zahlen einer Quelle ab, sobald der Server neue WLAN-Werte mitschickt – alle Zabbix-Folien dieser Quelle zeigen dann keine aktuellen Zahlen, bis der Player aktualisiert ist.
- Ab 0.121.0 ignorieren Player Felder der Live-Daten, die sie nicht kennen. Künftige Erweiterungen der Zahlen brauchen diese Reihenfolge nicht mehr (neue Folienarten im Manifest weiterhin schon).

## [0.120.1] – 2026-12-16

### Behoben

- **Zabbix-WLAN zählte zu wenige Access Points:** Der Server ordnete Zustand und Geräte eines AP nur über die letzte Zahl seines SNMP-Index zu. Bei APs ist der Index ihre ID als Zeichenkette, deren letzte Zahl das letzte Zeichen ist – APs, deren Name gleich endet, wurden zu einem zusammengelegt. Jetzt zählt der ganze Index.

### Betrieb

- Nur der Server: nach dem Update stimmt die Zahl beim nächsten Abruf (spätestens nach einer Minute). Kein Player-Update nötig.

## [0.120.0] – 2026-12-16

### Neu

- **Vorlage „Zabbix-Standorte“:** die Verbindungen zwischen den Standorten über die VPN-Tunnel der Firewalls, je Paar mit „Oben“, „Eingeschränkt“, „Unten“ oder „Keine Daten“; Ausfälle zuerst. Den Ziel-Standort eines Tunnels erkennt die Folie am Tunnelnamen; was nicht passt, ordnest du im Editor von Hand zu oder blendest es aus. Der Standort einer Firewall kommt aus ihrem Host-Tag `standort` in Zabbix.

### Betrieb

- Die Datenbank bekommt eine neue Tabelle (Migration läuft beim Start von selbst). Keine neue Zabbix-Methode. **Reihenfolge:** erst die Player auf 0.120.0 bringen, dann Standort-Folien anlegen – ein älterer Player lehnt ein Manifest mit ihnen ab und zeigt weiter seinen letzten Stand.

## [0.119.1] – 2026-12-16

### Behoben

- **Bildschirm mit nur Zabbix-Folien blieb beim Rückfall (Logo, Uhr, Datum):** Der Player lehnte jeden Stand mit Vorlagen-Folien ohne Spielplan ab – auch Zabbix-Folien und Hinweise, die keinen brauchen. In der Diagnose stand nur „lädt neuen Stand“. Der Server gibt solchen Ständen jetzt einen leeren Spielplan mit, der Player verlangt ihn nur noch für Folien, die ihn zeigen.

### Neu

- **Diagnose nennt, warum ein neuer Stand nicht übernommen wird:** „Problem beim Laden“ mit dem Grund (abgelehnt, Datei nicht geladen, kein Platz), auch als Hinweis in der Flotte.

### Betrieb

- Für die Behebung reicht der Server 0.119.1: betroffene Bildschirme übernehmen ihren Stand beim nächsten Abgleich (spätestens nach wenigen Minuten), ohne Player-Update. Den Grund in der Diagnose melden erst Player mit 0.119.1.

## [0.119.0] – 2026-12-16

### Neu

- **Vorlage „Zabbix-Host-Gruppen“:** je Host-Gruppe, wie viele Hosts ohne Problem sind und wie schwer die Probleme der übrigen sind; Gruppen mit Problemen zuerst.
- **Vorlage „Zabbix-Engpässe“:** die fünf Hosts mit der höchsten CPU-Last, dem vollsten Arbeitsspeicher und dem vollsten Plattenplatz aus den Standard-Vorlagen für Linux und Windows; ab 80 % mit „hoch“, ab 90 % mit „kritisch“.
- Beide Folien zeigen ohne Auswahl alles; optional wählst du bis zu 20 Host-Gruppen aus einer Liste, die der Server alle 15 Minuten aus Zabbix lädt.

### Betrieb

- Die Datenbank bekommt eine neue Tabelle (Migration läuft beim Start von selbst). Die Rolle des API-Benutzers in Zabbix braucht zusätzlich `hostgroup.get`. **Reihenfolge:** erst die Player auf 0.119.0 bringen, dann diese Folien anlegen – ein älterer Player lehnt ein Manifest mit ihnen ab und zeigt weiter seinen letzten Stand.

## [0.118.0] – 2026-12-16

### Neu

- **Vorlage „Zabbix-WLAN“:** Access Points online und verbundene Geräte, je Standort die Access Points und Geräte (Standorte mit Ausfall zuerst) und die Liste der Access Points, die unten sind oder Firmware laden. Die Zahlen kommen vom WLAN-Controller der Firewalls über die SNMP-Vorlage der Firewalls in Zabbix; ein Access Point an zwei Firewalls zählt einmal.

### Betrieb

- Nichts von Hand am Server. **Reihenfolge:** erst die Player auf 0.118.0 bringen, dann WLAN-Folien anlegen – ein älterer Player lehnt ein Manifest mit WLAN-Folie ab und zeigt weiter seinen letzten Stand.

## [0.117.0] – 2026-12-16

### Neu

- **Vorlage „Zabbix-Firewalls“:** je Firewall eine Karte mit dem schwersten offenen Problem, CPU, Speicher und Platte (ab 80 % mit „hoch“, ab 90 % mit „kritisch“), Laufzeit, Hochverfügbarkeit und Sitzungen; „Neu gestartet um … Uhr“ nach einem Neustart. Firewalls mit Problemen stehen vorn. Die Werte kommen aus der SNMP-Vorlage der Firewalls in Zabbix, ohne dass jemand sie auswählt.

### Betrieb

- Nichts von Hand am Server. **Reihenfolge:** erst die Player auf 0.117.0 bringen, dann Firewall-Folien anlegen – ein älterer Player lehnt ein Manifest mit Firewall-Folie ab und zeigt weiter seinen letzten Stand.

## [0.116.1] – 2026-12-16

### Behoben

- **Secure Boot in Diagnose und Notfall-Konsole:** Der Agent las die UEFI-Variablen unter einer falschen Kennung und meldete deshalb nie, ob Secure Boot an ist. Die Diagnose zeigte „noch nicht gemeldet“, auch bei eingeschaltetem Secure Boot.

### Betrieb

- Die Anzeige kommt erst mit dem Player-Image 0.116.1: Image bauen, unter Verwaltung › Updates hochladen und freigeben. Am Server ist nichts von Hand zu tun.

## [0.116.0] – 2026-12-16

### Neu

- **Vorlage „Zabbix-WAN“:** Internet und WAN der Firewalls auf einen Blick, ohne Werte auszuwählen. Je Firewall die Leitungen mit Oben/Unten und Verkehr und die SD-WAN-Prüfungen mit Latenz, Jitter, Verlust und Urteil („Gut“, „Erhöht“, „Keine Antwort“). Die Zahlen kommen aus der SNMP-Vorlage der Firewalls in Zabbix; den Standort einer Firewall nennt das Host-Tag `standort`.

### Betrieb

- Nichts von Hand: keine neuen Secrets, Ordner oder Umgebungsvariablen. Die Rolle des API-Benutzers in Zabbix braucht `item.get` und `host.get` (schon für Statistik und Karte nötig). **Reihenfolge:** erst die Player auf 0.116.0 bringen, dann WAN-Folien anlegen. Ein älterer Player lehnt ein Manifest mit WAN-Folie ab und zeigt weiter seinen letzten Stand – nach einem Neustart nur den Rückfall.

## [0.115.0] – 2026-12-15

### Neu

- **Vorlage „Zabbix-Karte“ mit eigenem Editor:** Hosts aus Zabbix auf einem Bild aus den Medien oder einem Raster platzieren und verbinden – per Maus oder Tastatur. Auf dem Bildschirm zeigt jeder Host seinen Zustand mit Zeichen, Wort und Farbe; Hosts, die es in Zabbix nicht mehr gibt, werden genannt.

## [0.114.0] – 2026-12-15

### Neu

- **Vorlage „Zabbix-Statistik“:** der Verlauf von bis zu 4 Werten aus Zabbix über 6 Stunden, 24 Stunden oder 7 Tage – je Wert ein Feld mit letztem Wert, Minimum, Maximum und Linie. Die Werte wählst du über Host und Wert aus einer Liste, die der Server alle 15 Minuten aus Zabbix lädt.

### Geändert

- Der Abruf von Zabbix nutzt zusätzlich `item.get`, `history.get` und `trend.get`, sobald Statistik-Folien Werte zeigen.

## [0.113.0] – 2026-12-15

### Neu

- **Vorlage „Zabbix-Übersicht“:** Folie mit offenen Problemen nach Schweregrad, überwachten Hosts und den wichtigsten Problemen mit Host und Dauer. Wählbar in Playlists, deren Bereich eine Zabbix-Datenquelle hat. Die Zahlen kommen jede Minute neu; sind sie älter als 5 Minuten oder fehlen, sagt die Folie es. Ohne Netz zeigt der Bildschirm den letzten Stand.
- Verwaltung › Datenquellen: Karte „Genutzt in“ mit den Playlists, die eine Quelle zeigen. Eine genutzte Quelle lässt sich nicht löschen.

### Geändert

- Der Abruf von Zabbix holt zusätzlich die wichtigsten offenen Probleme (`trigger.get`). Die Rolle in Zabbix braucht diese Methode.

## [0.112.0] – 2026-12-15

### Neu

- **Verwaltung › Datenquellen:** neben dem Spielplan weitere Datenquellen je Bereich, zuerst **Zabbix** (ab Version 8). Der Server ruft jede Minute ab und zeigt Version, überwachte Hosts und offene Probleme nach Schweregrad, dazu ein Abruf-Protokoll und „Jetzt abrufen“. Das API-Token liegt nur als Datei auf dem Server (`deploy/secrets/datenquellen/`), in der Verwaltung steht nur ihr Name.

### Geändert

- Menü: „Datenquelle“ heißt jetzt „Datenquellen“; der Spielplan ist von dort erreichbar.

### Betrieb

- **Compose-Datei geändert:** Der Worker bindet `deploy/secrets/datenquellen/` nach `/run/datenquellen` ein (Variable `DATENQUELLEN_SECRETS`). `git pull` im Ordner, dann `./secrets-erzeugen.sh` (legt den Ordner an), dann `docker compose up -d` – siehe `deploy/README.md`, „Aktualisieren“.
- Tokens als Datei in diesen Ordner, lesbar für den Benutzer des Workers (`node`).

## [0.111.0] – 2026-12-15

### Neu

- **Notfall je Bereich ein- und ausschalten:** neue Funktion „Notfall“ unter Verwaltung › Bereiche. Ohne sie gibt es für den Bereich keinen Notfall-Knopf und kein Auslösen. Ausschalten fragt immer nach und geht erst, wenn kein Notfall läuft. Bestehende Bereiche behalten den Notfall. Verwaltung › Notfall-Texte nennt Bereiche ohne Notfall.

## [0.110.0] – 2026-12-15

### Neu

- **Display-Wächter über RS232:** Der Player hält Samsung-Displays alle 5 Minuten auf dem richtigen Eingang und im richtigen Zustand (an, in der Abschaltzeit Standby) und weckt das Display nach einem Neustart.
- **Eingang am Display** auf der Seite des Bildschirms: übernimmt ihn bei der ersten Display-Prüfung, lässt sich ändern oder abschalten. Die Diagnose zeigt Eingang und letzte Korrektur, die Ereignisse das Übernehmen und Ändern.

### Geändert

- **Display prüfen** findet auch Displays mit einer anderen MDC-ID als 0 oder 1.

## [0.109.0] – 2026-12-15

### Neu

- **Notfall-Konsole:** Neuer Punkt `D` Display – prüfen, einschalten und Schalten testen (10 Sekunden aus, dann wieder an). „Zustand anzeigen“ nennt zusätzlich Gerät mit BIOS, Secure Boot, Display und Verbindungsabbrüche; „Verbindung prüfen“ den Stand des Displays.
- **Geräte-Info (Strg+Alt+I):** zeigt Gerät (Hersteller, Modell) und ob das Display steuerbar ist oder von der IT ausgeschaltet wurde.
- **Hilfe („i“)** auch auf den Seiten zum Anlegen, Bearbeiten und Prüfen, an „Braucht Aufmerksamkeit“ in der Flotte; die Diagnose verweist auf Geräte-Info und Notfall-Konsole.

### Geändert

- **Handbuch:** Das Wartungsmenü der Notfall-Konsole erscheint als Liste statt als Text voller „|“; Tasten, Befehle und Pfade stehen in Schreibmaschinenschrift statt mit sichtbaren Backticks. Tabellen lehnt das Handbuch künftig beim Laden ab.
- **Handbuch:** Notfall-Konsole, Geräte-Info, „Schwarz“ unter Fehler am Bildschirm, Einstieg Player (Secure Boot prüfen, RS232-Kabel) und Täglicher Betrieb (Abbrüche, Filter Gerät) aktualisiert.

## [0.108.0] – 2026-12-15

### Neu

- **Display schalten über RS232:** „Display aus/an“ und die Abschaltzeit schalten Samsung-Displays (MDC, z. B. QM43C) über das serielle Kabel; ohne Antwort dort weiter über HDMI-CEC. Die Meldung nennt den Weg („Display aus per RS232“). Display aus/an gibt es damit auch auf Geräten ohne HDMI-CEC.

## [0.107.0] – 2026-12-15

### Neu

- **Geräteangaben:** Der Player meldet Hersteller, Modell, Board, BIOS, CPU, Arbeitsspeicher und SSD. Die Diagnose zeigt sie unter System › Gerät, die Flotte unter dem Namen mit Filter „Gerät“, der Excel-Export mit Gerät und BIOS. Ein anderes Modell oder BIOS steht in den Ereignissen.
- **Verlauf der Verbindungsabbrüche** in Diagnose › Netzwerk.

### Geändert

- **Verbindungsabbrüche:** Ruhige, aber gesunde Verbindungen enden nicht mehr nach 90 Sekunden (die Pings des Gateways zählen jetzt als Lebenszeichen). Neustarts des Servers zählen nicht mehr als Abbruch. Die Flotte warnt erst bei mehr als 12 Abbrüchen in 2 Stunden statt ab 5 in 24 Stunden.

## [0.106.0] – 2026-12-15

### Neu

- **Secure Boot in der Diagnose:** Unter System steht „Secure Boot“ mit An, Aus oder Setup-Modus (Schlüssel gelöscht, aber noch nicht eingetragen). Der Player liest das aus der Firmware und meldet es mit den Hardware-Werten.

### Geändert

- **Hinweise:** Ein beendeter Hinweis wandert sofort nach „Abgelaufen“; vorher konnte er direkt nach dem Beenden noch unter „Läuft jetzt“ stehen.
- **Flotte:** Kürzel, Standort, Software-Angaben und Messwerte brechen nicht mehr mitten im Wort oder zwischen Zahl und Einheit um; die letzte Meldung steht kurz als „heute, 17:53“ oder „14.12., 09:05“.

## [0.105.0] – 2026-12-15

### Neu

- **Display prüfen:** Der Player stellt fest, ob er das Display über RS232 (Samsung MDC, z. B. QM43C) oder HDMI-CEC steuern kann – einmal nach dem Start und auf Knopfdruck in der Diagnose. Die Diagnose zeigt unter System die „Display-Steuerung“ mit Modell, an/aus, Eingang und Temperatur des Displays; der Selbsttest nennt sie mit. Ein/Aus und Eingang über RS232 folgen.

## [0.104.0] – 2026-12-15

### Behoben

- **Update auf Playern mit ausgeschaltetem Display:** Ein ausgeschaltetes Display meldet sich oft ganz vom Anschluss ab; dann kann die Oberfläche nicht starten, und das Update wurde zurückgesetzt. Ohne Display gilt eine neue Version jetzt als gesund, wenn der Player den Server erreicht.
- **Keine Neustart-Schleife der Anzeige ohne Display:** Der Player startet die Anzeige nicht mehr alle drei Minuten neu, solange kein Display angeschlossen ist.

### Geändert

- **Diagnose und Flotte:** „Display aus oder nicht angeschlossen“ statt „Kein Signal“, mit Hinweis, was der Player dann tut.
- **Logs in der Diagnose** enthalten jetzt auch die Meldungen von cage und Chromium – sie zeigen, warum die Oberfläche nicht startet.

## [0.103.0] – 2026-12-15

### Sicherheit

- **Secure Boot mit eigenen Schlüsseln (Player):** Liegen Schlüssel und Zertifikat in den lokalen Bau-Einstellungen, signiert der Bau Bootloader und Kernel-Pakete von Image und Installations-Stick. Im Setup-Modus der Firmware trägt der Player die eigenen Schlüssel selbst ein; danach startet nur noch, was mit diesem Schlüssel signiert ist. Der Schlüssel kommt nie ins Image.

## [0.102.0] – 2026-12-15

### Neu

- **Übersicht:** Kennzahl „Hinweise laufen jetzt“ mit der Zahl der geplanten Hinweise und einem Link zur Liste der Hinweise.

## [0.101.2] – 2026-12-15

### Behoben

- **Vorlagen:** Die Formatwahl (Quer/Hoch) lief bei breiteren Fenstern in das Feld „Höchstens Produktionen“ daneben. Die Felder brechen jetzt um, statt sich zu überlagern.

## [0.101.1] – 2026-12-15

### Behoben

- **Notfall-Konsole:** Die Tastatur war weiter englisch belegt. Ursache: Die Einstellung zeigte im Image ins Leere. Das Image bringt die deutsche Belegung jetzt als eigene Datei mit und lädt sie vor der Anmeldung mit festem Namen.

## [0.101.0] – 2026-12-15

### Neu

- **Wartungsmenü an der Notfall-Konsole:** Nach der Anmeldung (`Strg+Alt+F9`) erscheint ein Menü statt einer Shell: Zustand, Verbindung prüfen (wie `Strg+Alt+I`), Protokolle, Anzeige, Agent oder VPN neu starten, Netzwerk neu anfordern, Protokolle auf einen USB-Stick sichern, Shell, Neustart und Ausschalten nach Rückfrage. „0“ und 10 Minuten ohne Eingabe melden ab und zeigen wieder das Bild.
- **Anmeldung an der Notfall-Konsole in der Diagnose:** Jede Anmeldung steht unter Ereignisse und im Protokoll – nach einer Anmeldung ohne Netz, sobald der Player wieder verbunden ist.

### Behoben

- **Notfall-Konsole:** Nach Eingabe von `root` kam keine Passwortabfrage. Ursache: Das Programm `login` ist ab Debian 13 nicht mehr fest im Grundsystem und fehlte im Image. Es ist jetzt ausdrücklich enthalten.
- **Notfall-Konsole:** Die Tastatur war englisch belegt (z. B. `y` und `z` vertauscht, auch im Passwort). Der Player lädt die deutsche Belegung jetzt vor der Anmeldung.

## [0.100.1] – 2026-12-15

### Geändert

- **Monatsspielplan im Hochformat:** oben und unten 40 px Rand statt 96 px – mehr Platz für Termine. Links und rechts sowie alle anderen Vorlagen bleiben wie bisher.

## [0.100.0] – 2026-12-14

### Sicherheit

- **Bootmenü der Player gesperrt:** Beim Start lässt sich die Kernel-Kommandozeile nicht mehr ändern; eine Konsole ohne Passwort ist damit nicht mehr möglich. Bestehende Player übernehmen das beim ersten Start nach dem Update.
- **Notfall-Konsole mit Wartungspasswort:** `Strg+Alt+F9` am Player zeigt eine Anmeldung für root mit dem Wartungspasswort aus den lokalen Bau-Einstellungen (nur als Hash). Ohne Passwort im Image bleibt root gesperrt. Andere Textkonsolen haben keine Anmeldung.

### Neu

- **Handbuch:** Geräte-Info (`Strg+Alt+I`) und Notfall-Konsole als Themen der Fehlersuche; Einstieg 3 der IT nennt Firmware-Passwort und USB-Sperre als Schritt je Gerät.

## [0.99.0] – 2026-12-14

### Neu

- **Handbuch mit Einstieg:** Redaktion und IT lesen sich in vier kurzen Teilen ein – wie das System denkt, die erste Playlist, prüfen, was läuft, typische Aufgaben bzw. Aufbau, Einrichten, ein Player vom Auspacken bis zum Betrieb, täglicher Betrieb. Für „Hinweise schreiben“ gibt es einen kurzen Einstieg.
- **Kombinieren (Redaktion):** was mit was zusammenspielt, Rezepte für Foyer, Kasse, Flure und Bildschirmwände, und die Rangfolge von Notfall bis Rückfall.
- **Fehlersuche (IT):** Vorgehen vom Symptom zur Ursache, was der Bildschirm zeigt, jeder Hinweis der Flotte erklärt, „Inhalt erscheint nicht“, Anmeldung und Rechte; dazu Diagnose, Monitoring, Ansicht als, Notfall-Texte und die Einstellungen eines Bildschirms als eigene Themen.
- „i“ an Diagnose, Bildschirm, Ansicht als, Notfall-Texte und Wegweiser.

### Geändert

- Alle Themen des Handbuchs ausführlicher: was eine Funktion ist, wann man sie braucht, Schritte, Grenzen und typische Fehler.

## [0.98.0] – 2026-12-14

### Neu

- **Hinweise neu:** Ein Hinweis hängt am Ort (Gruppen) statt an einer Playlist und läuft dort, egal welche Playlist gerade läuft – als **Band** über der Fußleiste oder als **eigene Folie** nach jeder dritten Folie. Schreiben in vier Schritten (Was, Wo, Wie, Wann) mit Vorschau quer/hoch; „Ab sofort“ oder geplant, „Bis“ heute, morgen, eine Woche oder ein Tag. Die Liste zeigt „Läuft jetzt“ (mit „Beenden“), „Geplant“ und „Abgelaufen“ (mit „Erneut zeigen“).
- **Vorlagen für Hinweise:** Die Redaktion legt häufige Hinweise an; wer einen Hinweis schreibt, startet mit einem Klick.
- **Hinweise am Ort freigeben:** Auf der Zeitplan-Seite einer Gruppe schaltet die Redaktion frei, ob das Personal dort Hinweise zeigen darf.

### Geändert

- Die Freigabe „Für Hinweise freigeben“ an der Playlist entfällt. Laufende Hinweise werden zu Bändern in den Gruppen, in denen ihre Playlist lief; diese Gruppen sind freigegeben (Migration 0059; braucht das aktuelle Player-Image).
- Abgelaufene Hinweise verschwinden nach 30 Tagen aus der Liste.

## [0.97.0] – 2026-12-14

### Neu

- **Bildschirme umbenennen:** „Umbenennen“ in der Titelzeile eines Bildschirms (IT). Das Kürzel bleibt, die Bildschirme bekommen den neuen Namen mit dem nächsten Manifest.

### Geändert

- **„Versetzt abspielen“ einfacher:** ein Schalter; die Reihenfolge folgt dem Kürzel und lässt sich bei Bedarf mit „Reihenfolge ändern“ sortieren. Playlists mit nur einer Folie nennt die Karte, weil dort alle Bildschirme dasselbe zeigen.

## [0.96.0] – 2026-12-14

### Neu

- **Handbuch in der App:** Kapitel je Rolle (Redaktion, Hinweise schreiben, Wegweiser schalten, Notfall auslösen, Bildschirme pflegen, Verwaltung), eigene Rollen zuerst, Suche über alle Themen. Erreichbar über „Handbuch“ oben rechts bzw. im Kontomenü.
- **„i“ an den Seiten und Karten:** öffnet das passende Thema als Seitenleiste, ohne die Seite zu verlassen; „Im Handbuch weiterlesen“ führt zum ganzen Kapitel.

## [0.95.0] – 2026-12-14

### Neu

- **Gruppe versetzt abspielen:** Auf der Zeitplan-Seite einer Gruppe wählt die Redaktion unter „Wiedergabe“ zwischen „Alle gleich“ und „Versetzt“: Jeder Bildschirm beginnt an einer anderen Folie, sodass nebeneinander hängende Bildschirme nicht dasselbe zeigen. Die Reihenfolge der Bildschirme lässt sich ändern. Die Bildschirme wechseln gemeinsam nach der Uhr, auch nach einem Neustart. Die Seite der Gruppe und die Liste der Gruppen zeigen den Stand (Migration 0058; braucht das aktuelle Player-Image).

## [0.94.2] – 2026-12-14

### Geändert

- **Playlist bearbeiten:** Die Karte „Einstellungen“ (Name, Format, Fußleiste, Hinweise) steht rechts ganz oben, vor „So läuft sie“ und „Läuft auf“ – ohne Scrollen sichtbar.

## [0.94.1] – 2026-12-14

### Behoben

- **Haken und Auswahlen nach dem Speichern leer:** Nach „Speichern“ sprangen unveränderte Haken auf leer, z. B. Funktionen eines Bereichs (auch bei Montage, Gruppe und Anzeige eines Bildschirms und den Einstellungen einer Playlist). Die Formulare behalten jetzt ihren Stand.

### Geändert

- **Darstellung: Logo und Schriften hochladen** in einer Ablage wie bei den Medien (hierher ziehen oder „… auswählen“); die Datei geht gleich nach der Auswahl hoch. „Entfernen“ ist nur noch so breit wie sein Text.

## [0.94.0] – 2026-12-14

### Neu

- **Konten löschen:** Unter Verwaltung › Benutzer auf der Seite eines Kontos („Konto löschen“) oder per Auswahl in der Liste, mit Bestätigung. Rollen, Sitzungen und Anmeldedaten gehen mit, das Protokoll behält den Namen. Das eigene Konto und das letzte IT-Konto lassen sich nicht löschen. Ist ein Firmenkonto noch in einer SSO-Gruppe, weist die Seite darauf hin, dass es bei der nächsten Anmeldung neu entsteht.
- **Automatisch aufräumen:** Firmenkonten ohne Rolle, die sich eine einstellbare Zeit nicht angemeldet haben (30–730 Tage), löscht auf Wunsch ein nächtlicher Auftrag (Migration 0057). Betroffene Konten tragen „Wird aufgeräumt“.
- **Filter in der Benutzerliste:** Alle, Ohne Rolle, Länger nicht angemeldet – mit Anzahl. Die Art des Kontos steht jetzt klein unter dem Namen.

## [0.93.3] – 2026-12-14

### Behoben

- **Logo in der Fußleiste zu klein:** Das Logo füllt jetzt 80 % der Leistenhöhe, behält sein Seitenverhältnis und darf so breit werden wie sein Platz (links bündig links, rechts bündig rechts). Bisher griff die Breitengrenze der Rückfall-Anzeige mit, ein rundes Logo wurde gestaucht und ein breiter Schriftzug nur etwa halb so hoch gezeichnet.

## [0.93.2] – 2026-12-14

### Geändert

- **Bau-Dienst räumt nach jedem Bau auf**, auch nach einem fehlgeschlagenen: Arbeitsordner im Container geleert, im Volume `bau` nur die Dateien des Auftrags (keine fehlerhaften Images mehr). Der Paket-Zwischenspeicher wird mit dem wöchentlichen Neuaufbau geleert.
- **Bau-Aufträge:** Die Datenbank behält die letzten 20 mit Protokoll; ältere löscht der stündliche Aufräumauftrag (Migration 0056).

## [0.93.1] – 2026-12-14

### Geändert

- **Baustein „Woche“ in schmalen Zonen** (Seitenspalte im Querformat): Der Tag steht als Kopfzeile über seinen Vorstellungen, darunter nur Uhrzeit und Titel; der Status („Ausverkauft“) steht klein unter dem Titel. Titel bekommen so deutlich mehr Breite und brechen ausgeglichener um. Breite Zonen bleiben eine Tabelle; „spielfrei“ steht jetzt bündig mit den Titeln.

## [0.93.0] – 2026-12-14

### Geändert

- **Links neu gestaltet:** Namen in Tabellen, Karten und Kacheln stehen fett in Schriftfarbe ohne Unterstreichung (Linie bei Maus oder Fokus). „Mehr“-Links („Alle Ausnahmen“, Hinweise unter den Kennzahlen der Übersicht) in Akzentfarbe mit ›. Links mitten im Satz behalten eine feinere Linie.
- **Aktionen als Knöpfe:** „Medien hochladen“, „Seite anlegen“, „Playlist anlegen“, „Player koppeln“, „Herunterladen“ (Logs), „SSO-Gruppen verwalten“, „Gruppen öffnen“ und „Abbrechen“ beim zweiten Faktor sind Knöpfe statt Textlinks.
- **Bereiche:** „Aktiv“ und „Archiviert“ als Pillen mit Anzahl.

## [0.92.3] – 2026-12-14

### Behoben

- **„Seite verlassen?“ ohne sichtbaren Grund:** Ein abgebrochener Bestätigungsdialog (z. B. „Ring ändern“ oder „Freigabe ändern“ auf der Update-Seite, Auswahl-Leisten) galt später als ungespeicherte Änderung, sobald sich danach die Auswahl oder die Seite änderte. Bestätigungsdialoge sind jetzt vom Schutz beim Verlassen ausgenommen.
- **Baustein „Woche“ in schmalen Zonen:** Zusätze wie „Ausverkauft“ wurden am rechten Rand abgeschnitten; sie brechen jetzt vor dem Punkt um.

### Geändert

- **Flotte:** Die Zeile mit freiem Speicher, Latenz und Laufzeit unter den Messwerten entfällt; die Werte stehen weiter in der Diagnose und im Excel-Export.

## [0.92.2] – 2026-12-14

### Geändert

- **Anmeldeseite:** kürzer und ohne Interna. Die Karte beginnt mit „Bei Infobildschirme anmelden“ und gleich dem Knopf fürs Firmenkonto; das lokale Konto steht nach „oder“ mit dem Hinweis „Für eingeladene Partner und den Notzugang der IT“ statt unter dem Namen eines Bereichs. Hinweise ohne „Identity Provider“; die unbeschrifteten Symbole links entfallen.

## [0.92.1] – 2026-12-13

### Entfernt

- **„Bitte prüfen“ aus früheren Umstellungen:** der Hinweis zu übernommenen Spielstätten an Vorlagen-Folien (Umstieg von Anzeigegruppen, 0.73.0) und „Bitte Fußleiste prüfen“ mit „Passt so“ in den Playlist-Einstellungen (Umstieg auf Fußleisten je Playlist, 0.88.0). Es war keiner mehr offen.

## [0.92.0] – 2026-12-13

### Entfernt

- **Manifest je Player-Version:** Alle Player bekommen das vollständige Manifest. Die Rücksicht auf Player vor 0.89.0 entfällt, ebenso der Hinweis „Ältere Player“ in Flotte, Diagnose und Playlist und die Zahl „zeigen die Meldung nicht“ beim Notfall. Ein Gerät mit altem Image zeigt bis zu seinem Update den Rückfall und steht in der Diagnose als „Agent veraltet“.
- **Diagnose:** Keine Hinweise „braucht Agent ab …“ mehr; ein unbekannter Befehl heißt „der Agent kennt den Befehl nicht – bitte aktualisieren“.
- Das Feld `layout` im Manifest (nur für Player 0.47.0 bis 0.52.0) und nicht mehr genutzter Code.

### Geändert

- Kürzel-Vorschlag für Bereiche und Standorte aus einer gemeinsamen Funktion.

## [0.91.0] – 2026-12-13

### Geändert

- **Playlist bearbeiten überarbeitet:** Folien links mit Ablaufbalken, rechts Vorschau, wo sie läuft, und Einstellungen. Alle Hinweise zur Wiedergabe in einer Box.
- **Live-Sortieren:** Folien am Griff ziehen – die anderen rutschen zur Seite. Pfeile und Tastatur gehen weiter.
- **Ein Speichern** für Reihenfolge und Dauer, mit „Verwerfen“; Dauer mit − / +.
- **Folien hinzufügen:** Medien und Seiten als Kacheln mit Vorschau, Suche und Filtern, mehrere auf einmal und an der gewünschten Stelle.
- Entfernen und Dauer für mehrere Folien über die Auswahl.
- **Verwaltung › Standorte überarbeitet:** Liste mit Zustand der Bildschirme, Gruppen und wer pflegen darf; eigene Seite je Standort zum Umbenennen, Verschieben von Bildschirmen und Löschen. Kürzel wird aus dem Namen vorgeschlagen.

## [0.90.0] – 2026-12-13

### Geändert

- **Darstellung überarbeitet:** Einstellungen links, eine Vorschau rechts (Produktion im Fokus, Fußleiste, wichtiger Text, Ersatzbild; quer und hoch), die sofort folgt. Ein „Speichern“ oben mit Stand der Änderungen.
- **Farben als Kacheln:** mit Kontrast, Farbwahl und Feld für #rrggbb. Ist eine Farbe zu hell, schlägt die Seite eine dunklere im selben Ton vor – ein Klick übernimmt sie. Gilt auch für die Farbe „Wichtig“.

## [0.89.0] – 2026-12-13

### Neu

- **Texte in der Fußleiste:** bis zu drei Texte mit Symbol und „Gilt bis“, im Platz „Texte“ oder über die ganze Leiste (Uhr bleibt klein rechts). Sie wechseln nach der Uhr (8–20 Sekunden), auf allen Bildschirmen gleichzeitig.
- **Wichtig:** Ein Text kann als Band über der ganzen Leiste stehen, bis „Gilt bis“ vorbei ist. Die Farbe stellst du unter Verwaltung › Darstellung ein.
- **Länge geprüft:** Der Editor zeigt beim Tippen, ob ein Text passt oder kleiner wird; zu lange Texte lassen sich nicht speichern. Für Innenräume kann eine Fußleiste Lauftext erlauben.
- 14 Symbole, darunter neu Achtung, Einlass, Beginn, Kasse, Treppe, Barrierefrei, Handy aus und Fotografieren verboten.

### Behoben

- Web-Adresse und Logo fehlten in der Fußleiste, wenn eine Playlist nur Medien zeigte.

### Geändert

- Texte zeigen Player ab 0.89.0; ältere zeigen die Plätze ohne Texte.

## [0.88.0] – 2026-12-13

### Neu

- **Fußleisten:** Unter Inhalte › Fußleisten legst du Fußleisten mit drei Plätzen an (Links, Mitte, Rechts: Logo, Uhr und Datum, Nächste Vorstellung, Web-Adresse mit QR-Code oder leer) und wählst sie in den Einstellungen einer Playlist. Die Fußleiste steht unter allen Folien und bleibt beim Wechsel stehen.
- **Nächste Vorstellung nie leer:** Ist heute keine mehr oder zeigt die Folie sie schon, nennt die Fußleiste die nächste danach („Morgen 18:00“).

### Geändert

- **Seiten ohne Fußleiste:** Die Raster „Haupt + Fuß“ und „Haupt + Seite + Fuß“ entfallen. Das Update macht aus jeder Fußleiste einer Seite eine benannte Fußleiste und hängt sie an die Playlists; wo die Seiten verschiedene hatten, steht „Bitte Fußleiste prüfen“.
- Die Anordnung der Fußleiste aus 0.86.0 entfällt zugunsten der drei Plätze.
- Fußleisten zeigen Player ab 0.88.0; ältere spielen ohne.

## [0.87.0] – 2026-12-13

### Geändert

- **Format als Icon:** Querformat, Hochformat und „Quer und hoch“ erscheinen in der ganzen Verwaltung mit eigenem Icon – als kurzer Chip („Quer“, „Hoch“) in Listen und Kacheln (Bildschirme, Gruppen, Playlists, Medien), mit Icon und vollem Namen in Auswahlen (Playlist anlegen, Vorlagen, Zeitreise, Montage beim Koppeln und am Bildschirm). Die Vorschau-Umschalter heißen „Quer“ und „Hoch“ statt „Hochkant“.
- **Textfelder** lassen sich nur noch nach unten vergrößern, nicht mehr über ihre Spalte hinaus.
- **Medium:** Getippte Angaben bleiben stehen, auch wenn die Seite während des Umrechnens oder Speicherns neu lädt.

## [0.86.0] – 2026-12-13

### Neu

- **Text ausrichten:** In der Text-Zone einer Seite und bei Hinweisen lässt sich der Text links, mittig oder rechts und oben, mittig oder unten ausrichten.
- **Fußleiste anordnen:** Links, Mitte, Rechts oder Verteilt (Logo, Uhr und Adresse über die ganze Breite). Neue Fußleisten sind verteilt, bestehende bleiben, wie sie sind.

### Geändert

- **Keine doppelte Vorstellung:** Die Fußleiste lässt die nächste Vorstellung weg, wenn die Seite schon „Heute“ oder „Woche“ zeigt oder die Vorstellung zur Produktion einer anderen Zone gehört. Der Editor weist darauf hin.
- Ausrichtung und Anordnung zeigen Player ab 0.86.0; ältere bleiben links.

## [0.85.0] – 2026-12-13

### Neu

- **Medien-Übersicht für viele Medien:** Suche nach Name oder Kürzel, Filter mit Anzahl (Bilder, Videos, Unbenutzt, Prüfen), Sortierung, Raster oder Liste, „Weitere anzeigen“. Mehrere Medien auswählen und auf einmal löschen (nur unbenutzte) – die IT kann sie auch in einen anderen Bereich kopieren oder verschieben. Hochladen öffnet sich über „Dateien hochladen“.
- **Medium im Detail:** Vorschau im Display-Rahmen je Format mit Anteil des Zuschnitts, „Verwendet in“ mit Playlist, Seite und Kampagne, Angaben zur Datei (Original, Fassungen, Prüfsumme, hochgeladen von), Hinweise zu Zuschnitt und Auflösung.
- **Bildnachweis und „Nutzbar bis“:** Nach dem Datum zeigt kein Bildschirm das Medium mehr; 14 Tage vorher und bei länger laufenden Kampagnen gibt es einen Hinweis.
- **Original herunterladen und Datei ersetzen:** Ersetzen behält das Medium mit allen Verwendungen und rechnet neu um.

### Geändert

- Ein Medium in einer Kampagne lässt sich nicht mehr löschen.
- Größe des Originals wird beim Umrechnen gespeichert (bei bestehenden Medien erst nach einem neuen Zuschnitt sichtbar).

## [0.84.0] – 2026-12-13

### Neu

- **Image aus der Verwaltung bauen:** Unter Verwaltung › Updates baut „<Version> bauen“ Update-Paket und/oder Installations-Stick für die Version des Servers – ohne eigenen Bau-Rechner. Das Update-Paket steht danach geprüft unter „Versionen“ (noch nicht freigegeben), der Stick 24 Stunden zum Herunterladen (nur mit frischer Anmeldung, protokolliert). Die Seite zeigt Fortschritt und Protokoll. Einrichtung: Bau-Dienst als eigener Container (Profil `bau`, siehe deploy/README.md).

## [0.83.0] – 2026-12-13

### Neu

- **Hinweis zum Neuladen:** Wird eine neue Version eingespielt, zeigen offene Seiten innerhalb einer Minute unten „Eine neue Version ist eingespielt.“ mit „Neu laden“. Es wird nie von selbst neu geladen, damit offene Eingaben nicht verloren gehen; der nächste Klick auf einen Link lädt die Seite ohnehin ganz neu.

### Geändert

- **Display-Rahmen überall, wo ein ganzer Bildschirm zu sehen ist:** Playlist › Prüfen, Zeitreise im Zeitplan, eigene Seiten und Wegweiser bearbeiten, Vorschau der Notfall-Meldung sowie Screenshots in Großansicht und Diagnose (dort mit Statuslicht).

## [0.82.0] – 2026-12-13

### Geändert

- **Rückfragen mit Auswahl aufgeräumt:** Felder stehen über den Knöpfen statt in derselben Zeile, „Abbrechen“ wird nicht mehr gestreckt. Rot ist nur noch der Knopf für Gefährliches (Löschen, Neustart …); Speichern und Freigeben sind blau.
- **Freigabe ändern (Updates):** Unter der Auswahl steht, was passiert; eine Warnung erscheint passend zum gewählten Ring, der Knopf heißt dann „Trotzdem speichern“ bzw. „Trotzdem freigeben“.
- **Großansicht größer:** Titel, Format, Umschalter Vorschau/Screenshot, Vollbild und „Bildschirm öffnen“ stehen in einer Zeile, die Seitenleiste ist schmaler. Die Vorschau bekommt dadurch spürbar mehr Höhe (im Hochformat bei 900 px Fensterhöhe etwa 370 statt 320 px breit), im Querformat die ganze Spalte.
- **Vorlagen:** Die Vorschau steht wie die Bildschirme im Display-Rahmen.

## [0.81.0] – 2026-12-13

### Neu

- **Größte Programme:** In der Diagnose (System) und unter Fernaktionen › Prüfen zeigt „Prozesse anzeigen“, welche Programme Arbeitsspeicher und CPU belegen. Gemessen wird über 2 Sekunden, gleiche Programme sind zusammengefasst (Chromium besteht aus vielen Prozessen).
- **Hohe Last von selbst erfasst:** Liegen Arbeitsspeicher oder CPU 5 Minuten über 90 %, schickt der Player die größten Programme einmal mit (höchstens einmal je Stunde); sie stehen als Ereignis „Hohe Last“ in der Diagnose. Braucht Agent ab 0.81.0.

### Behoben

- Die CPU-Last ist die Last der letzten Minute; die Diagnose nannte sie „Mittel seit der letzten Meldung“.

## [0.80.0] – 2026-12-13

### Geändert

- **Vorschauen im Display-Rahmen:** In der Liste, auf der Wand und in der Großansicht steht jede Vorschau in einem dunklen Rahmen wie ein echtes Display, mit kleinem Statuslicht darunter (grün meldet sich, rot meldet sich nicht; der Zustand steht weiter als Wort daneben). Im Vollbild entfällt der Rahmen.

### Behoben

- **Tooltip „Großansicht“** wurde am rechten Rand der Kachel abgeschnitten; er endet jetzt bündig am Knopf.

## [0.79.0] – 2026-12-13

### Geändert

- **Diagnose aufgeräumt:** Oben „Auf einen Blick“ mit Erreichbarkeit, Anzeige, Inhalten, Netz und Hinweis; jeder Reiter in Abschnitte gegliedert. Speicher und Arbeitsspeicher stehen absolut („18,2 von 29,5 GB belegt (62 %)“), CPU-Last mit Kernen, WLAN-Signal mit „gut/mittel/schwach“, Latenz als Mittel und Höchstwert über 24 Stunden.
- **Verläufe mit Achsen:** Werte und Einheit an der y-Achse, Uhrzeiten bzw. Tage an der x-Achse, Lücken ohne Meldung schraffiert; der Wert unter dem Mauszeiger (oder mit den Pfeiltasten) erscheint mit Uhrzeit. Neu: Verläufe für Arbeitsspeicher und CPU-Last.
- **Fehlende Werte erklärt:** Statt „–“ steht „noch nicht gemeldet“ mit dem Grund, etwa „braucht Agent ab 0.70.0, der Player hat 0.68.2“. Läuft ein Agent, der älter ist als das Image, weist die Diagnose darauf hin.
- **Ereignisse filtern:** Alle, Fehler, Befehle, Verbindung – mit Anzahl; die Art steht als Chip.
- **Fernaktionen:** gruppiert in „Prüfen“ und „Eingreifen“; „Player neu starten“ fragt vorher. Der letzte Selbsttest steht als Liste mit ✓/✗, Befehle, die der Player nicht kennt, als „Nicht unterstützt“ mit der nötigen Agent-Version.

### Neu (Agent)

- Der Agent meldet die Größe des Arbeitsspeichers und die Zahl der CPU-Kerne; die Verläufe speichern Arbeitsspeicher und CPU-Last.

## [0.78.0] – 2026-12-13

### Neu

- **SSO-Gruppen im Verzeichnis suchen:** Unter Verwaltung › SSO-Gruppen sucht die IT Gruppen nach Namen und übernimmt die Kennung mit einem Klick. Die Suche läuft mit den eigenen Rechten der IT-Person, nur nach „Mit dem Verzeichnis verbinden“ und höchstens eine Stunde. Einrichtung: `OIDC_GRUPPENSUCHE` und beim Identity Provider die delegierte Berechtigung `GroupMember.Read.All` mit Admin-Zustimmung (siehe deploy/README.md).

## [0.77.1] – 2026-12-13

### Behoben

- **Player-Image und Installations-Stick ließen sich nicht mehr bauen:** mkosi entfernt in seiner eingebauten Initrd am Ende `dpkg`, mit den aktuellen Debian-13-Paketen brach das ab. Die Initrd entsteht jetzt als eigenes Teil-Image mit demselben Inhalt, `dpkg` bleibt darin. Am laufenden Player ändert sich nichts.

## [0.77.0] – 2026-12-13

### Geändert

- **Vorlagen aufgeräumt:** Die Einstellungen auf „Inhalte › Vorlagen“ und auf der Vorlagen-Folie einer Playlist stehen in klaren Abschnitten. Spielstätten wählst du in einem Dialog mit Suche, nach Haus gruppiert („Haus A, Großer Saal“ gehört zu „Haus A“) und mit Haken für ein ganzes Haus; auf der Seite stehen nur noch die gewählten. Sparten sind Pillen zum An- und Abschalten.

## [0.76.0] – 2026-12-13

### Neu

- **Hinweise vom Personal:** kurze Folien mit Titel, Text, Symbol und „gilt bis“ unter Inhalte › Hinweise. Die Redaktion gibt dafür eine Playlist frei („Für Hinweise freigeben“); neue Hinweise laufen am Ende dieser Playlist zwischen den übrigen Folien und verschwinden nach „gilt bis“ von selbst – auch ohne Netz. Braucht Player 0.76.0.
- **Rolle „Hinweise schreiben“** je Bereich (auch über SSO-Gruppen): nur Hinweise in freigegebenen Playlists, sonst nichts; auf dem Handy bedienbar.
- Neue Funktion „Hinweise“ je Bereich (bei bestehenden Bereichen eingeschaltet).

## [0.75.0] – 2026-12-13

### Neu

- **In anderen Bereich kopieren oder verschieben** (nur IT): auf den Seiten von Medium, Seite, Playlist und Wegweiser. Eine Kopie nimmt mit, was gebraucht wird (Folien, Medien, Seiten, Wegweiser-Aufbau und Zeitpläne). Verschieben geht nur, wenn im alten Bereich nichts mehr darauf verweist – die Karte sagt, was im Weg steht.

## [0.74.1] – 2026-12-13

### Geändert

- Bildschirme: Ein Klick irgendwo auf die Kachel öffnet jetzt den Bildschirm, auch auf das Bild. Die Großansicht öffnet der Knopf ⤢ auf dem Bild.
- Großansicht: Knopf „Bildschirm öffnen“ in der Titelzeile.

## [0.74.0] – 2026-12-12

### Neu

- **Rolle „Wegweiser schalten“** je Bereich: sieht nur die Wegweiser des Bereichs, schaltet Symbole von Hand (für alle oder einen Bildschirm) und pflegt ihre Zeitpläne – kein Anlegen, kein Aufbau, keine Abschaltzeit, keine Zuordnung, kein Löschen. Zuweisbar über Benutzer, Einladung und SSO-Gruppen; mit dieser Rolle allein zeigt das Menü nur „Wegweiser“.

## [0.73.0] – 2026-12-12

### Neu

- **Gruppen sind nur noch Ort und Zeitplan:** Die Liste zeigt je Gruppe eine Karte mit dem, was jetzt läuft, und der Abschaltzeit; jede Gruppe hat eine eigene Seite mit heutigem Zeitplan, Bildschirmen, Abschaltzeit und dem, was zusätzlich wirkt (Ausnahmen, Kampagnen, Mitnutzung). Gruppen lassen sich umbenennen und beschreiben.
- **Spielstätten an der Folie:** „Produktion im Fokus“, „Produktionen im Fokus (automatisch)“ und „Monatsspielplan“ wählen ihre Spielstätten (Auswahl und Monat auch Sparten); keine gewählt = alle. Neben jeder Spielstätte stehen ihre Termine.
- **Spielstätten beim Einschalten:** Der Eintrag „Bei Vorstellung“ und „Bei Vorstellungen an“ (Abschaltzeit der Gruppe und eigene Zeit eines Wegweisers) nennen ihre Spielstätten – mindestens eine.
- **Terminarten ausblenden:** Unter Verwaltung › Datenquelle lassen sich Terminarten (z. B. geschlossene Veranstaltungen) ausblenden; sie erscheinen dann nirgends.

### Geändert

- Die Anzeigegruppen der Spielplan-API steuern nichts mehr; die Häkchen „Termine aus dem Spielplan“ bei den Gruppen entfallen. Beim Update werden die bisherigen Spielstätten übernommen; Spielplan-Folien zeigen „Bitte prüfen“, bis sie gespeichert werden.
- „Gruppe anlegen“ ist ein Knopf über der Liste; nach dem Anlegen öffnet sich die Seite der Gruppe. Löschen geht auf der Seite der Gruppe (nur ohne Bildschirme).
- Player ab 0.73.0 filtern Folien und Vorstellungen selbst nach Spielstätte; ältere zeigen die Folien ohne Filter.

### Behoben

- Wer direkt nach dem Speichern auf derselben Seite weiter änderte, wurde beim Verlassen nicht mehr gefragt.

## [0.72.1] – 2026-12-12

### Behoben

- Zeitpläne: Zeitskala und Balken fehlten nach hartem Neuladen (Strg+F5); ebenso die Messwert-Balken der Flotte.
- Optionsfelder und Häkchen sprangen nach dem Speichern auf den alten Stand zurück, z. B. bei der Abschaltzeit eines Wegweisers.

## [0.72.0] – 2026-12-12

### Neu

- `/metrics` liefert die Diagnose **je Bildschirm** (Kürzel, Name, Gruppe) für Alarme im Monitoring, z. B. Zabbix; Anleitung in `deploy/README.md`.

### Behoben

- `/metrics` zeigte bei „Bildschirme online/offline“ immer 0.

## [0.71.0] – 2026-12-12

### Neu

- **Diagnose Netz:** Paketverlust, Verbindungsabbrüche in 24 Stunden, Namensauflösung (DNS) und WLAN-Kanal.
- **Diagnose Inhalte:** letzter Abgleich, was noch zu laden ist, verworfene Dateien mit falscher Prüfsumme und seit wann ein neuer Stand wartet.
- **Diagnose Hardware:** Drosselung durch Hitze, Zustand und Verschleiß der SSD, Lese-/Schreib- und Dateisystemfehler, Schreibschutz des Systems.
- Die Flotte weist auf Probleme in diesen Bereichen hin (Agent 0.71.0, neues Player-Image mit smartmontools und iw).

## [0.70.0] – 2026-12-12

### Neu

- **Diagnose über 7 Tage:** Verläufe wahlweise 24 Stunden oder 7 Tage, Erreichbarkeit in % mit Streifen und Zeiten mit Ausfall; die Flotte weist unter 95 % in 7 Tagen darauf hin.
- **Wiedergabe-Gesundheit** (Agent 0.70.0): letzter Folienwechsel, Bildprüfung alle 10 Minuten (schwarz, hängt), Neustarts der Oberfläche, Skriptfehler und verworfene Video-Bilder; Störungen erscheinen als Hinweis und Ereignis.
- Neustartgründe „nach Update“ und „durch den Watchdog“.

## [0.69.0] – 2026-12-12

### Neu

- **Diagnose:** Grund des letzten Neustarts (durch die IT, normal, unerwartet, erster Start) – auch als Ereignis –, Uhr-Abweichung, Bildschirm-Signal (HDMI) mit Modell und Auflösung, Arbeitsspeicher.
- **Selbsttest** als Fernaktion: prüft DNS, Uhr, Speicher, Bildschirm-Signal, Zertifikat und Inhalte und meldet eine Zeile mit ✓ und ✗.
- Flotte warnt bei einer Uhr-Abweichung über 30 s und ohne Bildschirm-Signal (Agent 0.69.0).

## [0.68.0] – 2026-12-12

### Geändert

- **Bildschirme für die Redaktion:** Kacheln je Gruppe mit Bild, was läuft und was danach kommt, Status in Alltagssprache; bei einer Lücke direkt „Eintrag hinzufügen“. Technische Werte und die Seitenleiste entfallen.
- **Flotte für die IT:** „Braucht Aufmerksamkeit“ zuerst, Filter (Offline, Mit Hinweisen, Update bereit, Standort), Messwerte als Balken, Sammelaktion über Haken in der Tabelle.

### Neu

- Player melden RAM- und CPU-Last sowie freien Speicher in GB (Agent 0.68.0).

## [0.67.0] – 2026-12-12

### Geändert

- **Pfad statt Zurück-Links:** Unterseiten zeigen über dem Titel, wo sie liegen (z. B. „Inhalte › Playlists › Foyer › Prüfen“), jeder Schritt ist ein Link; auf dem Handy nur der Schritt darüber.
- Verweise auf andere Seiten sind Knöpfe in der Titelzeile („Bildschirm öffnen“, „Diagnose öffnen“, „Großansicht öffnen“) statt Links im Untertitel.

## [0.66.1] – 2026-12-12

### Behoben

- Breite Logos ließen im Kopf von „Produktion im Fokus“ und „Monatsspielplan“ einen leeren Streifen; die Höhe folgt jetzt dem Bild, ohne Kopfwörter darf das Logo breiter sein.
- Die Punkte von Ä, Ö und Ü über der ersten Titelzeile wurden in „Produktion im Fokus“ abgeschnitten.

## [0.66.0] – 2026-12-12

### Neu

- **Übersicht: Lücken heute.** Neue Kennzahl mit der Zahl der Gruppen, die heute noch eine Lücke im Zeitplan haben, und einem Link zur nächsten („Foyer: ab 14:00“).

## [0.65.0] – 2026-12-12

### Neu

- **Ansicht als …:** Die IT sieht die App nur lesend so, wie ein Konto oder eine Rolle sie sieht – mit denselben Bereichen, Seiten und Berechnungen. Start unter Verwaltung › Ansicht als … oder auf der Seite eines Kontos; ein Balken oben zeigt die Ansicht und beendet sie. Endet nach 30 Minuten, steht im Protokoll.

## [0.64.0] – 2026-12-12

### Neu

- **Zeitplan-Einträge bearbeiten:** Art, Playlist, Tage und Zeiten lassen sich ändern, mit denselben Prüfungen wie beim Anlegen.
- **Vorschau in der Woche:** Beim Hinzufügen und Bearbeiten zeigt die Woche gestrichelt, was der Eintrag tatsächlich bewirkt.
- **Zeitpläne als Tagesübersicht:** eine Zeitleiste über alle Gruppen mit „jetzt“-Linie, was läuft und was danach kommt; Heute, Morgen oder ein Datum.

### Geändert

- Gruppenseite neu: Woche als Hauptfläche, daneben Einträge und Abschaltzeit; Prüfung nur bei Hinweisen; Zeitreise per Knopf; die aufklappbaren „Ebenen“ je Tag entfallen.
- Ausnahmen haben eine eigene Seite (Zeitpläne › Ausnahmen).
- „Im Zeitplan zuweisen“ führt zur Auswahl der Gruppe und dann direkt zu „Eintrag hinzufügen“.

### Behoben

- Nach dem Speichern eines Formulars konnte man die nächste Seite bis zu 10 Sekunden lang ohne Rückfrage verlassen.

## [0.63.0] – 2026-12-12

### Geändert

- **Icons auf Knöpfen und im Menü:** Jeder Knopf und Menüpunkt zeigt ein Icon und ein Wort, einheitlich in der ganzen Verwaltung.
- Wiederkehrende Zeilen-Aktionen in Tabellen (Entfernen, Löschen, Nach oben/unten, Widerrufen) sind reine Icons mit Tooltip bei Maus und Fokus; Esc blendet den Tooltip aus.
- Kopfleiste: unter 1.360 px entfallen Markenname und Kontoname, unter 1.100 px stehen die Hauptbereiche im Menü.

## [0.62.0] – 2026-12-12

### Hinzugefügt

- **Übersicht:** „Braucht Aufmerksamkeit“ nennt der IT Bereiche ohne SSO-Gruppe – für sie kann sich sonst niemand anmelden.

## [0.61.0] – 2026-12-12

### Hinzugefügt

- **Verwaltung › Bereiche:** Bereiche selbst anlegen, umbenennen, archivieren und (unbenutzt) löschen.
- **Funktionen je Bereich:** Seiten, Wegweiser, Kampagnen und die Spielplan-Vorlagen lassen sich je Bereich ein- und ausschalten. Abgeschaltetes verschwindet aus Menüs und läuft nicht mehr, bleibt aber gespeichert.
- **Mitnutzung:** Andere Bereiche können auf einem Bildschirm in einem Zeitfenster eine eigene Playlist mitlaufen lassen (jede 2., 3. oder 5. Folie). Der Bildschirm behält seinen Bereich mit Rechten, Abschaltzeit und Notfall.
- Die Playlist zeigt, auf welchen Bildschirmen anderer Bereiche sie mitläuft.

### Geändert

- Kampagnen gibt es in jedem Bereich mit der Funktion „Kampagnen“ (bisher fest im Bereich „Öffentlich“).

## [0.60.0] – 2026-12-12

### Geändert

- **Wegweiser schalten kompakter und ruhiger:** je Symbol ein Kippschalter mit Piktogramm statt drei Knöpfen und farbiger Marke; „Zeitplan folgen“ und „Wie alle“ nur, wo nötig; Vorschau rechts daneben.

## [0.59.0] – 2026-12-12

### Geändert

- **Logo größer** im Kopf von „Produktion im Fokus“ und „Monatsspielplan“ (100 statt 68 px).
- **Logo ohne Rand:** Beim Hochladen werden transparente Ränder abgeschnitten, damit das Logo seine Höhe ausfüllt. Ein vorhandenes Logo wird einmal neu umgerechnet.

## [0.58.0] – 2026-12-12

### Hinzugefügt

- **Abschaltzeit am Wegweiser:** wie die Gruppe, eine eigene Zeit oder keine (immer an) – für alle Bildschirme des Wegweisers.

### Geändert

- **Wegweiser wie die Schilder im Haus:** Kopfzeile mit Logo, je Ebene ein Kasten mit „L“ und „R“, Titel deutsch und englisch in einer Zeile, Symbole als Linien-Piktogramme.
- **Abschaltzeit der Gruppe:** „Keine Abschaltzeit (immer an)“ ist jetzt eine eigene Auswahl statt zweier leerer Felder.

## [0.57.0] – 2026-12-12

### Hinzugefügt

- **Wegweiser** unter Inhalte: Ebenen mit Symbolen (Garderobe, Gastronomie, Bar, Information, WC, Aufzug) links, in der Mitte und rechts, auf ausgewählten Bildschirmen dauerhaft statt der Playlists. Notfall und Abschaltzeit gelten weiter.
- **Symbole schalten:** an oder aus sofort (bis du zurückschaltest), nach Zeitplan (feste Zeiten oder um Vorstellungen herum) und für einzelne Bildschirme abweichend – mit „Angleichen“. Ein abgeschaltetes Symbol erscheint blass und durchgestrichen.
- Schaltseite mit Live-Vorschau und „jetzt an/aus“ je Symbol.
- Auf der Seite eines Bildschirms wählt die Verwaltung unter **„Anzeige“** die Zeitpläne der Gruppe oder einen Wegweiser.
- Flotte und Großansicht zeigen, wenn ein Bildschirm den Wegweiser zeigt.

## [0.56.0] – 2026-12-12

### Hinzugefügt

- **Vollbild** in der Großansicht eines Bildschirms (Esc beendet).
- **Ganze Zeile klickbar** in allen Listen mit Detailseite; in der Bildschirme-Liste öffnet die Zeile die Seitenleiste mit Vorschau.
- **Schutz vor dem Verlassen:** Ungespeicherte Änderungen und laufende Uploads fragen, bevor du die Seite verlässt.
- **Fehler als Toast:** Klappt das Speichern nicht, sagt ein Toast das, und der Cursor springt ins erste markierte Feld.
- **Fokus-Folien ohne Termine** werden nach 14 Tagen automatisch entfernt; die Playlist kündigt das mit Datum an.
- Bildschirme-Liste mit Filter nach Status.

### Geändert

- **Verwaltung** mit Seitenleiste in Gruppen (Zugang, Haus, Technik) statt Reitern in zwei Zeilen; mehr Breite für den Inhalt.
- **Updates** neu aufgebaut: „Paket hochladen“ als Knopf, Karte „Im Rollout“ mit dem Stand je Ring live (mit Prozent beim Laden), Versionen kompakt mit gekürzter Prüfsumme und „Kopieren“, Stand je Bildschirm mit Filtern und „Ring ändern“ für mehrere Bildschirme auf einmal.
- Bildschirme-Liste mit 5 statt 7 Spalten; Temperatur nur noch, wenn auffällig.
- **„Player koppeln“** steht jetzt in der Flotte; der Reiter „Koppeln“ entfällt.

### Entfernt

- Hinweis **„Neu in der API“** auf der Übersicht – neue Produktionen nimmt die „Automatische Auswahl“ auf.

## [0.55.0] – 2026-12-12

### Geändert

- **Seiten-Editor in einem Schritt:** „Seite anlegen“ öffnet gleich den Editor mit Name, Raster und Zonen – das Raster wählst du nur noch einmal. Gespeichert wird erst mit „Seite anlegen“.
- **Live-Vorschau groß und sofort:** Die Vorschau steht groß neben dem Formular, bleibt beim Scrollen sichtbar und zeigt deinen Entwurf schon vor dem Speichern. Umschalten zwischen Quer und Hochkant. Noch nicht gefüllte Zonen erscheinen als „noch leer“; ein Klick auf eine Zone in der Vorschau öffnet ihre Felder.
- Zonen lassen sich auf- und zuklappen und zeigen zugeklappt eine Kurzfassung; oben steht, ob es ungespeicherte Änderungen gibt.

## [0.54.0] – 2026-12-11

### Hinzugefügt

- **Seiten** (Inhalte › Seiten): eigene Folien mit Zonen. Wähle ein Raster (Vollbild, Haupt + Fuß, Haupt + Seite, Halb / halb, Haupt + Seite + Fuß) und fülle jede Zone mit einem Bild oder Video, mit Text oder mit einem Baustein aus dem Spielplan: Produktion, Termine, Nächste Premiere (mit Tagen bis dahin), Heute, Woche. Die Fußleiste zeigt nächste Vorstellung, Uhr, Web-Adresse oder Logo. Hochkant stehen die Zonen untereinander. Vorschau quer und hochkant mit der echten Player-Oberfläche.
- **Seite hinzufügen** auf der Seite einer Playlist: eine Seite läuft in beliebig vielen Playlists, Änderungen wirken überall.

### Geändert

- **„Heute im Spielplan“ ist jetzt ein Baustein** einer Seite statt einer Vorlage. Bestehende Folien werden automatisch zu Seiten mit gleicher Einstellung an derselben Stelle. Player vor 0.54.0 zeigen sie weiter wie bisher; andere Seiten erst nach dem Update.

## [0.53.0] – 2026-12-11

### Entfernt

- **Layouts und Zonen je Gruppe** (Bildschirme › Layouts): Alle Gruppen spielen im Vollbild. Zonen kommen als eigene Folienart „Seite“ zurück, die du wie ein Bild oder Video in Playlists einfügst.

## [0.52.0] – 2026-12-11

### Hinzugefügt

- **Übersicht** als Startseite mit Inhalt: Kennzahlen, „Braucht Aufmerksamkeit“ mit Knöpfen zum Handeln (auch neue Produktionen aus der API und Warnungen des Zeitplans für heute), „Heute je Gruppe“ als Zeitleiste von 6 bis 24 Uhr, laufende und geplante Kampagnen. Die IT sieht zusätzlich je Player ein Kästchen mit Status und den Block „System“. Die Redaktion sieht nur ihren Bereich.
- **Fokus-Folie aus der Übersicht anlegen:** Playlist wählen, die Produktion ist vorgewählt.

## [0.51.0] – 2026-12-11

### Hinzugefügt

- **Logo in der Verwaltung:** Unter Verwaltung › Darstellung lädt die IT das Logo hoch (SVG, PNG oder WebP bis 900 KB). Es wird für die Bildschirme umgerechnet und erscheint im Kopf von „Produktion im Fokus“ und „Monatsspielplan“, in der Fußleiste der Layouts und auf der Rückfall-Anzeige – ohne neues Image. Ohne Logo dort gilt weiter das Logo des Geräts. Nur Player ab 0.51.0.

## [0.50.0] – 2026-12-11

### Geändert

- **Besetzung auf Fokus-Folien** nutzt im Querformat den ganzen freien Platz statt höchstens 4 Zeilen. Passt sie nicht ganz, endet sie nach dem letzten ganzen Namen mit „u. a.“ – nie mitten im Namen. Im Hochformat bleibt es bei 2 Zeilen. Der Hinweis auf der Seite Vorlagen nennt die Zahl der fehlenden Namen.

## [0.49.0] – 2026-12-11

### Geändert

- **Monatsspielplan ruhiger** (nach dem Mockup): im Hochformat eine Spalte mit festen Zeilen – Tag, Uhrzeit, Titel mit Untertitel und Spielstätte, rechts Sparte und Preis ohne Umbruch; Untertitel und Spielstätte klein in normaler Schreibweise, Hinweise klein in der Akzentfarbe, Linie nur zwischen Tagen. Fuß in einer Linie mit „4 / 7“, kleiner grauer Adresse und kleinem QR-Code.
- **Web-Adresse** auf Fokus-Folien und in der Fußleiste der Layouts genauso klein und ruhig, ohne „https://“ und „www.“.

## [0.48.0] – 2026-12-11

### Hinzugefügt

- **Live-Vorschau** in der Seitenleiste der Bildschirm-Liste und in jeder Kachel der Wand: die echte Player-Oberfläche mit dem Manifest des Bildschirms, solange er meldet. Auf der Wand stehen Videos still (erstes Bild), und nur sichtbare Kacheln laufen.

## [0.47.0] – 2026-12-11

### Hinzugefügt

- **Layouts und Zonen** (Abschluss von Etappe 2): unter Bildschirme › Layouts je Gruppe *Vollbild*, *Vollbild + Fußleiste*, *Haupt + Seitenleiste* oder *Medien + Infos*. Die Seitenleiste zeigt *Heute im Spielplan*, *Uhr und Datum* oder *die nächsten Tage*, die Fußleiste nach Wahl Uhr und Datum, die nächste Vorstellung heute, die Web-Adresse mit QR-Code und das Logo. Vorschau quer und hoch mit der echten Player-Oberfläche. Vorlagen und Medien passen sich der Hauptzone an. Braucht Player ab 0.47.0; ältere spielen weiter Vollbild und erscheinen mit Hinweis in der Flotte.

## [0.46.0] – 2026-12-11

### Geändert

- **Bildschirme › Liste** nach dem Entwurf: Spalten Gruppe, Format, Status, Läuft gerade, Temperatur und Verbindung; ein Klick auf einen Bildschirm zeigt rechts eine Seitenleiste mit dem Inhalt im Format, den wichtigsten Werten und den Knöpfen Großansicht, Seite neu laden, Player neu starten, Display aus/an und Diagnose. Alles Weitere unter „Alle Einstellungen ›“.
- **Bildschirme › Wand** nach dem Entwurf: dunkle Fläche im Format mit „Jetzt“, „Letzter Stand“ oder „Notfall“ und dem Inhalt; ein Klick auf die Kachel öffnet die Großansicht.

## [0.45.0] – 2026-12-11

### Hinzugefügt

- **QR-Code zur Web-Adresse** auf „Produktion im Fokus“ und „Monatsspielplan“, einschaltbar unter Verwaltung › Darstellung (braucht eine Web-Adresse). Der Player erzeugt ihn selbst, auch ohne Netz. Braucht Player ab 0.45.0.
- **Monatsspielplan:** Ein kleiner Kreis neben „Seite 1 von 3“ füllt sich, bis die Seite wechselt.

### Geändert

- **Monatsspielplan füllt auf:** Ist die (letzte) Seite weniger als zu zwei Dritteln gefüllt, kommen ganze Tage des Folgemonats dazu, bis sie voll ist – statt der festen Regel „in der letzten Woche bis Ende des nächsten Monats“.

### Behoben

- **Fokus-Titel:** Eine Zahl am Anfang steht nicht mehr allein in der ersten Zeile („6. Sinfoniekonzert …“). Ein sehr langes Wort wird kleiner gesetzt statt mitten im Wort umbrochen; gemessen wird erst mit den eigenen Schriften.

## [0.44.0] – 2026-12-11

### Geändert

- **„Jetzt einspielen“ unter Verwaltung › Updates:** Der Knopf steht jetzt direkt beim Bildschirm in „Stand je Bildschirm“, sobald dort ein freigegebenes Update auf das Nacht-Fenster wartet (mit Bestätigung). Die Diagnose zeigt nur noch einen Hinweis mit Link dorthin; für mehrere Player bleibt die Sammelaktion in der Flotte.

## [0.43.0] – 2026-12-11

### Geändert

- **Kein Sprung nach oben:** Filtern, Blättern, Reiter und Bestätigungen bleiben an der Stelle der Seite, der Fokus bleibt am Knopf oder Link. Bestätigungen und weitere Formulare (Notfall, Sammelaktion der Flotte, Koppeln) laden die Seite nicht mehr neu. Filter legen keinen eigenen Eintrag im Browserverlauf an.

## [0.42.0] – 2026-12-11

### Hinzugefügt

- **Hinweis für ältere Player:** Bekommt ein Bildschirm Folien oder Zeitplan-Einträge nicht, weil sein Player zu alt ist, steht das in Flotte und Diagnose unter „Hinweise“ – mit der nötigen Version, z. B. „1 Folie nicht gezeigt: braucht Player ab 0.40.0“ oder „Zeigt nur den Rückfall“. Die Playlist-Seite nennt die betroffenen Bildschirme.

## [0.41.1] – 2026-12-11

### Behoben

- **Diagnose:** Die Seite brach mit „Etwas ist schiefgegangen“ ab, sobald ein Player in derselben Uhrzeit gestern und heute Messwerte gemeldet hatte. Die Stundentabelle unter den Kurven zeigt frühere Stunden jetzt mit Datum („10.12. 11:00“).

## [0.41.0] – 2026-12-11

### Hinzugefügt

- **Updates live:** Die Seite Verwaltung › Updates aktualisiert sich von selbst, sobald sich etwas ändert. Je Bildschirm siehst du den Weg des Updates (Wartet → Lädt → Bereit → Spielt ein → Aktuell) und beim Laden einen Balken mit Prozent, Geschwindigkeit und Restzeit. Den Fortschritt melden Player ab 0.41.0.

### Geändert

- **Hochladen eines Update-Pakets** im neuen Design: Ablagefläche zum Hineinziehen, Version aus dem Dateinamen, Hinweis bei schon vorhandener oder älterer Version, Fortschritt mit MB, Geschwindigkeit und Restzeit, danach die Prüfung als Schritte.

## [0.40.0] – 2026-12-11

### Hinzugefügt

- **Vorlage „Monatsspielplan“:** alle Vorstellungen von heute bis zum Monatsende (in der letzten Woche bis Ende des nächsten Monats), quer in drei, hoch in zwei Spalten – mit Tag, Uhrzeit, Sparte, Preis („€ 7 – 122“), Reihe oder Hinweis, Titel, Untertitel, Spielstätte und Einführung. Passt nicht alles, blättert die Folie seitenweise; die Dauer gilt je Seite. Auch unter „Inhalte › Vorlagen“ zum Durchspielen. Braucht Player ab 0.40.0.
- **Spielplan-API:** Preise und Einführungen je Termin werden übernommen; die Datenquelle zeigt ihre Abdeckung.

## [0.39.0] – 2026-12-11

### Hinzugefügt

- **Vorlagen durchspielen:** neuer Menüpunkt „Inhalte › Vorlagen“. Jede Vorlage läuft mit der echten Player-Oberfläche, in der Ansicht einer Gruppe oder eines ganzen Bereichs, quer oder hoch. Bei „Produktion im Fokus“ und „automatisch“ lässt sich durch alle Produktionen blättern – von Hand oder automatisch alle 8 Sekunden. Je Produktion stehen Hinweise darunter (kein Bild, kein Nachweis, keine Termine, kleinste Titelstufe, Besetzung gekürzt, nicht alle Termine passen). „In Playlist übernehmen“ legt die Folie mit genau diesen Einstellungen an.

### Behoben

- **Menü auf schmalen Bildschirmen** schließt sich, sobald eine Seite gewählt ist (es lag vorher über der neuen Seite).

## [0.38.0] – 2026-12-11

### Hinzugefügt

- **Kampagnen auf den Bildschirmen:** Veröffentlichte Kampagnen laufen in den Playlists der Standard-Einträge ihrer Gruppen als jede 2., 3. oder 5. Folie – nur in ihrem Zeitraum und zu ihrer Tageszeit (ganztags, ab 16 Uhr, 2 Stunden vor einer Vorstellung), auch ohne Netz. Unter dem Bild steht die Leiste mit eigenem Text oder der nächsten Vorstellung („Heute · 19:30 · Restkarten“). Hochformat-Bildschirme zeigen die eigene Datei, den Ausschnitt, die Fokus-Tafel der Produktion oder nichts.
- **Kampagnen-Liste:** zeigt, auf wie vielen Bildschirmen eine Kampagne bereit ist („bereit auf 3 von 4 Bildschirmen“).

### Geändert

- **Produktionen im Fokus (automatisch)** lässt Produktionen aus, für die in der Gruppe eine Kampagne läuft.
- Kampagnen erscheinen nur auf Playern ab 0.38.0 (Update nötig).

## [0.37.0] – 2026-12-11

### Hinzugefügt

- **Kampagnen (Verwaltung):** neuer Menüpunkt „Inhalte › Kampagnen“ im Bereich Öffentlich. Ein Assistent führt in fünf Schritten durch Produktion und Zeitraum, Material (Video oder Bild im Querformat, Hochformat als eigene Datei, Ausschnitt, Fokus-Vorlage oder gar nicht, „Rechte bis“), Einblendung (Leiste unter dem Bild aus den Terminen oder eigener Text), Gruppen mit Häufigkeit und Tageszeit sowie Prüfen mit Hinweisen. Veröffentlichen sofort oder ab der nächsten Nacht, Beenden von Hand; Kampagnen enden automatisch nach der letzten Vorstellung oder am Rechte-Ende. Auf den Bildschirmen erscheinen Kampagnen mit dem nächsten Update (0.38.0).

### Behoben

- **Hochformat-Ausschnitt aus Videos** liegt auch nach dem Abrunden auf gerade Größen ganz im Bild.

## [0.36.1] – 2026-12-11

### Behoben

- **Fokus-Tafel:** Titel werden nicht mehr mit Bindestrich getrennt („NUSSKNA-CKER“). Passt ein Wort nicht in die Breite, wird der Titel eine Stufe kleiner (112 → 92 → 72 px); erst wenn es auch in der kleinsten Stufe nicht passt, bricht es ohne Bindestrich um.
- **Fokus-Tafel:** Die Besetzung zeigt immer ganze Zeilen – so viele, wie unter Titel und Team noch Platz haben (höchstens 4, hochkant 2). Vorher konnte sie bei knappem Platz angeschnitten werden oder ganz verschwinden.

## [0.36.0] – 2026-12-11

### Hinzugefügt

- **Produktionen im Fokus (automatisch):** neue Vorlage für Playlists. Sie zeigt je Bildschirm die nächsten Produktionen als eigene Fokus-Folien – wählbar nach Spielstätten, Sparten, Zeitraum (7, 14 oder 30 Tage) und Höchstzahl, mit Ausschlüssen. Die Auswahl erneuert sich mit dem Spielplan; Playlist und Prüfung warnen, wenn sie in einer Gruppe nichts findet. Funktioniert auch auf Playern ohne Update.

## [0.35.1] – 2026-12-11

### Geändert

- **Hochladen** aufgeräumt: große Ablagefläche mit Knopf „Dateien auswählen“, Dateien als kompakte Zeilen mit Vorschaubild und Format (quer/hoch), Hinweise als kurze Marken (voller Text beim Darauffahren), Entfernen als Symbolknopf, unten eine Zusammenfassung („2 bereit · 1 schon vorhanden“) und „N Dateien hochladen“.

## [0.35.0] – 2026-12-11

### Hinzugefügt

- **Hochladen:** Vorschaubild je Datei (bei Videos das erste Bild) und ein Hinweis, in welchem Format ein Video läuft.
- **Dubletten:** Gibt es eine Datei im gewählten Bereich schon, zeigt der Dialog „Schon vorhanden als …“ mit Link und lädt sie nicht noch einmal hoch. Der Browser prüft Dateien bis 100 MB vorab, der Server immer.

### Behoben

- Doku: Zwei Versionsangaben in den Anleitungen waren beim Hochzählen der Version mitgeändert worden („Datensicherung ab 0.30.0“, „Update jetzt ab Agent 0.26.0“).

## [0.34.0] – 2026-12-10

### Geändert

- **Medien hochladen:** mehrere Dateien auf einmal, auch per Hineinziehen. Je Datei ein eigener Name, Fortschritt und Meldungen; schon vor dem Hochladen Hinweise, wenn ein Bild für ein Format zu klein ist oder dort nur ein schmaler Ausschnitt bleibt. Eine fehlerhafte Datei hält die anderen nicht auf. Während des Hochladens fragt der Browser, bevor du die Seite verlässt.

## [0.33.1] – 2026-12-10

### Hinzugefügt

- **Favicon** für die Verwaltung: Bildschirm-Symbol auf der Akzentfarbe (SVG, dazu PNG für ältere Browser und Apple-Geräte).

## [0.33.0] – 2026-12-10

### Hinzugefügt

- **Reihe und Störer auf der Fokus-Tafel:** Die Reihe steht über dem Titel, der Störer als farbiges Feld über den Terminen. Beides kommt aus dem Spielplan (vom nächsten Termin mit Angabe); ist der Störer ein Hinweis, steht er am Termin nicht noch einmal. Die Seite Datenquelle zeigt, wie oft die Felder gefüllt sind.

### Geändert

- Hochformat: Die Besetzung auf der Fokus-Tafel hat höchstens 2 Zeilen, damit sie nicht abgeschnitten wird und Platz für Termine bleibt.

## [0.32.0] – 2026-12-10

### Hinzugefügt

- **Großansicht** eines Bildschirms: Vorschau mit dem aktuellen Manifest (wechselt von selbst) und für die IT der letzte Screenshot mit „Neuen Screenshot anfordern“. Daneben, was gerade läuft, was als Nächstes kommt, und Hinweise; Blättern zum vorigen und nächsten Bildschirm.
- **Wand:** Die Seite Bildschirme zeigt die Bildschirme wahlweise als Kacheln im richtigen Format mit Status und gemeldetem Inhalt.
- Die Grenze für Code-Eingaben beim Koppeln und Gerätetausch lässt sich mit `RATE_LIMIT_KOPPLUNGSCODE` einstellen (Vorgabe weiter 20 je Person und 15 Minuten).

## [0.31.0] – 2026-12-10

### Hinzugefügt

- **Verwaltung › Protokoll:** Einträge nach Zeitraum, Bereich, Art, Ergebnis und Suchbegriff filtern, Details aufklappen, als Excel exportieren (der Export steht selbst im Protokoll). Die Aufbewahrung (30 bis 3650 Tage) lässt sich dort einstellen.

## [0.30.0] – 2026-12-10

### Hinzugefügt

- **Datensicherung:** Der Worker sichert täglich (Vorgabe 03:15) Datenbank und neue Dateien, verschlüsselt, mit Prüfsummen; regelmäßig eine Vollsicherung. Optional Kopie außer Haus in einen S3-kompatiblen Object Storage, sonst rote Warnung. Aufbewahrung als Anzahl Läufe (Vorgabe 14).
- **Verwaltung › Datensicherung:** Läufe, „Jetzt sichern“, Uhrzeit und Aufbewahrung, Restore-Test und Prüfung der CA-Ablage mit Datum, Anleitung zum Zurückspielen.
- **Zurückspielen per Kommando** (`sicherung-cli`) bei angehaltener App.
- **Messwerte für das Monitoring** unter `/metrics` (mit Token): Bildschirme, Geräte mit Handlungsbedarf, Spielplan-Abruf, Sicherung.

## [0.29.0] – 2026-12-10

### Hinzugefügt

- **Gerätezertifikate erneuern sich selbst:** Ab 30 Tagen vor Ablauf holt der Player ein neues Zertifikat mit neuem Schlüssel und schaltet um, sobald es funktioniert. Wird ein Zertifikat 14 Tage vor Ablauf nicht erneuert, zeigt die Übersicht den Bildschirm unter „Braucht Aufmerksamkeit“.
- **Neu koppeln:** Lehnt das Gateway ein Zertifikat ab (abgelaufen, nach CA-Wechsel), spielt der Player weiter, fragt neu an und zeigt den Code klein. Am Bildschirm erscheint „Kopplung nötig“ mit „Neu koppeln“.
- **Gerät tauschen:** Am Bildschirm den Code vom neuen Gerät eingeben; das bisherige Gerät wird gesperrt, das neue übernimmt alle Einstellungen.
- Für Neu koppeln und Gerät tauschen ist eine frische Anmeldung nötig (höchstens 15 Minuten alt).

### Geändert

- Ein gesperrtes Gerät bekommt beim Koppeln keinen Code mehr.

## [0.28.0] – 2026-12-10

### Hinzugefügt

- **Neue Vorlage „Produktion im Fokus“** nach dem Vorbild der gedruckten Tafeln: Bild links über die volle Höhe, Kopf mit Logo zwischen zwei Wörtern je Sparte, Titel, Untertitel, Leitungsteam als Blöcke, Besetzung (höchstens 4 Zeilen, je Folie abschaltbar), rechts Spielstätte und Termine mit „Premiere“ usw. über dem Termin, unten die Web-Adresse. Im Hochformat Bild oben und Termine zweispaltig.
- **Alle kommenden Termine:** Neue Fokus-Folien zeigen alle kommenden Termine – so viele passen, dann „+ N“; auch Termine nach den nächsten 30 Tagen.
- **Verwaltung › Darstellung** (IT): Farben (jede Produktion bekommt zufällig, aber fest eine davon), Wörter im Kopf je Sparte, Web-Adresse und eigene Schriften (WOFF2).

### Geändert

- Ältere Player (vor 0.28.0) zeigen weiter die bisherige Fokus-Vorlage mit höchstens 5 Terminen.

## [0.27.0] – 2026-12-10

### Hinzugefügt

- **Warnung bei übersprungenen Vorlagen-Folien:** Die Prüfung einer Gruppe, der Schritt „Prüfen“ im Playlist-Assistenten und die Seite der Playlist melden, wenn eine Folie „Produktion im Fokus“ in einer Gruppe keine Termine bekommt (keine passende Anzeigegruppe in den nächsten 30 Tagen) und deshalb übersprungen wird – und wenn eine Gruppe mit Vorlagen-Folien gar keine Anzeigegruppe zeigt.

## [0.26.0] – 2026-12-10

### Hinzugefügt

- **Update jetzt einspielen:** In der Diagnose (Reiter Wiedergabe) und als Sammelaktion in der Flotte kann die IT ein freigegebenes Update, das auf das nächtliche Fenster wartet, sofort einspielen lassen – mit Bestätigung. Ringe werden nicht übersprungen, gescheiterte Versionen nicht wiederholt. Braucht Player ab 0.26.0.
- **Update-Pakete löschen:** In Verwaltung › Updates lassen sich Versionen löschen, die nicht freigegeben sind und auf keinem Bildschirm laufen oder geladen werden, und fehlgeschlagene Prüfungen aus der Liste entfernen.

### Geändert

- Bau im Container: Pakete und der Stand von Player und Stick nach der Paketinstallation werden zwischengespeichert (mkosi `Incremental`), weitere Baus gehen schneller. Nach spätestens 7 Tagen oder mit `--frisch` wird neu aufgebaut, damit Pakete und Kernel nicht veralten.

## [0.25.0] – 2026-12-10

### Hinzugefügt

- **Playlist-Assistent** (Spec 7.2): „Playlist anlegen“ führt durch Grunddaten (leer oder Kopie einer Playlist), Folien, Zuweisen und Prüfen.
  - **Zuweisen:** mehrere Gruppen auf einmal, jede Eintragsart, Tage wählbar, oder ohne Zuweisung als Entwurf.
  - **Prüfen:** Zusammenfassung, Hinweise und die echte Player-Oberfläche quer und hoch.
- **Zeitpläne:** Einträge gelten jetzt wahlweise täglich, Mo–Fr, Sa–So oder an einzelnen Tagen.

### Behoben

- Die Seite einer Playlist zeigt Sonder- und Spielplan-Einträge im Zeitplan richtig; vorher brach sie bei diesen Einträgen ab.

## [0.24.1] – 2026-12-10

### Behoben

- **Installations-Stick ohne Kernel-Paket:** Der Fix aus 0.23.1 fehlte im Stick, dort war weiter nur die signierte Variante von systemd-boot ohne UEFI-Stub drin – der Stick 0.23.1 startet deshalb nicht. `systemd-boot-efi` ist jetzt auch im Stick, und die Prüfung auf genau ein Kernel-Paket läuft auch für den Stick.

## [0.24.0] – 2026-12-10

### Hinzugefügt

- **Vorschau in der Zeitreise:** Unter dem Ergebnis läuft die echte Player-Oberfläche mit den Inhalten der Gruppe, ab dem gewählten Zeitpunkt, quer oder hoch.

### Geändert

- Die Player-Oberfläche nutzt relative Pfade, damit sie auch in der Verwaltung läuft. Auf den Playern ändert sich nichts.
- Das Server-Image enthält die gebaute Player-Oberfläche (`PLAYER_WEB_PFAD`).

## [0.23.1] – 2026-12-10

### Behoben

- **Player-Image ohne Kernel-Paket:** Debian 13 kann für `systemd-boot` die signierte Variante installieren, der der UEFI-Stub fehlt. Dann baute mkosi kein Kernel-Paket (UKI), das Update-Paket brach ab („nicht genau ein Kernel-Paket“), und das Image hätte nicht gestartet. `systemd-boot-efi` ist jetzt fest im Image.
- Der Bau prüft jetzt nach **jedem** Bau, dass genau ein Kernel-Paket in der Startpartition liegt, und bricht sonst mit dem Inhalt der Startpartition ab. Beim Bau im Container landet ein fehlerhaftes Image zur Fehlersuche als `…_fehlerhaft.raw` in `os-image/ausgabe/`.

## [0.23.0] – 2026-12-10

### Hinzugefügt

- **Zeitplan einer Gruppe** (Spec 9.1), erreichbar über „Woche, Prüfung und Zeitreise“ auf der Seite Zeitpläne:
  - **Woche:** je Tag eine Leiste mit dem, was läuft; „Ebenen“ zeigt, was Sonder, Ausnahme, Abschaltzeit, Spielplan und feste Einträge sagen. Blättern bis 8 Wochen voraus.
  - **Prüfung:** Lücken mit nur Rückfall, Playlists ohne Folien oder ohne passendes Format, Einträge aus dem Spielplan ohne Vorstellungen, Einträge, die nie greifen.
  - **Zeitreise:** Datum und Uhrzeit wählen – was läuft und welche Ebene entscheidet.

## [0.22.0] – 2026-12-10

### Hinzugefügt

- **Ausnahmen** (Spec 9.1): Schließtage wie Heiligabend, Spielpause oder Betriebsferien, oben auf der Seite Zeitpläne. Du gibst Name, Zeitraum (ganze Tage) und Wirkung an: „Displays aus“, „Nur Rückfall“ oder „Wochenplan gilt“. Eine Ausnahme gilt für alle Gruppen eines Bereichs oder für eine Gruppe; die der Gruppe geht vor. Sonder-Einträge und Notfälle gelten trotzdem.

### Geändert

- Der Worker baut die Manifeste jede Nacht neu, damit Ausnahmen und Vorstellungen rechtzeitig auf die Player kommen.

### Hinweis zum Update

- Erst den Server, dann die Player: Ausnahmen kennen Player ab 0.22.0; ältere spielen an diesen Tagen den normalen Zeitplan.

## [0.21.0] – 2026-12-10

### Hinzugefügt

- **Eintragsarten im Zeitplan** (Spec 9.1): Beim Anlegen wählst du „Feste Uhrzeit“, „Aus dem Spielplan“ oder „Sonder“.
  - **Aus dem Spielplan:** läuft an Tagen mit Vorstellung der Anzeigegruppen der Gruppe ab Einlass bis Vorstellungsende. Ohne Ende in der API gilt eine Vorstellung 3 Stunden.
  - **Sonder:** ein Datum mit Uhrzeit, gilt auch in der Abschaltzeit und vor allen anderen Einträgen.
- **Abschaltzeit „Bei Vorstellungen an“:** Die Bildschirme der Gruppe bleiben ab Einlass bis 30 Minuten nach Vorstellungsende an.
- **Verwaltung › Datenquelle › Einlass:** Minuten vor Beginn je Bereich (Vorgabe 60), nur für die IT, mit Protokoll.

### Hinweis zum Update

- Erst den Server, dann die Player: Die neuen Eintragsarten und die Verlängerung kennen Player ab 0.21.0. Ältere spielen weiter nur die festen Einträge.

## [0.20.0] – 2026-12-10

### Hinzugefügt

- **Notfall** (Spec 10): Knopf „Notfall“ in der Kopfzeile für die IT und die Rolle „Notfall auslösen“. Ziel: ganzer Bereich, Standort oder Gruppe; Text aus den Vorlagen oder frei (höchstens 300 Zeichen). Vor dem Auslösen Vorschau im Bildschirm-Format und Prüfung mit den betroffenen Bildschirmen (nicht verbunden, zu alte Version). Die Player zeigen die Meldung vollflächig in der Notfall-Farbe – über allem, auch in der Abschaltzeit, und schalten das Display ein. Aktive Notfälle stehen als Band auf jeder Seite der Verwaltung; „Notfall beenden“ mit Rückfrage. Auslösen und Beenden mit Text, Ziel, Zahl der Bildschirme und Dauer im Protokoll.
- **Verwaltung › Notfall-Texte:** Vorlagen für die Meldung, gepflegt von der IT.

### Hinweis zum Update

- Erst den Server, dann die Player: Den Notfall zeigen Player ab 0.20.0. Texte und Ablauf vor dem Pilot mit Brandschutz und Sicherheitsbeauftragten abstimmen; die Einblendung ergänzt die Alarmierung und ersetzt sie nie.

## [0.19.3] – 2026-12-10

### Behoben

- **Installations-Stick „Gerät behalten“ fand die neue Datenpartition nicht:** Nach `partx -u` legt der Kernel die Partitionen ohne ihren Namen an, die Suche über `/sys` lief ins Leere. Der Stick liest die Tabelle jetzt vollständig neu ein (`blockdev --rereadpt`, partx nur noch als Rückfall) und sucht die Datenpartition in der gerade geschriebenen Partitionstabelle (`partx -g`), `/sys` nur noch als Rückfall.

## [0.19.2] – 2026-12-10

### Hinzugefügt

- Versionsnummer der App in der Fußzeile der Verwaltung („Infobildschirme 0.19.2“), nur nach der Anmeldung. Sie kommt beim Bau aus `package.json` und steckt nur im Server-Teil, nicht in den öffentlich abrufbaren Skripten.

## [0.19.1] – 2026-12-10

### Behoben

- **Installations-Stick „Gerät behalten“:** Nach dem Schreiben wartet der Stick, bis udev das Gerät der neuen Datenpartition angelegt hat (`udevadm settle`, bis 20 Sekunden), und liest die Partitionstabelle notfalls mit `blockdev --rereadpt` ein. Scheitert die Übernahme, nennt die Meldung jetzt den Schritt und den Grund (z. B. die Fehlermeldung von `mount`) statt nur „ließen sich nicht übernehmen“.

## [0.19.0] – 2026-12-10

### Hinzugefügt

- **Testbild** (60 Sekunden: Farbbalken, Graustufen, Randlinien, Sicherheitsrand, Pixelzahl) – in der Diagnose und am Bildschirm.
- **Display aus/an** in der Diagnose, nur wenn der Player HDMI-CEC hat (meldet er ab 0.19.0). „Aus“ hält bis „Display an“ oder einem Neustart des Agents; die Flotte zeigt es als Hinweis.
- **Sammelaktion** in der Flotte: alle Player, nur mit Hinweisen oder eine Gruppe; Seite neu laden, Identifizieren, Testbild oder Player neu starten – vor dem Senden mit Anzahl und Namen.

### Behoben

- Player-Image: Beim Start meldet sich der Player per HDMI-CEC mit dem Gerät aus `agent.env` am Display an (bisher fest `/dev/cec0`); ohne Eintrag kein Aufruf.

## [0.18.1] – 2026-12-10

### Behoben

- **Installations-Stick „Gerät behalten“ meldete Erfolg, obwohl nichts übernommen war:** Nach dem Kopieren liest der Stick die neue Datenpartition jetzt noch einmal vom Datenträger und prüft Kopplung und alle übernommenen Pfade. Fehlt etwas, sagt er deutlich „Kopplung und VPN wurden NICHT übernommen“ mit dem fehlenden Pfad.
- **Bau mit VPN-Client ohne `BEHALTEN` bricht ab:** Sonst kamen die Daten des VPN-Clients aus dem Bau ins Image, und der Stick übernahm sie nicht (neue, nicht angemeldete Identität). In `os-image/lokal/bau.conf` z. B. `BEHALTEN="lib/<client>"` eintragen.

## [0.18.0] – 2026-12-10

### Hinzugefügt

- **Screenshot** in der Diagnose: „Neuen Screenshot anfordern“ zeigt, was der Bildschirm wirklich anzeigt (aufgenommen mit `grim` auf dem Player, 30 Tage gespeichert).
- **Logs der letzten Stunde** in der Diagnose (Reiter Ereignisse): eigene Dienste, VPN, Netz und Kernel-Warnungen; Filter nach Warnungen und Fehlern, Download als Textdatei (14 Tage gespeichert).
- Player-Image: Dienst `infobildschirme-screenshot.service` (als Kiosk-Benutzer, ohne Netz), polkit-Regel dafür; der Agent liest das Journal (Gruppe `systemd-journal`).

### Geändert

- Agent: Befehle laufen außerhalb der Leseschleife der Verbindung (Hochladen dauert einige Sekunden).
- Screenshot und Logs nur für die IT; die Seite des Bildschirms nimmt nur Steuerbefehle an.

### Hinweis zum Update

- Erst den Server, dann die Player. Screenshots und Logs machen das System mitbestimmungspflichtig (Spec 16): erst nutzen, wenn die Vereinbarung mit dem Betriebsrat steht.

## [0.17.0] – 2026-12-10

### Hinzugefügt

- **Diagnose › Netzwerk:** Verbindung (Kabel mit Geschwindigkeit oder WLAN mit Name), Schnittstelle, IP-Adresse, Router, VPN-Zustand und Latenz zum Gateway mit Verlauf über 24 Stunden. Die Latenz misst das Gateway selbst.
- **Diagnose › Wiedergabe:** was der Bildschirm gerade zeigt (Playlist, Rückfall, Abschaltzeit), Playlist und Folie x von n.
- Flotte: Verbindung und Latenz je Player, auch im Excel-Export; ein nicht verbundenes VPN ist ein Hinweis.

### Hinweis zum Update

- **Erst den Server, dann die Player** auf 0.17.0 bringen: Ein älterer Server weist die neuen Felder im Heartbeat ab. Player vor 0.17.0 laufen mit dem neuen Server weiter, nur ohne Netz und Wiedergabe in der Diagnose.

## [0.16.0] – 2026-12-10

### Hinzugefügt

- **Bildschirme › Flotte** (nur IT): alle Player mit Status und Hinweisen, Version, Ring, Messwerten, Laufzeit und ob die Inhalte aktuell sind; Kennzahlen, Filter „Nur mit Hinweisen“, Export als Excel (steht im Protokoll).
- **Diagnose je Player** mit den Reitern System, Netzwerk, Wiedergabe und Ereignisse: Temperatur-, Speicher- und Signal-Verlauf der letzten 24 Stunden (mit Werten je Stunde als Tabelle), Zertifikat, Manifest auf Server und Player, Update-Stand, Ereignisse aus dem Protokoll und Pausen ohne Meldung; Fernaktionen mit den letzten Befehlen. Erreichbar aus der Flotte und über „Diagnose öffnen“ am Bildschirm.
- Verlauf der Messwerte: eine Stichprobe des Heartbeats alle 5 Minuten (Migration 0015), gelöscht nach 14 Tagen (Auftrag `messwerte.bereinigen`).

## [0.15.3] – 2026-12-10

### Behoben

- **Player-Image: WLAN-Sticks mit MediaTek-Chip und Stromsparen der Intel-Grafik.** Debian 13 hat die Firmware dafür aus `firmware-misc-nonfree` in eigene Pakete verschoben; `firmware-mediatek` (z. B. `mt7610u.bin` für Sticks mit `mt76x0u`) und `firmware-intel-graphics` (DMC der i915-Grafik) sind jetzt im Image. Kommt per A/B-Update, ohne neu zu flashen.

## [0.15.2] – 2026-12-10

### Geändert

- Datenbank: Die nie benutzte Spalte `bildschirme.ring` entfällt (Migration 0014); der Update-Ring steht nur noch in `update_ring`.

## [0.15.1] – 2026-12-10

### Behoben

- **Alle Player aus einem Image hatten dieselbe VPN-Identität:** Das Paket des VPN-Clients legte beim Bau schon seinen Schlüssel an, der ins Image kam; das zuletzt verbundene Gerät warf das vorige aus dem VPN. Der Bau leert jetzt die Gerätedaten (Pfade aus `BEHALTEN`, Kopplung, Anzeige) im Image und bricht ab, wenn sie in `lokal/var/` liegen. **Bereits ausgerollte Player einmal neu beim VPN anmelden** (Anleitung), „Gerät behalten“ würde die geteilte Identität sonst übernehmen.

## [0.15.0] – 2026-12-10

### Hinzugefügt

- **Gruppe eines Bildschirms ändern** (nur Verwaltung): auf der Detailseite; die Gruppe bestimmt die Zeitpläne. Eine Gruppe eines anderen Bereichs nimmt den Bildschirm mit; der Wechsel steht im Protokoll.
- **Zeitpläne** nennen je Gruppe ihre Bildschirme mit Kürzel.

## [0.14.0] – 2026-12-09

### Hinzugefügt

- **Bildschirm ausmustern** (nur Verwaltung, mit Bestätigung): auf der Detailseite eines Bildschirms. Das Gerät wird gesperrt, der Bildschirm verschwindet aus Listen, Gruppen, Zeitplänen und Manifesten; das Protokoll bleibt erhalten.

## [0.13.0] – 2026-12-09

### Hinzugefügt

- **Verwaltung › Updates** (Spec 6.6, Schritt 5, nur IT): Update-Paket (`infobildschirme-update_<Version>.tar` aus `build.sh --update`) hochladen; der Server prüft und signiert es im Hintergrund und zeigt die Prüfsumme zum Abgleich mit dem Bau. Freigabe je Version in Ringen mit Bestätigung und Warnung (Ring übersprungen, voriger Ring erst kurz, Fehler oder Zurücksetzen im früheren Ring). Ring und Stand je Bildschirm.
- `build.sh --update` legt zusätzlich die tar-Datei zum Hochladen an und gibt ihre Prüfsumme aus.
- Neue Einstellung `UPDATE_MAX_MB` (Vorgabe 4.096) für den Server.

## [0.12.0] – 2026-12-09

### Hinzugefügt

- **Image-Updates über das Gateway** (Spec 6.6, Schritt 4): Der Server nennt im Manifest das Update, das für den Ring des Bildschirms freigegeben ist; der Player lädt es fortsetzbar über das Gateway, prüft es gegen das Wurzel-Zertifikat im Image und spielt es nachts zwischen 1 und 3 Uhr ein (Staging: `INFOBILDSCHIRME_UPDATE_SOFORT=1`). Er meldet den Stand (lädt, bereit, eingespielt, aktuell, Fehler, zurückgesetzt).
- `update-cli` im Worker-Container: `hochladen`, `freigeben` (Ring 0/1/2 oder zurück), `ring` je Bildschirm, `stand`. Die Seiten in der Verwaltung folgen.

### Hinweise

- **Zuerst den Server aktualisieren**, dann die Player. Player bis 0.11.x bekommen kein Update über das Gateway: einmal 0.12.0 per Installations-Stick oder von Hand (`update-pruefen`/`infobildschirme-update`) aufspielen.

## [0.11.1] – 2026-12-09

### Geändert

- Player: Nach dem Startbild kein dunkles Bild mehr, während die Oberfläche lädt – sie zeigt wie das Startbild weißen Grund, Logo und „Anzeige startet …“, bis der Agent zum ersten Mal geantwortet hat (Image neu bauen).

## [0.11.0] – 2026-12-09

### Hinzugefügt

- **Image-Updates von Hand** (Spec 6.6, Schritt 3): `build.sh --update` baut ein Update-Paket (Systempartition und Kernel-Paket, ohne `/var`), der Server signiert es (`update-cli signieren` im Worker-Container), der Player spielt es per `infobildschirme-update.service` in die freie Systempartition ein und startet mit drei Versuchen neu; schlägt die Gesundheitsprüfung fehl, kommt die vorige Version zurück. Ablauf in `os-image/README.md`.
- Neue lokale Datei `etc/infobildschirme/update-wurzel.pem` (Wurzel-Zertifikat der CA): Nur Images mit dieser Datei können Updates einspielen. **Für das erste Image mit Updates einmal per Installations-Stick mit „Gerät behalten“ aufspielen.**

## [0.10.1] – 2026-12-09

### Behoben

- Bau des Player-Images brach beim Sperren der Kernel-Pakete ab („Can't select installed nor candidate version“): Gesperrt werden jetzt nur installierte Pakete.

## [0.10.0] – 2026-12-09

### Geändert

- **Player-Image mit A/B-Aufteilung** (Vorbereitung für Updates über das Netz, Spec 6.6): zwei Systempartitionen, größeres Bootmenü. **Einmal mit dem Installations-Stick und „Gerät behalten“ neu aufspielen** – Kopplung und VPN bleiben.
- Kernel-Pakete sind für die nächtlichen Updates gesperrt; neue Kernel kommen mit neuen Images (vorher hätte ein Kernel-Update Module für einen nicht laufenden Kernel geliefert).

### Hinzugefügt

- Gesundheitsprüfung nach einem Image-Update (wirksam mit den kommenden Updates über das Netz): Oberfläche lebt und Gateway erreicht oder Manifest spielt, sonst Neustart und nach drei Versuchen zurück zur vorigen Version.

## [0.9.1] – 2026-12-09

### Behoben

- **Player zeigte nur Logo und Datum** nach einem Server-Update, wenn sein Image älter war: Das Manifest enthielt Teile, die er nicht kennt (Drehung ab 0.8.0, Vorlagen ab 0.7.0), und die Oberfläche lehnte es ab. Der Server baut das Manifest jetzt passend zur gemeldeten Version des Players und lässt Unbekanntes weg; nach einem Image-Update bekommt der Player automatisch alles.

## [0.9.0] – 2026-12-09

### Hinzugefügt

- **Installations-Stick: „Gerät behalten“.** Ist auf dem Datenträger schon ein Player eingerichtet, übernimmt der Stick auf Wunsch Kopplung, Geräteschlüssel, Drehung und die VPN-Daten (Pfade aus `BEHALTEN` in `bau.conf`). Nach dem Neubespielen verbindet sich das Gerät wie bisher – ohne neue Kopplung und ohne neue VPN-Anmeldung. Medien lädt es neu.

## [0.8.0] – 2026-12-09

### Hinzugefügt

- **Drehung der Anzeige (Montage):** Beim Koppeln und später am Bildschirm (IT) wählst du, wie das Display hängt: Querformat, Hochformat um 90° oder 270° gedreht, Querformat kopfüber. Der Player dreht das Bild selbst; die Geräte-Info zeigt die Drehung. Bisher stellte „Hochformat“ nur die Inhalte um.

### Geändert

- Bestehende Hochformat-Bildschirme bekommen 90°. Steht das Bild auf dem Kopf, am Bildschirm „270°“ wählen.
- **Player-Image neu bauen** (Paket `wlr-randr`, Agent mit Drehung).

## [0.7.1] – 2026-12-09

### Behoben

- **WLAN verband sich nicht:** Die Zugangsdatei lag immer unter `=<SSID in hex>.psk`; `iwd` sucht sie bei SSIDs aus Buchstaben, Ziffern, Leerzeichen, `_` und `-` aber unter dem Namen selbst. Jetzt so, wie `iwd` sie erwartet.

## [0.7.0] – 2026-12-09

### Hinzugefügt

- **Vorlagen „Produktion im Fokus“ und „Heute im Spielplan“ (Etappe 2b):** In der Playlist unter „Vorlage hinzufügen“. Fokus zeigt eine Produktion mit Bild, Leitungsteam und den nächsten Terminen (Anzahl, Bild an/aus, eigener Titel/Untertitel, ohne Termine überspringen oder zeigen); Heute listet die Vorstellungen des Tages (eine oder alle Spielstätten). Daten und Bild kommen aus der Spielplan-API, der Player blendet Vergangenes selbst aus – auch ohne Netz. Termine erscheinen nur bei Gruppen mit passenden Anzeigegruppen.
- Der Worker lädt die Bilder der Produktionen aus der API und schneidet sie für die Vorlage zu.
- Hinweise an Vorlagen-Folien, wenn die Produktion fehlt, keine Termine kommen oder das Bild fehlt.

### Geändert

- **Player-Image neu bauen:** Agent und Oberfläche vor 0.7.0 kennen keine Vorlagen und behalten bei Playlists mit Vorlagen den letzten Stand. Server zuerst aktualisieren, dann die Player.

## [0.6.0] – 2026-12-09

### Hinzugefügt

- **Installations-Stick:** `build-im-container.sh <Version> --installer` baut zusätzlich `infobildschirme-installer_<Version>.raw`. Vom USB-Stick gestartet, schreibt ein Assistent das mitgelieferte Player-Image auf den eingebauten Datenträger (z. B. fest verlöteter eMMC): nur eingebaute Datenträger, Bestätigung mit „JA“, Prüfsumme nach dem Schreiben.

## [0.5.2] – 2026-12-09

### Behoben

- **Bau des Player-Images brach ab** mit „not writing through dangling symlink …/etc/vconsole.conf“: Debian legt `/etc/vconsole.conf` als Verweis auf `/etc/default/keyboard` an, die im Image fehlt. Die Datei kommt jetzt aus dem Bauschritt im Image, der den Verweis durch die Datei ersetzt.

## [0.5.1] – 2026-12-09

### Hinzugefügt

- **WLAN am Player (optional, zum Testen):** `WLAN_SSID` und `WLAN_PASSWORT` in `os-image/lokal/bau.conf` richten WPA2-Personal ein (`iwd`, DHCP). Ins Image kommt nur der abgeleitete Schlüssel, nicht das Passwort. Kabel hat Vorrang.

### Geändert

- Geräte-Info: Der Schritt „Netzwerkkabel“ heißt jetzt „Netzwerk“ und gilt auch mit WLAN als erfüllt; er zeigt Name und Signalstärke des WLANs oder, wenn es nicht verbunden ist, einen Hinweis auf Passwort und Reichweite.

## [0.5.0] – 2026-12-09

### Hinzugefügt

- **Spielplan-API (Etappe 2):** Der Worker ruft den Spielplan alle 5 Minuten ab (`SPIELPLAN_URL`), wandelt ihn über eine feste Zuordnung in das eigene Datenmodell und legt Produktionen und Termine ab. Plausibilitätsprüfung: Liefert die API keine oder weniger als halb so viele Termine wie zuletzt, bleibt der letzte gute Stand.
- **Seite „Verwaltung › Datenquelle“** (nur IT): Adresse der API (ohne Eintrag gilt `SPIELPLAN_URL`), Stand, „Jetzt abrufen“, Abdeckung je Feld, Vorschau je Produktion, Anzeigegruppen der API und Abruf-Protokoll.
- **Anzeigegruppen je Bildschirmgruppe:** Unter „Bildschirme › Gruppen“ legt die IT fest, welche Anzeigegruppen der API eine Gruppe zeigt.
- Hinweis in der Übersicht (IT), wenn der letzte Abruf fehlschlug oder seit 30 Minuten keiner gelang.

## [0.4.2] – 2026-12-09

### Behoben

- **Deutsches Tastaturlayout am Player:** Die Textkonsole (Notfall-Konsole, Startmeldungen) hatte US-Layout, weil die Tastaturtabellen im Image fehlten. Jetzt Deutsch ohne Tottasten (`de-latin1-nodeadkeys`), ebenso in der Kiosk-Oberfläche. Der Bau bricht ab, wenn die Tabelle fehlt.

## [0.4.1] – 2026-12-09

### Behoben

- **Player ohne DNS und Uhrzeit:** `systemd-resolved` und `systemd-timesyncd` starteten, bevor die Datenpartition `/var` eingehängt war, fanden kein `/var/tmp` für ihr privates Temp-Verzeichnis und brachen ab (226/NAMESPACE). Folge: keine Namensauflösung, keine Zeit, kein VPN, keine Verbindung zur Verwaltung. Beide warten jetzt auf `/var`.
- Beim Start scheiterte `systemd-growfs-root` an der schreibgeschützten Systempartition; sie wird nicht mehr vergrößert.
- Die Geräte-Info meldete bei ausgefallenem DNS-Dienst „kein DNS-Server per DHCP“. Sie unterscheidet jetzt „DNS-Dienst läuft nicht“ und „kein DNS-Server per DHCP“.

## [0.4.0] – 2026-12-08

### Hinzugefügt

- **Prüfkette in der Geräte-Info:** `Strg+Alt+I` prüft der Reihe nach Netzwerkkabel, IP-Adresse, Router, DNS, Uhrzeit, VPN-Server, VPN-Anmeldung, VPN-Verbindung, Verwaltung, Kopplung und Gateway. Der erste fehlgeschlagene Schritt ist hervorgehoben und sagt, was zu tun ist; die Schritte danach bleiben „nicht geprüft“.
- **Aktive Tests:** Beim Öffnen, mit der Taste `T` und alle 30 Sekunden prüft der Player selbst DNS, die Erreichbarkeit des VPN-Servers (TCP) und der Verwaltung (HTTPS) – so ist „Firewall blockt“ von „Name unbekannt“ zu unterscheiden.
- **Grund für eine gescheiterte VPN-Anmeldung:** Statt „fehlgeschlagen“ eine feste Meldung wie „Anmeldedaten ungültig oder abgelaufen“ oder „VPN-Server antwortet nicht (Firewall prüfen)“, aus Mustern in `vpn-fehler.conf` (lokal anpassbar). Neue Einstellung `VPN_SERVER` in `bau.conf`.
- **Verlauf:** die letzten Ereignisse mit Uhrzeit (Fehler, Kopplung, Verbindung, Ergebnis der Prüfung).

### Geändert

- Die Geräte-Info zeigt statt einzelner Zeilen (Zustand, Fehler, VPN) die Prüfkette.

## [0.3.7] – 2026-12-08

### Hinzugefügt

- **Uhrzeit in der Geräte-Info:** `Strg+Alt+I` zeigt Datum und Uhrzeit des Players und ob sie per NTP abgeglichen ist. Bei einem Zertifikatsfehler mit nicht abgeglichener Uhr steht der Hinweis „Uhrzeit prüfen (NTP, UDP 123)“ dabei.

## [0.3.6] – 2026-12-08

### Hinzugefügt

- **VPN-Zustand in der Geräte-Info:** Hat das Image einen VPN-Client, zeigt `Strg+Alt+I` eine Zeile „VPN“: Dienst fehlt oder läuft nicht, Anmeldung läuft oder ist fehlgeschlagen (mit Zahl der Versuche), nicht verbunden oder verbunden mit Adresse.

## [0.3.5] – 2026-12-08

### Hinzugefügt

- **Geräte-Info am Player:** `Strg+Alt+I` zeigt über jeder Anzeige Rechnername, IP-Adressen, Router, Server, Kopplung, Verbindung und den letzten Fehler in Klartext – zur Fehlersuche vor Ort ohne SSH.
- **Eindeutiger Rechnername am Player:** `player-` und die letzten vier Stellen der MAC-Adresse (z. B. `player-1f3e`), damit die Geräte im VPN und im Netz unterscheidbar sind.

### Behoben

- Der Kiosk zeigte oben rechts die Übersetzungs-Leiste von Chromium. Übersetzung, Anmeldung, Passwort-Manager, Autofill und Entwicklerwerkzeuge sind jetzt per Richtlinie abgeschaltet.
- Beim Herunterfahren und Neustarten zeigte das Startbild „System startet …“. Es zeigt jetzt „Wird heruntergefahren …“ bzw. „Neustart …“.

## [0.3.4] – 2026-12-08

### Hinzugefügt

- **Startbild am Player:** Nach dem BIOS-Logo zeigt der Player das Logo auf weißem Grund mit einer Statuszeile („System startet …“, „Netzwerk wird verbunden …“, „VPN-Anmeldung …“, „Anzeige startet …“) bis zum ersten Bild. Bei einem Startfehler bleibt „Startfehler – bitte IT informieren“ stehen.

### Behoben

- Player startete ohne Datenpartition: `/var` wurde nicht eingehängt, weil die automatische Erkennung von systemd dafür eine feste Maschinen-ID voraussetzt. SSH, VPN-Client, Anmeldedienst und Agent fielen dadurch aus und der Bildschirm blieb schwarz. `/var` wird jetzt über den Partitionsnamen eingehängt.
- Die Datenpartition wächst jetzt beim Start tatsächlich auf den Rest des Datenträgers (bisher blieb sie bei 2 GB).

## [0.3.3] – 2026-12-07

### Behoben

- Gateway wurde in Docker immer als „unhealthy“ angezeigt, obwohl es lief: Es erbte die Prüfung des Servers. Es hat jetzt eine eigene Prüfung (Port 8443 nimmt Verbindungen an). Dafür die neue `docker-compose.yml` übernehmen.

## [0.3.2] – 2026-12-07

### Behoben

- Player-Image: Nach erfolgreichem Bau fand das Bauskript die Image-Datei nicht, weil sie ohne Version im Namen abgelegt wurde; beim Bau im Container ging das Image dadurch verloren. Jetzt heißt sie `infobildschirme-player_<Version>.raw`.

## [0.3.1] – 2026-12-07

### Behoben

- Player-Image ließ sich nicht bauen: Der Videotreiber kam aus einem Paketbereich, den das Image nicht einbindet. Jetzt wird der freie Treiber `intel-media-va-driver` verwendet, der für die Wiedergabe genügt.

## [0.3.0] – 2026-12-06

### Hinzugefügt

- **Wartung am Player:** Das IT-Konto (Gruppe `it-admin`) darf per `sudo` ohne Passwort Befehle als root ausführen, z. B. Updates prüfen oder Dienste neu starten. Anmeldung weiterhin nur per SSH-Schlüssel über das VPN; jeder Aufruf steht im Protokoll des Geräts.

## [0.2.0] – 2026-12-06

### Hinzugefügt

- **Zertifikate erneuern sich selbst:** Der Worker stellt das Zertifikat des Gateways und das der Manifest-Signatur mit der Zwischen-CA aus und erneuert beide 30 Tage vor Ablauf, bei geändertem Gateway-Hostnamen und nach einem Wechsel der Zwischen-CA. Das Gateway übernimmt ein neues Zertifikat ohne Neustart, die Manifeste werden neu signiert. Jede Erneuerung steht im Protokoll.
- **Warnung in der Übersicht** (nur Verwaltung): wenn Gateway- oder Manifest-Zertifikat 14 Tage vor Ablauf nicht erneuert ist oder die Zwischen-CA in weniger als 6 Monaten abläuft.
- **Player-Image ohne Debian-Rechner bauen:** `os-image/build-im-container.sh` baut das Image in Docker (Linux, Windows mit WSL, macOS).
- **VPN-Client auf dem Player (optional):** Paketquelle, Pakete und Anmeldung kommen aus lokalen Einstellungen. Der Player meldet sich beim ersten Start einmalig an und löscht danach den Anmeldeschlüssel; SSH ist dann nur über das VPN erreichbar.

### Geändert

- Einrichtung: Die Schritte für Gateway- und Manifest-Zertifikat entfallen, ebenso die Secrets `gateway_tls_key` und `manifest_signatur_key` und die Befehle `ca gateway` und `ca manifest`. Neu ist das Volume `zertifikate`; Worker und Gateway brauchen dafür die Einträge aus der neuen `docker-compose.yml`.
- Player-Image: Eigene Einstellungen (Server-Adresse, SSH-Zugang, Logo, VPN) gehören jetzt nach `os-image/lokal/` statt in versionierte Dateien; `os-image/mkosi.extra/` heißt `os-image/dateien/`.

## [0.1.0] – 2026-12-05

Etappe 1: Grundgerüst. Ein gekoppelter Player spielt eine Playlist, auch ohne Netz (Spec 19).

### Hinzugefügt

- **Anmeldung:** mit Firmenkonto (OIDC, Rollen aus Gruppen des Identity Providers) und mit lokalem Konto per Einladung (Passwort und Pflicht zum zweiten Faktor: Passkey oder Authenticator-App). Sitzungen mit 30 Minuten Leerlauf, höchstens 8 Stunden.
- **Bereiche und Rollen:** Öffentlich, Intern, Bereich C; Rollen Verwaltung, Bildschirme pflegen, Redaktion, Notfall auslösen, Lokale Redaktion. Zugriff je Bereich in der Datenbank (Row Level Security). Bereichsumschalter im Kopf.
- **Verwaltung:** Benutzer, Einladungen, Zuordnung von SSO-Gruppen, Standorte, Gruppen.
- **Bildschirme:** Koppeln per Code vom Display, eigene Zertifizierungsstelle (Gerätezertifikate), Liste mit Status (Online, Warnung, Offline, Noch nie verbunden, Gesperrt), Detail mit Messwerten, Befehle (Seite neu laden, Player neu starten, Identifizieren) mit Ergebnis, Gerät sperren.
- **Player-Gateway:** eigener Dienst mit gegenseitiger Zertifikatsprüfung (mTLS); Heartbeat, Befehle, Meldung neuer Manifest-Versionen, Manifest und Dateien für die Player.
- **Inhalte:** Bilder und Videos hochladen (am Inhalt geprüft), Bilder werden quer und hoch um einen Fokuspunkt zugeschnitten, Videos ohne Ton in H.264 bis 1080p umgerechnet. Playlists mit Folien, Reihenfolge per Pfeil-Knöpfen, Dauer je Bild.
- **Zeitpläne:** je Gruppe Abschaltzeit (auch „Am Wochenende aus“) und tägliche Einträge mit Uhrzeit; Überschneidungen werden abgelehnt, Einträge in der Abschaltzeit ergeben eine Warnung.
- **Manifest:** je Bildschirm signiert (eigenes Zertifikat), neue Version nur bei geänderten Inhalten, gebündelt gebaut.
- **Hintergrundaufträge:** Medien umrechnen, Manifeste bauen, Protokoll bereinigen, Kopplungen, Sitzungen und ungenutzte Dateien aufräumen.
- **Protokoll:** Aktionen mit Person, Bereich, Ergebnis und vorher/nachher; nur anhängen, Aufbewahrung 90 Tage (einstellbar).
- **Player-Agent:** koppelt das Gerät, hält die Verbindung zum Gateway, lädt Manifest und Dateien geprüft und fortsetzbar, liefert die Oberfläche an den Kiosk, führt Befehle aus, startet den Kiosk bei Hängern neu, schaltet das Display in der Abschaltzeit aus (HDMI-CEC, wo vorhanden).
- **Player-Oberfläche:** spielt aus dem lokalen Manifest und rechnet selbst aus, was läuft; Abschaltzeit, Rückfall mit Logo, Uhr und Datum, Kopplungscode, Identifizieren; spielt ohne Netz den letzten Stand weiter.
- **Player-Image:** Definition für Debian 13 mit cage und Chromium-Kiosk, schreibgeschützter Systempartition und automatischen Updates (noch nicht auf Hardware geprüft).

[Unveröffentlicht]: https://github.com/extrempro/infobildschirme/compare/v0.3.5...HEAD
[0.3.5]: https://github.com/extrempro/infobildschirme/compare/v0.3.4...v0.3.5
[0.3.4]: https://github.com/extrempro/infobildschirme/compare/v0.3.3...v0.3.4
[0.3.3]: https://github.com/extrempro/infobildschirme/compare/v0.3.2...v0.3.3
[0.3.2]: https://github.com/extrempro/infobildschirme/compare/v0.3.1...v0.3.2
[0.3.1]: https://github.com/extrempro/infobildschirme/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/extrempro/infobildschirme/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/extrempro/infobildschirme/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/extrempro/infobildschirme/releases/tag/v0.1.0
