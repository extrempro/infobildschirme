---
id: vorlagen.zabbix
titel: Zabbix-Folien: Übersicht, Statistik, Karte, Netz
kurz: Folien mit Zahlen aus Zabbix – offene Probleme, der Verlauf einzelner Werte, eine eigene Karte, Host-Gruppen, Engpässe, Internet und WAN, Firewalls, WLAN, Standort-Verbindungen oder Netzwerk.
gruppe: Folien gestalten
---

Die Zabbix-Übersicht zeigt auf den Bildschirmen, wie es um die überwachten Systeme steht; die Zabbix-Statistik zeigt den Verlauf einzelner Werte, z. B. Last oder freien Speicher. Die Zahlen holt der Server jede Minute von Zabbix; die Bildschirme fragen Zabbix nie selbst.

## Voraussetzung

Im Bereich der Playlist gibt es eine Zabbix-Datenquelle. Die IT legt sie unter Verwaltung › Datenquellen an. Ohne sie fehlt die Vorlage im Menü.

## So geht's

1. In der Playlist „Folien hinzufügen“, dann **Vorlagen** wählen.
2. „Zabbix-Übersicht …“.
3. **Datenquelle** wählen. Es stehen nur Quellen des eigenen Bereichs zur Wahl.
4. Optional einen **eigenen Titel** eintragen, sonst steht der Name der Datenquelle oben.
5. „Hinzufügen“.

## Was die Folie zeigt

- Oben Titel und **Stand** – die Uhrzeit der Zahlen.
- Sechs Kacheln: offene Probleme je Schweregrad von **Katastrophe** bis **Nicht klassifiziert**, jeweils mit Zahl und Wort.
- Die Zahl der überwachten Hosts.
- Die wichtigsten offenen Probleme mit Schweregrad, Host und Dauer, z. B. `seit 3 Std. 10 Min.` – im Querformat 4, im Hochformat 6. Was nicht passt, steht als „und … weitere Probleme“ darunter.
- Ohne offene Probleme: „Keine offenen Probleme.“
- Gezählt wird, was auch Zabbix unter „Probleme“ zeigt: keine unterdrückten Probleme (Wartung) und keine Probleme von deaktivierten Triggern, Items oder Hosts.

## Zabbix-Statistik

1. In der Playlist „Folien hinzufügen“, dann **Vorlagen** und „Zabbix-Statistik …“.
2. **Datenquelle** und **Zeitraum** wählen: „Letzte 6 Stunden“, „Letzte 24 Stunden“ oder „Letzte 7 Tage“.
3. Unter **Werte** erst den **Host**, dann den **Wert** wählen und „Wert übernehmen“. Bis zu 4 Werte; mit dem Papierkorb nimmst du einen wieder heraus.
4. „Hinzufügen“.

Auf der Folie bekommt jeder Wert ein eigenes Feld: Name und Host, der letzte Wert groß, darunter Minimum und Maximum im Zeitraum und der Verlauf als Linie mit Uhrzeiten (bei 7 Tagen mit Wochentag).

Die Auswahl kommt aus einer Liste, die der Server alle 15 Minuten aus Zabbix lädt (nur Werte mit Zahlen). Steht dort „Für diese Datenquelle liegen noch keine Werte vor.“, ist die Liste noch nicht geladen – kurz warten.

## Zabbix-Karte

Eine eigene Karte, z. B. ein Netzplan oder ein Grundriss: Hosts aus Zabbix auf einem Bild aus den Medien oder auf einem Raster, mit Linien verbunden.

1. In der Playlist „Folien hinzufügen“, dann **Vorlagen** und „Zabbix-Karte …“.
2. **Datenquelle**, **Format** (Querformat oder Hochformat) und **Hintergrund** wählen. Als Hintergrund gehen fertige Bilder des Bereichs, die es im gewählten Format gibt; sonst „Kein Bild (Raster)“.
3. Unter **Host hinzufügen** den Host suchen und wählen, dann „Host übernehmen“. Bis zu 60 Hosts.
4. Hosts an ihren Platz bringen: anklicken und ziehen, oder mit `Tab` wählen und mit den Pfeiltasten verschieben (mit `Umschalt` in Schritten von 5 %). Genau geht es mit **Von links (%)** und **Von oben (%)**.
5. Für Linien den Host wählen, bei **Verbinden mit** den anderen Host wählen und „Verbindung anlegen“.
6. Optional eine **Beschriftung** je Host, sonst steht der Name aus Zabbix dort.
7. „Hinzufügen“.

