---
id: verwaltung.updates
titel: Updates der Player
kurz: Image bauen oder hochladen, prüfen, in Ringen freigeben – mit automatischem Zurücksetzen.
gruppe: Betrieb
seite: /verwaltung/updates | Updates öffnen
---
Ein Image-Update ersetzt das ganze System des Players. Es wird in die freie der zwei Systempartitionen geschrieben; Kopplung, VPN und Inhalte bleiben.

## So geht's
1. Unter [Verwaltung › Updates](/verwaltung/updates) „Image bauen“ (Update-Paket für die Version des Servers) oder „Paket hochladen“.
2. Der Worker prüft Aufbau und Prüfsummen und signiert das Paket. Danach steht es auf „Bereit zur Freigabe“.
3. Für **Ring 0** (Staging) freigeben, nach einem Tag ohne Probleme **Ring 1** (Pilot), dann **Ring 2** (alle).
4. Die Karte **Im Rollout** zeigt je Ring aktuell, bereit, lädt, Fehler, zurückgesetzt.

## Was auf dem Player passiert
1. Laden und Einspielen zwischen 1 und 3 Uhr, danach Neustart in die neue Version.
2. **Gesundheitsprüfung:** Binnen 10 Minuten muss die Oberfläche laufen und das Gateway erreicht sein (oder ohne Netz das letzte Manifest spielen).
3. Klappt das dreimal nicht, startet der Player wieder die vorige Version – „zurückgesetzt“.

## Gut zu wissen
- Den Ring eines Bildschirms stellst du in der Tabelle „Stand je Bildschirm“ ein (anhaken, „Ring ändern“). Vorgabe Ring 2.
- **Update jetzt einspielen** für einen Bildschirm in seiner Zeile, für mehrere als Sammelaktion der Flotte – nur für freigegebene Versionen.
- Meldet ein Bildschirm „Fehler“ oder „Zurückgesetzt“, steht in seiner Zeile „Erneut versuchen“: Das Gerät vergisst den Fehler und versucht die Version im nächsten Nacht-Fenster noch einmal; mit „Jetzt einspielen“ sofort. Das geht ab Player 0.122.0.
- Ziehst du eine Freigabe zurück („nicht freigeben“), bricht ein Player, der sie gerade lädt, den Download ab und löscht, was er schon geladen hat. Ein Einspielen, das schon läuft, wird nicht unterbrochen.
- Die Seite warnt, wenn du einen Ring überspringst oder der vorige Ring Probleme meldet.
- Der Installations-Stick aus „Image bauen“ bleibt 24 Stunden zum Herunterladen. Weil er VPN- und WLAN-Schlüssel enthält, lädst du ihn nur in den ersten 15 Minuten nach der Anmeldung herunter. Neben „Stick herunterladen“ steht, bis wann („mit dieser Anmeldung bis …“; „Stick bis …“ nennt, wann er gelöscht wird); danach wechselt der Knopf von selbst zu „Neu anmelden zum Herunterladen“.
- Einen wartenden oder laufenden Bau beendest du mit „Bau abbrechen“. Der Bau-Dienst hält binnen weniger Sekunden an und verwirft, was er gebaut hat; danach kannst du gleich neu bauen. Wird der Bau-Dienst während eines Baus neu gestartet (z. B. bei einem Update), endet der Bau mit „Abgebrochen: Bau-Dienst wurde während des Baus neu gestartet“.
- Unter **Prüfsumme und Secure Boot** steht je Version, bis wann das Secure-Boot-Zertifikat gilt, mit dem das Image signiert ist, und sein Fingerabdruck („Secure Boot bis … · Fingerabdruck“). Ohne Zertifikat (unsigniertes Image oder vor 0.126.0 gebaut) steht dort „Secure Boot: kein Zertifikat im Paket“.
- Steht dort „Anderes Zertifikat als …“, wurde die Version mit einem anderen Schlüssel signiert als die Version davor. Geräte, auf denen noch das alte Zertifikat eingetragen ist, starten sie nicht und gehen auf die vorige Version zurück. Nur freigeben, wenn alle Geräte das neue Zertifikat haben.
- **Zertifikat läuft ab:** Ein Jahr vor dem Ablauf steht oben „Das Secure-Boot-Zertifikat von … läuft am … ab.“ Die Player starten auch danach weiter, die Firmware prüft das Datum nicht. Ein neues Zertifikat heißt: jedes Gerät vor Ort neu eintragen (wie beim Einrichten, Setup-Modus). Das lohnt sich nur mit Grund, etwa wenn der Schlüssel bekannt geworden ist. Einzelheiten in der Image-Anleitung (`os-image/README.md`, „Zertifikat läuft ab“).
- Debian-Pakete kommen unabhängig davon nachts per unattended-upgrades.
