---
id: bildschirme.notfall-konsole
titel: Notfall-Konsole am Player (Strg+Alt+F9)
kurz: Letzter Ausweg vor Ort, wenn weder VPN noch SSH gehen – Anmeldung als root mit dem Wartungspasswort.
gruppe: Fehlersuche
---
Normalerweise erreichst du einen Player per SSH über das VPN. Geht das nicht und hilft die [Geräte-Info](thema:bildschirme.geraete-info) nicht weiter, gibt es am Gerät eine Textkonsole.

## So geht's
1. USB-Tastatur an den Player stecken.
2. `Strg+Alt+F9` – es erscheint eine Anmeldung.
3. Als `root` mit dem **Wartungspasswort** anmelden. Es liegt im Passwort-Tresor. Die Tastatur ist deutsch belegt.
4. Statt einer Shell erscheint das **Wartungsmenü**. Eine Ziffer bzw. einen Buchstaben tippen und Enter drücken.
5. Fertig? `0` – das Menü meldet ab und schaltet zurück aufs Bild.

## Das Wartungsmenü
- `1` **Zustand anzeigen** – Rechner, Image- und Agent-Version, Laufzeit, Temperatur, Uhr, Dienste, Netz, Speicher; vom Agent: Gerät mit BIOS, **Secure Boot**, **Daten** (verschlüsselt oder warum nicht), Display (steuerbar, von der IT ausgeschaltet, letzte Display-Prüfung) und Verbindungsabbrüche der letzten 2 und 24 Stunden
- `2` **Verbindung prüfen** – dieselbe Prüfkette wie die [Geräte-Info](thema:bildschirme.geraete-info): von Netzwerk bis Gateway, je Schritt OK, WARNUNG, FEHLER oder OFFEN und was zu tun ist; darunter der Stand des Displays
- `3` **Protokolle ansehen** – die letzten 40 Zeilen von Agent, Anzeige, VPN oder alle Warnungen seit dem Start
- `4` **Anzeige neu starten** – Kiosk neu, z. B. bei eingefrorenem Bild
- `5` **Agent neu starten** – z. B. wenn er hängt oder nach einer Änderung im Netz
- `6` **VPN neu verbinden** – startet die VPN-Dienste neu
- `7` **Netzwerk neu anfordern** – holt per DHCP eine neue Adresse und zeigt sie
- `8` **Protokolle auf USB-Stick sichern** – für Geräte ganz ohne Netz: Stick (FAT32, exFAT, NTFS oder ext4) einstecken, `8` wählen; das Menü legt einen Ordner `infobildschirme-<Rechner>-<Datum>` an (Zustand, Prüfkette, fehlgeschlagene Dienste, Journal) und hängt den Stick wieder aus
- `9` **Shell öffnen** – Bash für alles andere; `exit` führt zurück ins Menü
- `D` **Display** – `1` Prüfen (RS232 und HDMI-CEC, wie „Display prüfen“ in der Diagnose), `2` Einschalten (auch wenn die IT es ausgeschaltet hat), `3` Schalten testen: nach Rückfrage 10 Sekunden aus, dann wieder an – mit dem Display geht auch diese Anzeige kurz aus
- `N` / `A` – **neu starten** bzw. **ausschalten**, erst nach Rückfrage (`j`)
- `0` – **abmelden**, zurück zum Bild

Nach **10 Minuten ohne Eingabe** meldet das Menü von selbst ab und schaltet aufs Bild zurück, auch in der Shell. So bleibt keine Textkonsole auf dem Display stehen.

Bewusst **nicht** im Menü: Entkoppeln oder Daten löschen. Das machst du in der Verwaltung („Neu koppeln“, „Gerät tauschen“) oder mit einem neuen Image.

## Nützliche Befehle in der Shell
- `journalctl -u infobildschirme-agent -b` – das ganze Protokoll des Agents seit dem Start.
- `networkctl` – Netzwerk im Überblick.
- `ping -c 3 10.0.0.1` – antwortet ein Gerät? Mit `-M do -s 1472` als großes, unzerteiltes Paket: Kommt nur ein kleineres an (z. B. `-s 1372`), gehen große Pakete auf dem Weg verloren (ab 0.134.0).
- `tracepath -n signage.example.com` – der Weg zum Server und die größte Paketgröße (`pmtu`) (ab 0.134.0).
- `infobildschirme-agent pruefen` – die Prüfkette aus Punkt 2.
- `infobildschirme-agent version-aktiv` – die Version des laufenden Agents; `infobildschirme-agent -version` nennt die aus dem Image.
- `infobildschirme-agent konsole stand` – Gerät, Secure Boot, Daten, Display und Abbrüche aus Punkt 1; `konsole display-pruefen`, `display-an`, `display-aus` wie unter `D`. Nur root erreicht den laufenden Agent so.

## Protokoll in der Verwaltung
Jede Anmeldung am Menü steht in der [Diagnose](thema:bildschirme.diagnose) unter **Ereignisse** („An der Notfall-Konsole angemeldet“) und im Protokoll. Ohne Netz kommt der Eintrag, sobald der Player wieder verbunden ist, dann mit der Uhrzeit der Anmeldung. Was im Menü gewählt wurde, steht nur im Journal des Geräts (`journalctl -t infobildschirme-wartung`).

## Sicherheit
- Das Wartungspasswort gilt für alle Player mit demselben Image. Gib es nur an die IT weiter und wechsle es, wenn es jemand Unbefugtes kennen könnte – mit einem neuen Image bzw. Update.
- Ohne Wartungspasswort im Image ist keine Anmeldung möglich.
- Das Bootmenü lässt sich nicht bearbeiten; niemand kann beim Start eine Konsole ohne Passwort erzwingen.
- Ganz geschützt ist ein Player erst mit **Firmware-Passwort**, **gesperrtem Start von USB** und **Secure Boot** – siehe [Einstieg 3](thema:tutorial.it-player).

## Gut zu wissen
- Was du hier änderst, ist nach dem nächsten Neustart weg – das System ist schreibgeschützt. Dauerhaft ändert nur ein neues Image.
- Andere Textkonsolen (`Strg+Alt+F2` …) haben keine Anmeldung.
- Kommt beim Passwort trotzdem „Login incorrect“, prüfe die Tastatur: Bei englischer Belegung sind `y` und `z` vertauscht. Seit 0.101.1 lädt der Player die deutsche Belegung zuverlässig vor der Anmeldung.