Auf dem Bildschirm zeigt jeder Host seinen Zustand: ein Haken bei keinem Problem, bei Problemen ein Ausrufezeichen mit dem schwersten Schweregrad als Wort, z. B. **Hoch**. Linien zu Hosts mit Problemen sind gestrichelt. Unten steht die Zusammenfassung, z. B. „1 Host mit Problemen · 12 ohne Problem“.

## Zabbix-Host-Gruppen

Je Host-Gruppe aus Zabbix, wie es um ihre Hosts steht – ohne einzelne Hosts auszuwählen.

1. In der Playlist „Folien hinzufügen“, dann **Vorlagen** und „Zabbix-Host-Gruppen …“.
2. **Datenquelle** wählen.
3. Optional unter **Host-Gruppen** bis zu 20 Gruppen anhaken. Ohne Haken zeigt die Folie alle Gruppen mit überwachten Hosts.
4. Optional einen **eigenen Titel**, sonst steht „Host-Gruppen“ oben. „Hinzufügen“.

Je Gruppe eine Zeile: der Name, wie viele Hosts ohne Problem sind (z. B. `42 von 45 ohne Problem`) und rechts die Hosts nach ihrem schwersten Problem, z. B. „Katastrophe · 1, Hoch · 2“, oder **Kein Problem**. Gruppen mit Problemen stehen oben. Im Querformat passen 10 Gruppen auf die Folie, im Hochformat 14, weitere stehen als „+… weitere Gruppen“ darunter.

## Zabbix-Engpässe

Die Hosts, bei denen es eng wird, aus den Standard-Vorlagen von Zabbix für Linux und Windows („Linux by Zabbix agent“, „Windows by Zabbix agent“).

1. In der Playlist „Folien hinzufügen“, dann **Vorlagen** und „Zabbix-Engpässe …“.
2. **Datenquelle** wählen, optional **Host-Gruppen** anhaken (ohne Haken zählen alle Hosts) und einen **eigenen Titel**, sonst steht „Engpässe“ oben.
3. „Hinzufügen“.

Drei Listen mit je den fünf höchsten Werten: **CPU-Last**, **Arbeitsspeicher** und **Plattenplatz** (je Dateisystem, z. B. `Server B · /var`). Jeder Wert steht als Zahl und Balken; ab 80 % steht „hoch“ dabei, ab 90 % „kritisch“.

## Zabbix-WAN

Internet und WAN der Firewalls auf einen Blick, ohne dass du Werte auswählst. Die Zahlen kommen aus der SNMP-Vorlage der Firewalls in Zabbix: die SD-WAN-Prüfungen (Health Checks) und die Schnittstellen der Firewall.

1. In der Playlist „Folien hinzufügen“, dann **Vorlagen** und „Zabbix-WAN …“.
2. **Datenquelle** wählen, optional einen **eigenen Titel**, sonst steht „Internet und WAN“ oben.
3. „Hinzufügen“.

Auf der Folie stehen je Firewall zwei Spalten:

- **Leitungen**: jede Schnittstelle, die in einer SD-WAN-Prüfung vorkommt, mit **Oben** oder **Unten** und dem Verkehr ↓ und ↑, z. B. `412 Mbit/s · 41 %` mit Balken. Der Anteil bezieht sich auf die Geschwindigkeit der Schnittstelle. Hat die Schnittstelle in Zabbix eine Beschreibung, steht sie vor dem Namen.
- **Qualität (SD-WAN-Prüfungen)**: jede Prüfung mit Latenz, Jitter und Verlust der besten antwortenden Leitung und einem Urteil: **Gut**, **Erhöht** (ab 40 ms Latenz, 10 ms Jitter oder 1 % Verlust) oder **Keine Antwort**, wenn keine Leitung antwortet. Antworten nicht alle Leitungen, steht z. B. „1 von 2 Leitungen antworten“ dabei.

Unten steht die Zusammenfassung, z. B. „1 von 3 Leitungen unten · Qualität gut“. Hat die Datenquelle mehrere Firewalls, steht über jeder ihr Name und – wenn der Host in Zabbix das Tag `standort` hat – der Standort. Es passen zwei Firewalls auf die Folie, weitere stehen als „+… weitere Firewalls“ darunter.

## Zabbix-Firewalls

Der Zustand aller Firewalls auf einen Blick, ohne dass du Werte auswählst. Als Firewall zählt jeder Host mit der SNMP-Vorlage der Firewalls in Zabbix.

1. In der Playlist „Folien hinzufügen“, dann **Vorlagen** und „Zabbix-Firewalls …“.
2. **Datenquelle** wählen, optional einen **eigenen Titel**, sonst steht „Firewalls“ oben.
3. „Hinzufügen“.

