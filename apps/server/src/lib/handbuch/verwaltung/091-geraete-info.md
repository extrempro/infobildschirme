---
id: bildschirme.geraete-info
titel: Geräte-Info am Player (Strg+Alt+I)
kurz: Vor Ort ohne Anmeldung sehen, woran es hängt: Prüfkette von Netzwerk bis Gateway, Uhrzeit, Versionen.
gruppe: Fehlersuche
---
Die Geräte-Info ist der erste Griff, wenn ein Player vor Ort nicht so tut, wie er soll – z. B. beim Startbild hängt oder „Verbindung zum Server wird aufgebaut …“ zeigt.

## So geht's
1. Eine USB-Tastatur an den Player stecken.
2. `Strg+Alt+I` drücken. Über dem Bild erscheint das Infofeld.
3. `T` prüft sofort neu. Schließen mit derselben Kombination, `Esc` oder nach einer Minute.

## Was du siehst
- **Rechnername** (`player-` und vier Stellen der MAC-Adresse) – so findest du das Gerät im VPN und beim DHCP-Server.
- **Gerät** (Hersteller und Modell) und **Display**: ob der Player es steuern kann („steuerbar per RS232“, „per HDMI-CEC“ oder „nicht steuerbar“) und ob die IT es ausgeschaltet hat. Ist das Display schwarz und steht dort „von der IT ausgeschaltet“, ist das gewollt.
- **Uhrzeit** und ob sie abgeglichen ist.
- **Prüfkette** der Reihe nach: Netzwerk (Kabel oder WLAN mit Signal), IP-Adresse, Router, DNS, Uhrzeit, VPN-Server, VPN-Anmeldung, VPN-Verbindung, Verwaltung, Kopplung, Gateway.
- Die **letzten Ereignisse** und die **Versionen**.

## Die Prüfkette lesen
- Der **erste Schritt mit ✗** ist die Ursache; alles danach steht auf „nicht geprüft“. Darunter steht, was zu tun ist.
- **Netzwerk ✗ kein Netzwerkkabel erkannt** – Kabel, Dose, Switch-Port.
- **IP-Adresse ✗** oder **Router ✗** – DHCP oder Netz des Standorts.
- **DNS ✗** – Namensauflösung im Netz.
- **Uhrzeit !** – nur eine Warnung: Zeitabgleich (NTP, UDP 123) gesperrt. Bei Zertifikatsfehlern zuerst prüfen.
- **VPN-Server ✗ Zeitüberschreitung** – Firewall lässt den VPN-Server nicht durch.
- **VPN-Verbindung ✓** – „direkt zum Server“ ist der Normalfall. „über Relay zum Server“ geht auch, ist aber langsamer und anfälliger: Die Firewall lässt dann meist den UDP-Port des VPN zwischen Player und Server nicht durch. Fehlt der Zusatz, ließ sich der Weg nicht feststellen (oder das Image hat die Einstellung `VPN_STATUS` nicht).
- **VPN-Anmeldung ✗** – Anmeldeschlüssel ungültig oder abgelaufen; Gerät neu aufsetzen.
- **Verwaltung ✗** oder **Gateway ✗** – Server nicht erreichbar oder Port gesperrt.
- **Kopplung ✗** – das Gerät ist nicht (mehr) gekoppelt; siehe [Koppeln](thema:bildschirme.koppeln).

## Gut zu wissen
- Die Geräte-Info zeigt keine Geheimnisse, keine Rohtexte von Fehlern und keinen Sicherheitsstand (Secure Boot und Verschlüsselung stehen nur in der Diagnose und in der Notfall-Konsole) – sie darf auch vor Publikum geöffnet werden.
- Hilft sie nicht weiter, kommt als nächster Schritt die [Notfall-Konsole](thema:bildschirme.notfall-konsole).
