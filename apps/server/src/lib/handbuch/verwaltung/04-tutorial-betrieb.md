---
id: tutorial.it-betrieb
titel: Einstieg 4: Täglicher und regelmäßiger Betrieb
kurz: Was täglich, wöchentlich und vierteljährlich zu tun ist – und was das System selbst erledigt.
gruppe: Einstieg
---
## Was das System selbst erledigt
- **Nachts:** Debian-Pakete per unattended-upgrades mit Neustart zwischen 3 und 4 Uhr; Image-Updates zwischen 1 und 3 Uhr; Manifeste neu bauen für Ausnahmen und Termine.
- **Laufend:** Spielplan-Abruf, Medien umrechnen, Manifeste bauen, Kampagnen beenden, Hinweise aufräumen, alte Messwerte und Screenshots löschen.
- **Zertifikate:** Player erneuern ihr Gerätezertifikat ab 30 Tagen vor Ablauf, Gateway und Manifest-Signatur der Worker. Ab 14 Tagen ohne Erneuerung warnt die Übersicht.
- **Sicherung:** täglich, verschlüsselt, mit Kopie außer Haus.

## Täglich
- Die [Übersicht](/) öffnen: „Braucht Aufmerksamkeit“ sollte leer sein oder nur Bekanntes zeigen.
- Bei Bedarf [Flotte](/bildschirme/flotte) mit Filter „Mit Hinweisen“.

## Wöchentlich
- Flotte: Erreichbarkeit unter 95 %, SSD-Verschleiß, Paketverlust und **Verbindungsabbrüche** (Warnung erst ab mehr als 12 in 2 Stunden). Bei einer Warnung zeigt die Diagnose unter Netzwerk den Verlauf der Abbrüche neben dem WLAN-Signal – so siehst du, ob es an einer Uhrzeit, am Signal oder am Kanal liegt.
- Filter **Gerät** in der Flotte: Hat nur ein Modell Probleme, liegt es eher am Gerät als am Netz.
- [Updates](/verwaltung/updates): Steht eine neue Version an, erst Ring 0, dann Ring 1, dann Ring 2 – jeweils mit etwas Abstand.

## Vierteljährlich
- Restore-Test der Datensicherung auf der Staging-Instanz.
- [Benutzer](/verwaltung/benutzer): Konten ohne Rolle und lange nicht angemeldete prüfen (oder „Automatisch aufräumen“ einschalten).
- [SSO-Gruppen](/verwaltung/gruppen) und Rollen gegen die Organisation abgleichen.

## Bei Störungen
Lies [Fehlersuche: so gehst du vor](thema:fehler.vorgehen).