Jede Firewall bekommt eine Karte:

- Name und – mit dem Host-Tag `standort` in Zabbix – der Standort, rechts das schwerste offene Problem als Wort, z. B. **Hoch**, oder **Kein Problem**.
- **CPU**, **Speicher** und **Platte** als Balken mit Zahl. Ab 80 % steht „hoch“ dabei, ab 90 % „kritisch“.
- Darunter, wie lange die Firewall läuft, die Hochverfügbarkeit (z. B. `HA aktiv-passiv · synchron` oder `1 von 2 nicht synchron`) und die Zahl der Sitzungen.
- Lief sie weniger als einen Tag, steht dort „Neu gestartet um … Uhr“.

Firewalls mit Problemen stehen vorn, dann die ohne Daten, dann die übrigen. Es passen vier Karten auf die Folie, weitere stehen als „+… weitere Firewalls“ darunter. Unten die Zusammenfassung, z. B. „5 Firewalls · 1 mit Problemen · 1 HA nicht synchron“.

## Zabbix-WLAN

Die Access Points aller Firewalls der Datenquelle auf einen Blick, ohne dass du Werte auswählst. Die Zahlen kommen vom WLAN-Controller der Firewalls über die SNMP-Vorlage der Firewalls in Zabbix.

1. In der Playlist „Folien hinzufügen“, dann **Vorlagen** und „Zabbix-WLAN …“.
2. **Datenquelle** wählen, optional einen **eigenen Titel**, sonst steht „WLAN“ oben.
3. „Hinzufügen“.

Auf der Folie:

- Oben drei Kacheln: **Access Points online**, z. B. `43 von 45` mit „2 Access Points unten“, **Verbundene Geräte** mit dem Schnitt je Access Point und **Datenverkehr** (↓ empfangen groß, ↑ gesendet darunter).
- Darunter eine Tabelle, eine Zeile je Standort: **Access Points** (online von allen), **Geräte**, **Verkehr ↓** und **Auffällig**. Der Standort kommt aus dem Host-Tag `standort` der Firewall, die den Access Point verwaltet; ohne Tag steht „Ohne Standort“.
- **Auffällig** nennt je Standort das Wichtigste, weitere als „+… weitere“: ein Access Point ist **unten**, **lädt Firmware**, oder CPU bzw. Speicher eines Access Points stehen bei 80 % und mehr („hoch“) oder 90 % und mehr („kritisch“), z. B. `AP 3.07 CPU 92 % · kritisch`. Ohne Auffälliges steht „–“.
- Standorte mit Auffälligem stehen oben. Im Querformat passen 7 Standorte auf die Folie, im Hochformat 12; im Hochformat steht „Auffällig“ in einer eigenen Zeile unter den Zahlen.

Bei wenigen Standorten (im Querformat bis 3, im Hochformat bis 4) nutzt die Folie den freien Platz:

- **Verbundene Geräte, 24 Std.** zeigt, wie viele Geräte über den Tag verbunden waren, mit der Skala links, dem **Höchstwert** mit Uhrzeit und rechts unten der Zahl von jetzt. Den Verlauf sammelt der Server bei jedem Abruf selbst (alle 5 Minuten ein Punkt). Nach dem Einrichten steht dort „Der Verlauf beginnt mit den nächsten Abrufen.“, bis 24 Stunden voll sind „Verlauf ab …“.
- **Meiste Geräte** nennt die fünf Access Points mit den meisten Geräten, mit Standort und Verkehr ↓.

Meldet ein Access Point an zwei Firewalls (z. B. im HA-Cluster), zählt er einmal – mit dem besseren Zustand. Erkannt wird er an seiner Seriennummer, nicht am Namen: Heißen Access Points an verschiedenen Standorten gleich (z. B. `AP01`), zählen sie getrennt, jeder an seinem Standort. Hat eine Firewall keine aktuellen Werte, zählen ihre Access Points als „ohne Daten“, nicht als unten.

## Zabbix-Standorte

Die Verbindungen zwischen den Standorten über die VPN-Tunnel der Firewalls, je Paar von Standorten. Die Werte kommen aus der SNMP-Vorlage der Firewalls in Zabbix. Den Standort einer Firewall nennt ihr Host-Tag `standort` in Zabbix.

