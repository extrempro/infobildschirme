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
3. Als `root` mit dem **Wartungspasswort** anmelden. Es liegt im Passwort-Tresor.
4. Nach der Arbeit `exit` und mit `Strg+Alt+F1` zurück zum Bild – oder `reboot`.

## Nützliche Befehle
- `systemctl status infobildschirme-agent infobildschirme-kiosk` – laufen Agent und Anzeige?
- `journalctl -b -p warning` – Warnungen und Fehler seit dem Start.
- `journalctl -u infobildschirme-agent -b` – Protokoll des Agents.
- `ip addr` und `networkctl` – Adressen und Netzwerk.
- `systemctl restart infobildschirme-kiosk` – Anzeige neu starten.

## Sicherheit
- Das Wartungspasswort gilt für alle Player mit demselben Image. Gib es nur an die IT weiter und wechsle es, wenn es jemand Unbefugtes kennen könnte – mit einem neuen Image bzw. Update.
- Ohne Wartungspasswort im Image ist keine Anmeldung möglich.
- Das Bootmenü lässt sich nicht bearbeiten; niemand kann beim Start eine Konsole ohne Passwort erzwingen.
- Ganz geschützt ist ein Player erst mit **Firmware-Passwort** und **gesperrtem Start von USB** – siehe [Einstieg 3](thema:tutorial.it-player).

## Gut zu wissen
- Was du hier änderst, ist nach dem nächsten Neustart weg – das System ist schreibgeschützt. Dauerhaft ändert nur ein neues Image.
- Andere Textkonsolen (`Strg+Alt+F2` …) haben keine Anmeldung.
