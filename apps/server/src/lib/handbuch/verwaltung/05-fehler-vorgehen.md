---
id: fehler.vorgehen
titel: Fehlersuche: so gehst du vor
kurz: Vom Symptom zur Ursache in fünf Schritten – erst eingrenzen, dann ins Gerät schauen.
gruppe: Fehlersuche
seite: /bildschirme/flotte | Flotte öffnen
---
Die meisten Störungen sind schnell gefunden, wenn du in dieser Reihenfolge vorgehst.

## 1. Eingrenzen: einer oder viele?
- **Viele Bildschirme** gleichzeitig: eher Server, Netz, VPN, Spielplan-API oder eine Änderung an Inhalten. Schau in die [Übersicht](/) und ins [Protokoll](/verwaltung/protokoll).
- **Eine Gruppe:** eher Zeitplan, Ausnahme oder Playlist dieser Gruppe – siehe [Inhalt erscheint nicht](thema:fehler.inhalte).
- **Ein Bildschirm:** eher Gerät, Kabel, Netzwerkdose oder Display.

## 2. Soll und Ist vergleichen
1. **Großansicht → Vorschau** zeigt, was der Bildschirm laut Manifest zeigen **soll**.
2. **Screenshot** (Großansicht oder Diagnose) zeigt, was er **tatsächlich** zeigt.
- Soll falsch: Problem in Inhalten oder Zeitplan.
- Soll richtig, Ist falsch: Problem am Gerät oder im Abgleich.

## 3. Hinweise lesen
- Die Flotte nennt je Player Hinweise in Klartext. Was sie bedeuten: [Hinweise in Flotte und Diagnose](thema:fehler.hinweise).

## 4. In die Diagnose schauen
- „Auf einen Blick“ oben: Erreichbar, Anzeige, Inhalte, Netz.
- **Ereignisse** zeigen Neustarts, Abbrüche, Bildprüfung und Befehle mit Zeit – oft steht dort, was zuerst passiert ist.
- Siehe [Diagnose lesen](thema:bildschirme.diagnose).

## 5. Eingreifen – vom Kleinen zum Großen
1. **Seite neu laden** (Oberfläche startet neu, Gerät bleibt an).
2. **Player neu starten**.
3. **Logs der letzten Stunde anfordern** und lesen.
4. Vor Ort: Kabel, Strom, Netzwerkdose, Display-Eingang prüfen; [Geräte-Info](thema:bildschirme.geraete-info) mit `Strg+Alt+I`, als letzter Ausweg die [Notfall-Konsole](thema:bildschirme.notfall-konsole).
5. **Neu koppeln** oder **Gerät tauschen**, wenn Zertifikat oder Hardware das Problem sind.

> Was du am Gerät änderst, steht im Protokoll. Notiere dir bei längeren Störungen Zeitpunkt und Schritte – das hilft beim nächsten Mal.