1. In der Playlist „Folien hinzufügen“, dann **Vorlagen** und „Zabbix-Standorte …“.
2. **Datenquelle** wählen.
3. Unter **Tunnel und Ziel-Standort** steht jeder Tunnel mit seiner Firewall. Bei **Führt zu** steht „Automatisch: …“ mit dem Standort, dessen Name im Tunnelnamen vorkommt (Groß- und Kleinschreibung, Leerzeichen, `-`, `_` und `.` zählen nicht). Steht dort „Automatisch: nicht erkannt“, wähle den Standort von Hand. Tunnel ohne festes Ziel, z. B. für VPN-Clients, setzt du auf „Nicht zeigen“.
4. Optional einen **eigenen Titel**, sonst steht „Standort-Verbindungen“ oben. „Hinzufügen“.

Auf der Folie steht je Paar eine Zeile, z. B. „Standort A ↔ Standort B“ – beide Enden einer Verbindung zählen zusammen. Rechts der Zustand: **Unten** (kein Tunnel oben), **Eingeschränkt** (einer von mehreren unten), **Keine Daten** oder **Oben**, darunter z. B. `1 von 2 Tunneln oben`. Ausfälle stehen oben. Im Querformat passen 12 Verbindungen auf die Folie, im Hochformat 16. Tunnel ohne Ziel nennt die Zusammenfassung, z. B. „· 2 Tunnel ohne Zuordnung“.

Bei bis zu 4 Verbindungen bekommt jede eine eigene Karte mit den letzten 7 Tagen:

- **Unterbrechungen, 7 Tage**: ein Band mit einem Abschnitt je Stunde, grün für oben, braun für eingeschränkt (ein Tunnel war unten), rot für unten (alle Tunnel waren unten). Eine feine Lücke markiert Mitternacht, darunter stehen die Wochentage, ganz rechts „Heute“. Darüber die Zahl, z. B. `1 · 14 Min.`, ohne Ausfall „keine“. Je Stunde zählt der längste Ausfall eines Tunnels. Die Werte kommen aus dem Verlauf von Zabbix (Trends), die laufende Stunde aus den letzten Werten.
- **Datenverkehr, 7 Tage**: empfangen (↓, Linie) und gesendet (↑, gestrichelt) mit Skala, darüber die Werte von jetzt. Zabbix misst den Verkehr nicht je Tunnel, sondern an der Schnittstelle des Tunnels auf der Firewall. Die Folie nimmt die Schnittstelle, die so heißt wie der Tunnel (oder mit der der Tunnelname beginnt), und zählt nur eine Seite der Verbindung, damit nichts doppelt zählt. Passt kein Name, fehlt der Verkehr und die Karte zeigt nur die Unterbrechungen.
- Unten erklärt eine Legende Farben und Linien.

Ab 5 Verbindungen bleibt es bei der Liste. Solange der Server älter als 0.133.0 ist, zeigen die Karten wie bisher die letzten 24 Stunden („Unterbrechungen, 24 Std.“).

## Zabbix-Netzwerk

Switche und Router auf einen Blick: wie viele erreichbar sind, je Standort der höchste Uplink, die am stärksten ausgelasteten Ports und Ports mit Fehlern. Die Werte kommen aus den Standard-Vorlagen für Netzwerkgeräte in Zabbix (Ports über SNMP, Erreichbarkeit über Ping und SNMP). Den Standort eines Geräts nennt sein Host-Tag `standort`.

1. In der Playlist „Folien hinzufügen“, dann **Vorlagen** und „Zabbix-Netzwerk …“.
2. **Datenquelle** wählen.
3. Unter **Host-Gruppen** die Gruppen mit euren Switchen und Routern anhaken. Ohne Auswahl zählen alle Hosts der Datenquelle – das ist selten gewollt.
4. Optional einen **eigenen Titel**, sonst steht „Netzwerk“ oben. „Hinzufügen“.

Auf der Folie:

- Oben vier Kacheln: **Geräte erreichbar** (z. B. `39 von 40`, darunter „1 Gerät nicht erreichbar“), **Höchster Uplink** mit Gerät und Port, **Ports mit Fehlern** (beim letzten Abruf) und **Ports in Betrieb**.
- **Je Standort**: Geräte erreichbar, was nicht erreichbar ist, und der höchste Uplink mit Auslastung und Geschwindigkeit. Ohne Uplink steht „–“. Im Querformat passen 6 Standorte auf die Folie, im Hochformat 8.
- **Am stärksten ausgelastet**: die fünf Ports mit der höchsten Auslastung. Darunter die Ports mit Fehlern, z. B. „Fehler: Switch A Port 3, Port 7“, oder „Keine Port-Fehler“.
- Ab 80 % steht „hoch“, ab 90 % „kritisch“ neben der Zahl.

