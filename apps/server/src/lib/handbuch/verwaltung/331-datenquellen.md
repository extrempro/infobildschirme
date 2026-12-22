---
id: verwaltung.datenquellen
titel: Datenquellen (Zabbix)
kurz: Weitere Datenquellen neben dem Spielplan anlegen – zuerst Zabbix für das Monitoring.
gruppe: Einrichtung
seite: /verwaltung/datenquellen | Datenquellen öffnen
---

Unter Verwaltung › Datenquellen stehen der Spielplan und alle weiteren Quellen. Der Server holt die Daten ab; die Player fragen nie selbst. Die erste weitere Art ist **Zabbix**.

## Zabbix vorbereiten

1. In Zabbix eine **Rolle** anlegen, die die API nutzen darf. Seit Zabbix 8 ist der API-Zugriff für neue Rollen aus, und eine leere Liste erlaubter Methoden sperrt alles. Erlauben: `problem.get`, `trigger.get`, `host.get`, `hostgroup.get`, `item.get`, `history.get`, `trend.get`. `apiinfo.version` braucht keine Anmeldung.
2. Einen **Benutzer** mit dieser Rolle anlegen, der nur die Host-Gruppen lesen darf, die auf die Bildschirme sollen.
3. Für ihn ein **API-Token** erzeugen.
4. Auf dem Server das Token als Datei ablegen: `deploy/secrets/datenquellen/zabbix-token` (Dateiname frei, nur Kleinbuchstaben, Ziffern, Punkt, Bindestrich, Unterstrich). Das Token gehört nie in die Verwaltung, in den Chat oder in eine Mail.

## So geht's

1. „Datenquelle anlegen“.
2. **Bereich** wählen: Die Daten erscheinen nur auf Bildschirmen dieses Bereichs, z. B. der IT.
3. **Name**, **Adresse von Zabbix** (Adresse der Weboberfläche, `api_jsonrpc.php` hängt der Server selbst an) und **Name des Secrets** eintragen.
4. „Anlegen“. Der Server ruft sofort und danach jede Minute ab.

## Was du siehst

- **Stand:** Version von Zabbix, Zahl der überwachten Hosts und offene Probleme nach Schweregrad, mit der Zeit des letzten guten Abrufs.
- **Genutzt in:** die Playlists mit Folien dieser Datenquelle.
- **Abruf-Protokoll:** die letzten Abrufe mit OK oder Fehler und ihrer Dauer. Der Server ruft jede Minute ab; dauert ein Abruf länger („länger als der Abruftakt von 1 Minute“), fallen Abrufe aus und die Zahlen auf den Bildschirmen werden älter. Es wird 14 Tage aufbewahrt.
- „Jetzt abrufen“ stößt einen Abruf sofort an.

## Fehler lesen

- **Zabbix lehnt die Anmeldung ab: Token prüfen.** – Token falsch, abgelaufen oder für einen anderen Benutzer.
- **Zabbix verweigert …: Der Rolle fehlt der API-Zugriff auf diese Methode.** – In der Rolle die genannte Methode erlauben.
- **Secret „…“ fehlt auf dem Server oder ist leer.** – Datei unter `deploy/secrets/datenquellen/` anlegen und den Worker neu starten, falls der Ordner neu ist.
- **Zieladresse von Zabbix ist nicht erlaubt** – Adressen auf dem Server selbst, Link-Local und Cloud-Metadaten sind gesperrt.

## Gut zu wissen

- Bei einem Fehler bleibt der letzte gute Stand stehen.
- Ausgeschaltet („Abrufen“ ohne Haken) holt der Server nichts mehr; der letzte Stand bleibt sichtbar.
- Auf die Bildschirme kommen die Zahlen mit den Vorlagen „Zabbix-Übersicht“, „Zabbix-Statistik“, „Zabbix-Karte“, „Zabbix-WAN“, „Zabbix-Firewalls“, „Zabbix-WLAN“, „Zabbix-Host-Gruppen“, „Zabbix-Engpässe“ und „Zabbix-Standorte“ in einer Playlist desselben Bereichs. Alle 15 Minuten lädt der Server die Host-Gruppen (`hostgroup.get`) für die Auswahl. Für Host-Gruppen-Folien holt er jede Minute die Gruppen mit ihren Hosts und den Zustand je Host (`hostgroup.get`, `host.get`, `trigger.get`), für Engpass-Folien je gewählter Auswahl CPU, Arbeitsspeicher und Plattenplatz aus den Vorlagen für Linux und Windows (`item.get`). Alle 15 Minuten und für Standort-Folien jede Minute lädt er die VPN-Tunnel der Firewalls mit ihrem Zustand (`item.get`) und das Host-Tag `standort` (`host.get`). Für die WLAN-Folie lädt der Server, solange eine sie zeigt, jede Minute Zustand und Geräte je Access Point aus der SNMP-Vorlage der Firewalls (`item.get`) und das Host-Tag `standort` der Firewalls (`host.get`). Für die Firewall-Folie lädt der Server, solange eine sie zeigt, jede Minute CPU, Speicher, Platte, Sitzungen, Laufzeit und HA aus der SNMP-Vorlage der Firewalls (`item.get`), das Host-Tag `standort` (`host.get`) und das schwerste Problem je Firewall (`trigger.get`). Für die WAN-Folie lädt der Server, solange eine sie zeigt, jede Minute die SD-WAN- und Schnittstellen-Werte der SNMP-Vorlage der Firewalls (`item.get`, höchstens 20.000) und das Host-Tag `standort` (`host.get`). Für Karten lädt der Server die Hosts (`host.get`, höchstens 5.000) und, solange eine Karte die Quelle zeigt, jede Minute den Zustand je Host (`trigger.get`). Für die Statistik lädt der Server alle 15 Minuten die Liste der Werte mit Zahlen (`item.get`, höchstens 5.000) und jede Minute den Verlauf der gewählten Werte (`history.get`, für 7 Tage `trend.get`). Die Player holen sie jede Minute über den Server, nie von Zabbix selbst.
- Solange Folien die Datenquelle zeigen, lässt sie sich nicht löschen. Erst die Folien aus den Playlists entfernen.
