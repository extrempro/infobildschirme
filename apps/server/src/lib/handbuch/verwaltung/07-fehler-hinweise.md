---
id: fehler.hinweise
titel: Hinweise in Flotte und Diagnose
kurz: Jeder Hinweis der Flotte erklärt – was er bedeutet und was du tun kannst.
gruppe: Fehlersuche
seite: /bildschirme/flotte | Flotte öffnen
---
Die Flotte zeigt je Player Hinweise in Klartext. Der Filter „Mit Hinweisen“ zeigt nur diese Player.

## Verbindung
- **Keine Meldung seit mehr als 5 Minuten** – offline. Der Player spielt den letzten Stand. Strom, Netz, VPN prüfen; spielt er sichtbar weiter, liegt es meist am Netz. Ist das Netz wieder da, verbindet er sich von selbst, meist innerhalb einer Minute.
- **Noch nie verbunden** – gekoppelt, aber nie mit dem Gateway verbunden. Gateway-Port, VPN und Uhrzeit des Geräts prüfen.
- **VPN …** – der VPN-Client meldet ein Problem (Dienst läuft nicht, Anmeldung fehlgeschlagen, nicht verbunden).
- **Nur x % erreichbar in 7 Tagen** – häufige Aussetzer. Diagnose › Netzwerk zeigt den Streifen je Stunde.
- **Paketverlust x %** (über 5 %) und **x Verbindungsabbrüche in 2 Std.** (mehr als 12, also anhaltend über 6 je Stunde) – Leitung, WLAN-Signal, Switch. Einzelne Abbrüche, etwa wenn ein Access Point nachts neu startet, warnen nicht; Neustarts des Servers zählen nicht mit. Den Verlauf siehst du in der Diagnose unter Netzwerk.
- **Namensauflösung (DNS) fehlgeschlagen** – der Player findet den Server nicht. DNS im Netz des Standorts prüfen. Bis Player 0.137 erschien der Hinweis auch kurz nach jedem Start, bevor das VPN stand; er verschwand nach 5 Minuten.

## Gerät und Zertifikat
- **Gerät gesperrt** – bewusst gesperrt; verbindet sich nicht mehr.
- **Gerätezertifikat läuft bald ab** – die automatische Erneuerung hat nicht geklappt. Ist der Player online? Sonst nach Ablauf „Neu koppeln“.
- **Uhr weicht um x s ab** – Zeitabgleich (NTP) funktioniert nicht; Einträge laufen zur falschen Zeit.
- **Display aus oder nicht angeschlossen** – Strom, Kabel, Eingang des Displays. Ein ausgeschaltetes Display meldet sich oft ganz vom Anschluss ab; dann kann die Oberfläche nicht starten. Der Player startet die Anzeige so lange nicht neu, und ein Update gilt trotzdem als gesund, wenn der Player den Server erreicht.
- **Display von der IT ausgeschaltet** – mit „Display aus“; bleibt aus bis „Display an“ oder Neustart des Agents.

## Wiedergabe
- **Bild schwarz** / **Bild hängt** – die Bildprüfung auf dem Player hat ein schwarzes oder stehendes Bild erkannt. Hängt das Bild, startet der Player die Anzeige ab 0.134.2 selbst neu, höchstens dreimal je Stunde. Bleibt es dabei: Seite neu laden, dann Player neu starten. Nicht geprüft wird in der Abschaltzeit.
- **Bild noch nicht geprüft** (Diagnose) – seit dem Start gab es noch keine Prüfung: Abschaltzeit, kein Display erkannt oder gerade erst gestartet. Bleibt es im Betrieb dabei, prüfe Strom und Kabel des Displays.
- **Bildschirmfoto gescheitert** – die Anzeige gibt kein Bild mehr heraus, das Display zeigt vermutlich eine stehende Folie. Der Player startet die Anzeige selbst neu. Kommt der Hinweis immer wieder: Logs in der Diagnose anfordern.
- **x Dateien mit falscher Prüfsumme verworfen** – Download beschädigt, wird erneut geladen. Gehäuft: Netz oder Datenträger.
- **Neuer Inhaltsstand seit über 24 Std. nicht übernommen** – siehe [Was der Bildschirm zeigt](thema:fehler.bildschirm).

## Updates
- **Update x fehlgeschlagen** – Laden oder Einspielen ging schief. Unter Verwaltung › Updates steht der Grund.
- **Update x zurückgesetzt** – die neue Version startete dreimal nicht sauber oder zeigte kein Bild; der Player läuft wieder auf der vorigen. Unter Verwaltung › Updates steht der Grund, zum Beispiel „kein Bildschirmfoto möglich“. Version nicht weiter ausrollen, Logs prüfen.

## Datenträger
- **SSD meldet Fehler (SMART)**, **SSD zu x % verschlissen** (ab 80 %), **SSD: x Medienfehler**, **Lese-/Schreibfehler am Datenträger**, **Dateisystem meldet Fehler** – Austausch planen. Bis dahin läuft der Player meist weiter.
- **System nicht schreibgeschützt** – die Systempartition ist beschreibbar eingehängt. Das sollte nur kurz bei Updates so sein; dauerhaft: Player neu starten, sonst neu aufsetzen.
- **Daten nicht verschlüsselt** – die Datenpartition des Players ist nicht verschlüsselt. Den Grund nennt die Diagnose unter System › Datenpartition: vor 0.123.0 eingerichtet (mit dem Installations-Stick neu installieren, „Gerät behalten“), kein TPM 2.0 (im BIOS einschalten) oder Secure Boot aus (einschalten, siehe Einstieg 3). Der Player läuft trotzdem normal.