Ein **Uplink** ist ein Port, dessen Beschreibung in Zabbix mit „Uplink“ beginnt (Groß- und Kleinschreibung egal), z. B. `Uplink Core 1`. Die Beschreibung ist der Port-Alias am Switch; Zabbix übernimmt ihn als Tag `description`. Die **Auslastung** ist die höhere Richtung (empfangen oder gesendet) im Verhältnis zur Geschwindigkeit des Ports.

## Gut zu wissen

- Unten rechts füllt sich ein Kreis bis zur nächsten Folie (wie der Seitenkreis im Monatsspielplan). Läuft in der Playlist nur diese eine Folie, gibt es keinen Kreis.
- Sind die Zahlen älter als 5 Minuten, steht darüber, woran es liegt: „Zahlen von … Uhr – keine neuen Daten vom Server.“, wenn der Bildschirm den Server nicht erreicht (dann hilft die IT mit der Geräte-Info), oder „Zahlen von … Uhr – Zabbix ist gerade nicht erreichbar.“, wenn der Server antwortet, von Zabbix aber nichts Neues bekommt. Der Bildschirm zeigt weiter den letzten Stand, auch nach einem Neustart ohne Netz.
- Gab es noch nie Zahlen, steht dort „Noch keine Zahlen von Zabbix.“
- Die Vorschau der Playlist zeigt die echten Zahlen der Datenquelle.
- Gibt es einen Wert in Zabbix nicht mehr, steht im Feld „Wert fehlt“; beim Bearbeiten heißt er „Wert gibt es in Zabbix nicht mehr“ und lässt sich entfernen.
- Hosts, die es in Zabbix nicht mehr gibt, stehen im Editor mit „gibt es in Zabbix nicht mehr“ und auf dem Bildschirm mit „Fehlt in Zabbix“. Entferne sie oder setze einen anderen Host.
- Die Positionen gelten für das Format der Karte. Läuft die Folie auf einem Bildschirm im anderen Format, steht die Karte verkleinert in der Mitte.
- Meldet Zabbix keine Firewall mit SD-WAN-Prüfungen, steht auf der WAN-Folie „Zabbix meldet keine Firewall mit SD-WAN-Prüfungen.“ Prüfe dann, ob die Firewalls die SNMP-Vorlage der Firewalls haben und SD-WAN eingerichtet ist.
- Den Verlauf der WLAN-Geräte sammelt der Server erst, seit die Folie existiert; nach einem Wechsel der Datenquelle beginnt er neu.
- Werte, die älter als 15 Minuten sind, zeigen WAN-, Firewall- und WLAN-Folie als „Keine Daten“ bzw. „ohne Daten“ statt als alten Stand.
- Die Liste der Host-Gruppen lädt der Server alle 15 Minuten aus Zabbix. Steht dort „Für diese Datenquelle liegen noch keine Host-Gruppen vor.“, kurz warten. Gibt es eine gewählte Gruppe nicht mehr, steht sie im Editor als „Gruppe gibt es in Zabbix nicht mehr“; nimm den Haken heraus.
- Steht ein Standort der Netzwerk-Folie ohne Uplink da, hat dort kein Port eine Beschreibung, die mit „Uplink“ beginnt – oder Zabbix kennt die Geschwindigkeit des Ports nicht. Die Beschreibung stellst du am Switch ein; Zabbix übernimmt sie beim nächsten Erkennen der Ports (meist binnen einer Stunde).
- Steht auf der Netzwerk-Folie „Zabbix meldet keine Hosts in den gewählten Gruppen.“, sind die Gruppen leer oder der Zabbix-Benutzer der Datenquelle darf sie nicht lesen.
- Fehlen auf der Standorte-Folie die Unterbrechungen, darf der Zabbix-Benutzer der Datenquelle den Verlauf (Trends) nicht lesen oder die Tunnel haben keinen. Die Folie zeigt dann die Liste wie bisher.
- Die Liste der Tunnel für die Zuordnung lädt der Server alle 15 Minuten aus Zabbix. Neue Tunnel erscheinen dort danach; auf der Folie zählen sie sofort mit, wenn ihr Name den Standort nennt.
- Steht auf der Firewall-Folie „Zabbix meldet keine Firewall mit SNMP-Werten.“, hat in der Datenquelle kein Host die SNMP-Vorlage der Firewalls.
- Eine Datenquelle, die auf einer Folie läuft, lässt sich nicht löschen. Unter Verwaltung › Datenquellen steht bei „Genutzt in“, welche Playlists sie zeigen.
