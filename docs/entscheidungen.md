# Technische Entscheidungen

Kurze Begründungen für Entscheidungen, die die Spec offen lässt. Neueste oben.

## 2026-12 – Bau aus der Verwaltung (0.84.0)

- Anlass: Update und Stick sollten nicht mehr auf einem eigenen Rechner mit `build.sh` entstehen; dabei war es schon vorgekommen, dass ein älterer Agent unter einer neueren Image-Version gebaut wurde.
- **Eigener Container, nicht im Server:** mkosi braucht Root-Rechte; im Web-Server wäre jede Lücke ein Root-Zugang. Der Bau-Dienst holt Aufträge per Token ab und nimmt nichts an.
- **Gleicher Docker-Host** (Entscheidung der Person), Ergebnisse über ein gemeinsames Volume statt großer Uploads.
- **Quellstand im Image des Bau-Dienstes:** Er baut nur seine eigene Version – Version und Inhalt passen immer zusammen.
- **Stick 24 Stunden** (Entscheidung der Person), Download nur mit frischer Anmeldung, protokolliert; Einstellungen mit Schlüsseln bleiben außerhalb der Verwaltung.
- **Auf Knopfdruck** (Entscheidung der Person), kein automatischer Bau bei neuer Server-Version.

## 2026-12 – Gruppensuche im Verzeichnis, delegiert (0.78.0)

- Anlass: Kennungen von SSO-Gruppen von Hand zu kopieren ist fehleranfällig; die Person wünschte eine Suche. Bisher galt: keine API des Identity Providers (Gruppen nur aus dem ID-Token). Abgestimmt: Variante A von drei (A delegiert, B Anwendungsberechtigung, C nur aus Anmeldungen gelernte Gruppen).
- **Delegiert statt Anwendungsberechtigung:** Der Server bekommt kein dauerhaftes Recht und kein zusätzliches Geheimnis; gesucht wird mit den Rechten der IT-Person, nur wenn sie es anstößt. `GroupMember.Read.All` (delegiert, Admin-Zustimmung) reicht für Name und Beschreibung von Gruppen.
- **Eigener, kurzer Anmeldeschritt** statt den Scope bei jeder Anmeldung anzufordern: Sonst bräuchten alle Konten die Zustimmung, und jedes Token trüge das Recht. Dieselbe Weiterleitungsadresse wie die Anmeldung (nichts Neues beim Identity Provider einzutragen); der Vorgang trägt seinen Zweck.
- **Nur im Arbeitsspeicher, an die Sitzung gebunden, höchstens 1 Stunde**, `sub` muss zum Konto passen: Ein Neustart oder Abmelden beendet die Verbindung; nichts davon liegt in Datenbank oder Sicherung.
- Die Anmeldung und die Rechte hängen weiter nur am ID-Token; die Suche ist eine Eingabehilfe.

## 2026-12 – Spielstätten im Dialog, nach Haus gruppiert (0.77.0)

- Anlass: Die Spielstätten der API (über 20, viele „Haus, Raum“) standen als lange Liste mitten in den Einstellungen; die Seite wirkte unruhig (mit der Person abgestimmt, Mockup).
- **Dialog statt Liste auf der Seite:** Auf der Seite bleibt nur, was gewählt ist; die Auswahl selbst braucht Platz und Suche, die ein Dialog bietet. Die Auswahl steht in versteckten Feldern des Formulars – Speichern, Fehlermeldungen und „Seite verlassen?“ funktionieren unverändert.
- **Gruppe aus dem Namen** (Text vor dem ersten Komma, ab zwei Räumen) statt einer eigenen Pflege von Häusern: Die API liefert keine Häuser; eine weitere Tabelle hätte gepflegt werden müssen. Bindestriche trennen bewusst nicht (sie stehen auch in Eigennamen).
- **Sparten als Pillen** ohne Dialog: Es sind wenige; native Kästchen in Pillen-Form gehen ohne Skript und per Tastatur.
- Die gleiche Liste bei Zeitplan-Einträgen und Abschaltzeit (`OrteWahl`) bleibt vorerst; sie kann später dieselbe Komponente bekommen.

## 2026-12 – Hinweise vom Personal (0.76.0)

- Anlass: Das Personal vor Ort soll auf Bildschirmen im Vorderhaus eigene Textfolien zeigen können, dazwischen laufen die Folien des Marketings. Abgestimmt: Text + Symbol, ohne Freigabe, über die Playlist.
- **Über die Playlist statt eigener Zone oder eigenem Zeitplan:** Die Redaktion bestimmt mit der Freigabe einer Playlist, wo Hinweise laufen können; Zeitplan, Bildschirme und Reihenfolge bleiben bei ihr. Neue Hinweise kommen ans Ende.
- **Als Vorlage „Hinweis“ mit festen Feldern** statt freier Seite: Das Personal kann nichts gestalten, die Gestaltungsregeln (Sicherheitsrand, Mindestschrift, Titel abstufen, kein Text auf Bildern) gelten von selbst. Symbole aus dem Satz der Wegweiser (gleiche Bedeutung = gleiches Zeichen); ein Symbol „Einlass“ gibt es dort nicht.
- **„Gilt bis“ ist Pflicht** und wird im Player geprüft (Datum des Bildschirms): Kein vergessener Hinweis läuft ewig, und das gilt auch offline. Der Eintrag bleibt in der Liste stehen (als „abgelaufen“), damit er wiederverwendet oder bewusst gelöscht wird.
- **Ohne Freigabe:** Hinweise sind kurz, auf eigene Playlists begrenzt und im Protokoll (wer, was, vorher/nachher); eine Freigabe würde die Zeitnähe kosten, um die es geht.
- **Eigener Datenbank-Kontext** (`app.hinweis_bereiche`) wie bei „Wegweiser schalten“: Die Rolle sieht nur freigegebene Playlists und schreibt nur Hinweis-Folien. Weil sie Positionen anderer Folien nicht ändern darf, schließt eine Funktion mit Eigentümerrechten nach dem Löschen nur die Lücke.

## 2026-12 – In anderen Bereich kopieren und verschieben (0.75.0)

- Anlass: Inhalte im falschen Bereich angelegt oder in einem zweiten Bereich gebraucht. Abgestimmt: nur die IT, kein echtes Teilen.
- **Kopieren statt Teilen:** Ein Objekt gehört genau einem Bereich; daran hängen RLS, Rechte und Protokoll. Ein geteiltes Objekt könnte die Redaktion des einen Bereichs für den anderen ändern oder löschen. Die Kopie ist unabhängig; weil Dateien nach Inhalt gespeichert sind, kostet sie keinen Speicher.
- **Tiefe Kopie:** Eine Playlist nimmt Folien, Medien und Seiten mit, eine Seite ihre Medien; jedes Medium wird je Vorgang nur einmal kopiert. Wegweiser ohne Abweichungen je Bildschirm (die gehören zu Bildschirmen des alten Bereichs).
- **Verschieben = Kopie + Original entfernen** statt `bereich_id` umzuschreiben: Die zusammengesetzten Fremdschlüssel (id, bereich_id) lassen kein Umschreiben ohne Zwischenzustände zu, und was das Original noch nutzt, bliebe sonst halb im alten Bereich. Folge: neue ID und neues Kürzel.
- **Gesperrt, solange benutzt:** Verschieben nur, wenn im alten Bereich nichts mehr auf das Objekt verweist; die Karte sagt, was im Weg steht, statt still etwas abzuhängen.
- Kopiert wird spaltenweise über den Datenbank-Katalog (ohne Identitäts- und berechnete Spalten), damit neue Spalten künftig automatisch mitkommen; Tabellen nur aus einer festen Liste.

## 2026-12 – Rolle „Wegweiser schalten“ (0.74.0)

- Anlass: Wer vor Ort Garderobe, Bar oder Aufzug an- und ausschaltet (auch nach Zeitplan), soll keine Inhalte, Bildschirme oder Abschaltzeiten ändern können (mit der Person abgestimmt: „inkl. Zeitschalten“).
- **Was zum Schalten gehört:** Symbol von Hand für alle Bildschirme und für einen Bildschirm (Abweichung), „angleichen“, Zeitpläne „zu festen Zeiten“ und „um Vorstellungen herum“ anlegen und entfernen. **Nicht:** Wegweiser anlegen, Aufbau (Ebenen, Symbole), Abschaltzeit, Zuordnung zu Bildschirmen, Löschen.
- **Eigener Datenbank-Kontext** (`app.schalt_bereiche`) statt des Bereichs in `app.bereiche`: Sonst hätte die Rolle über die Richtlinien aller übrigen Tabellen (Medien, Playlists, Zeitpläne, Bildschirme …) Zugriff auf den Bereich, und die Grenze stünde nur im Server-Code. Neue Richtlinien geben genau das frei, was zum Schalten nötig ist; ein Trigger lässt am Symbol ohne Redaktionsrecht nur `hand` und `geschaltet_am` ändern (Spaltenrechte gelten für die ganze Datenbankrolle, nicht je Richtlinie).
- Bildschirme sieht die Rolle nur, soweit sie einen Wegweiser zeigen (für „Gilt für“ und die Liste); Gruppen, Zeitpläne und Inhalte gar nicht.
- **Nur Wegweiser im Menü** bei dieser Rolle allein; die Übersicht leitet zur Liste, damit niemand auf einer leeren Startseite landet. Zusammen mit anderen Rollen erscheinen die Wegweiser wie bisher unter Inhalte.
- Ist im Kopf ein Bereich gewählt, gelten nur dessen Rechte; die Schalt-Bereiche erscheinen bei „Alle“.

## 2026-12 – Gruppen ohne Anzeigegruppen, Spielstätten an Folie und Eintrag (0.73.0)

- Anlass: Die Anzeigegruppen der Spielplan-API stammen aus einem Altsystem und haben mit der Aufteilung der Bildschirme im Haus nichts zu tun (mit der Person abgestimmt). Sie entschieden bisher, welche Termine eine Gruppe zeigt und welche Vorstellungen einschalten – unsichtbar für die Redaktion.
- **Was eine Folie zeigt, steht an der Folie:** Fokus, Auswahl und Monatsspielplan wählen Spielstätten (Auswahl und Monat auch Sparten); keine gewählt = alle. Die Spielstätte ist der Ort der Vorstellung, nicht der des Bildschirms – der Standort eines Bildschirms steuert nichts automatisch (abgestimmt: „per Hand bestimmen“).
- **Was einschaltet, steht am Eintrag:** „Bei Vorstellung“ und „Bei Vorstellungen an“ (Gruppe, eigene Zeit eines Wegweisers) nennen ihre Spielstätten; hier heißt leer **keine**, deshalb ist mindestens eine Pflicht. Unterschiedliche Vorgaben (leer = alle an der Folie, leer = keine beim Einschalten) sind Absicht: Eine Folie ohne Filter ist harmlos, ein Bildschirm, der bei jeder Vorstellung im Haus angeht, nicht.
- **Übernahme statt Neuanfang:** Die Migration setzt je Gruppe die Spielstätten, die sie über ihre Anzeigegruppen gezeigt hat, an ihre Einträge und die verlängerte Abschaltzeit, an Wegweiser mit eigener Zeit die ihrer Bildschirme, an Spielplan-Folien ohne eigene Auswahl die Vereinigung über die Gruppen, in denen ihre Playlist läuft. Diese Folien tragen „Bitte prüfen“, bis jemand sie speichert – die Vereinigung kann weiter sein als vorher je Gruppe.
- **Ältere Player:** Die Manifeste sind streng; neue Felder (`spielstaetten`, `sparten`, Spielstätte je Vorstellung) bekommen nur Player ab 0.73.0 (`AB_VERSION.spielstaetten`). Ältere bekommen Folien ohne Filter und die Vorstellungen aller gewählten Spielstätten zusammen – sie zeigen also eher zu viel als zu wenig.
- **Schnappschuss:** Der Server legt nur die Termine ins Manifest, die eine Folie des Bildschirms zeigen kann (Vereinigung der Filter), damit Bildschirme mit wenigen Spielstätten keine fremden Termine laden.
- **Terminarten ausblenden** (abgestimmt: „mit einbauen“): An Stelle der Anzeigegruppen, die bisher nebenbei Termine versteckt haben, die nie erscheinen dürfen (z. B. geschlossene Veranstaltungen). Ausgeblendete Termine übernimmt der Abruf gar nicht, damit sie nirgends auftauchen (Folien, Einschalten, Vorschau, Kampagnen-Leiste). Die Darstellung je Terminart (normal, hervorgehoben, Hinweis) aus Spec 8.1 bleibt offen.
- **Seite je Gruppe** statt Tabelle mit Häkchen: Was zu einer Gruppe gehört, steht an einem Ort; was andere Stellen festlegen (Ausnahmen, Kampagnen, Mitnutzung), nur lesend mit dem Hinweis, wo man es ändert. Löschen nur ohne Bildschirme, wie bisher.
- Die Spalte `gruppen.anzeigegruppen` und das Feld je Termin bleiben vorerst (Rückweg, Abdeckung der API), werden aber nirgends mehr ausgewertet.

## 2026-12 – Bereiche selbst anlegen, Mitnutzung (0.61.0)

- **Funktionen als Liste am Bereich** (`bereiche.funktionen`), nicht als feste Kürzel im Code: Die bisherige Regel „Kampagnen nur im Bereich Öffentlich“ wird zur Funktion „Kampagnen“, die die Migration diesem Bereich gibt. Medien und Playlists sind keine Funktion – ohne sie geht nichts.
- **Abschalten löscht nichts**, sondern lässt aus dem Manifest weg: Ein versehentliches Abschalten ist so ohne Verlust rückgängig zu machen; die Rückfrage nennt, was gerade läuft.
- **Archivieren statt Löschen** als Normalfall: Inhalte, Protokoll und Rollen hängen am Bereich. Löschen nur für archivierte, nie benutzte Bereiche (z. B. vertippt); Protokolleinträge zur Bereichsverwaltung tragen deshalb keinen Bereich. Archivieren nur ohne Bildschirme, damit kein Bildschirm ohne Rechte-Bereich dasteht.
- **Kein Farbschema je Bereich** (abgestimmt): Darstellung bleibt eine für alle.
- **Mitnutzung statt geteilter Bildschirme:** Ein Bildschirm gehört genau einem Bereich (Rechte, Notfall, Abschaltzeit bleiben eindeutig). Andere Bereiche bekommen nur Sendezeit: eine Playlist im Zeitfenster, jede n-te Folie – wie bei Kampagnen, damit der eigene Inhalt nicht verdrängt wird. Die IT gibt frei (eigene Tabelle mit RLS: IT schreibt, der Gast sieht nur seine Einträge); der Gast sieht nur den Namen des Bildschirms über eine eigene Funktion, nicht den Bildschirm selbst.
- **Mischen im Player**, nicht im Server: Der Server schickt die Gast-Playlist und das Fenster, der Player mischt minutengenau – so wechselt der Bildschirm auch offline pünktlich, und das Manifest ändert sich nicht zu jedem Fensterbeginn. Jede Gast-Folie kommt einmal je Durchlauf (die eigenen Folien wiederholen sich dafür, höchstens 50 Runden).

## 2026-12 – Logo größer und ohne Rand (0.59.0)

- **Rand abschneiden beim Umrechnen** statt einer Größen-Einstellung: Logos kamen oft mit viel transparentem Rand und wirkten dadurch noch kleiner. Abgeschnitten wird, was dieselbe Farbe wie die Ecke hat (sharp `trim`); ein Bild ohne Rand bleibt unverändert. SVG wird dafür in doppelter Größe gezeichnet, damit es nach dem Abschneiden scharf bleibt.
- **100 px statt 68 px** (bezogen auf 1.080 px), etwa das 1,6-Fache der Kopfschrift wie auf den gedruckten Schildern. Die Mindesthöhe des Kopfes ohne Logo bleibt, damit Termine und Besetzung nicht ohne Not Platz verlieren.
- Das vorhandene Logo wird per Migration einmal neu umgerechnet; bis der Worker fertig ist (Sekunden), zeigen die Bildschirme das Logo des Geräts.

## 2026-12 – Abschaltzeit am Wegweiser, Aufbau wie die Schilder (0.58.0)

- **Abschaltzeit am Wegweiser**, nicht je Bildschirm: Die Bildschirme eines Wegweisers hängen im selben Bereich des Hauses und haben dieselben Öffnungszeiten. Drei Möglichkeiten statt „Felder leer“: wie die Gruppe, eigene Zeit, keine. Je Bildschirm lässt sich später als Abweichung ergänzen.
- **„Keine Abschaltzeit“ auch bei der Gruppe ausdrücklich** als Auswahl statt zwei leerer Felder (die alte Bedienung war nicht auffindbar); das Formular schickt `modus`, leere Felder ohne `modus` gelten weiter als „keine“.
- **„Immer an“ nur mit Hinweis**, nicht gesperrt: Strom, Lebensdauer, Einbrennen bei festen Bildern sind abzuwägen, aber Sache des Hauses.
- **Aufbau wie die Schilder im Haus** (Vorlage der Fachabteilung): gerahmte Kästen je Ebene, „L“/„R“ statt Pfeilen, Titel zweisprachig in einer Zeile, Logo in der Kopfzeile, Linien-Piktogramme. Die Daten bleiben gleich (links/Mitte/rechts), nur die Darstellung ändert sich.

## 2026-12 – Wegweiser (0.57.0)

- **Eigene Ansicht in den bestehenden Bereichen**, kein neuer Rechte-Bereich (abgestimmt): Wer Inhalte des Bereichs pflegt, schaltet die Symbole; welcher Bildschirm einen Wegweiser zeigt, legt die Verwaltung fest (wie Gruppe und Montage).
- **Dauerhaft statt der Playlists**, ohne Folienwechsel (abgestimmt); Notfall und Abschaltzeit bleiben vorn. Sonder-Einträge und Ausnahmen der Gruppe wirken auf einen Bildschirm mit Wegweiser nicht – er ist bewusst aus dem Programm genommen.
- **Vorrang beim Schalten:** Abweichung des Bildschirms > Schaltung von Hand > Zeitplan > an. Von Hand gilt, „bis jemand zurückschaltet“ (abgestimmt), nicht bis zum nächsten Zeitfenster – so bleibt eine gesperrte Garderobe sicher zu.
- **Vorstellungen als Zeitfenster vom Server:** Der Player kennt die Spielstätten-Regeln nicht, sondern bekommt fertige Fenster (höchstens 150 je Symbol, 30 Tage). Feste Zeiten rechnet er selbst; beides offline. Die Regeln liegen dafür im Manifest-Paket, damit Server (Anzeige „jetzt an/aus“) und Player gleich rechnen.
- **Aus = blass und durchgestrichen** (abgestimmt) statt ausgeblendet: Besucher sehen, dass es die Garderobe gibt, sie aber gerade zu ist; der rote Strich trägt die Information nicht allein (blass + Strich + Name „geschlossen“).
- **Piktogramme selbst gezeichnet** (einfache Linien, ohne Fremdbibliothek), damit keine Abhängigkeit und keine Lizenzfrage entsteht; austauschbar, falls das Haus eigene Piktogramme hat.
- Unter **Inhalte** (nicht Bildschirme) wie im Mockup die Schaltseite, weil die Redaktion schaltet; die Zuordnung zum Bildschirm steht auf dessen Seite.

## 2026-12 – Bedienregeln, Struktur, Aufräumen der Fokus-Folien (0.56.0)

- **„Neu in der API“ entfällt** auf der Übersicht: Der Hinweis rief dazu auf, für jede neue Produktion von Hand eine Fokus-Folie anzulegen; das deckt die „Automatische Auswahl“ ab, die neue Produktionen selbst aufnimmt und gespielte fallen lässt. Nach dem ersten Abruf der API waren zudem alle Produktionen eine Woche lang „neu“.
- **Einzelne Fokus-Folien werden aufgeräumt**, nicht angelegt: Hat die Produktion 14 Tage lang keine kommenden Termine (oder ist sie nicht mehr in der API), entfernt ein nächtlicher Auftrag die Folie. 14 Tage, damit eine Wiederaufnahme oder späte Termine nicht überraschen; die Playlist nennt das Datum vorher. Folien mit „ohne Termine zeigen“ bleiben (Ankündigung vor den Terminen). Der Zeitpunkt steht an der Folie (`ohne_termine_seit`), weil vergangene Termine nicht in der Datenbank bleiben.
- **Schutz vor dem Verlassen automatisch für alle POST-Formulare im Hauptbereich** statt einzeln je Formular: Stand der Felder beim ersten Fokus, verglichen beim Verlassen. Nach dem Absenden ist die Weiterleitung frei; schlägt das Speichern fehl, fragt das Verlassen wieder. „Abbrechen“/„Verwerfen“ per `data-verwerfen`.
- **Ganze Zeile per Klick-Weiterleitung**, nicht per über die Zeile gezogenem Link: So bleibt Text markierbar, und Knöpfe in der Zeile bleiben eigene Ziele.
- **Verwaltung mit gruppierter Seitenleiste** (10 Unterpunkte passten nicht in eine Zeile); Inhalt bis 1.400 px. Koppeln gehört zur Flotte (IT-Aufgabe, ein neuer Player erscheint dort zuerst).
- **Updates:** Hochladen als aufklappende Fläche, Rollout-Karte vorne, Ring ändern als Sammelaktion – nach Mockup abgestimmt.

## 2026-12 – Seiten-Editor in einem Schritt mit Live-Vorschau (0.55.0)

- **Kein eigener erster Schritt:** Das Raster stand vorher auf „Neue Seite“ und im Editor noch einmal. Jetzt gibt es einen Editor für neue und gespeicherte Seiten; eine neue Seite entsteht erst mit „Seite anlegen“, verlassene Entwürfe hinterlassen nichts.
- **Live-Vorschau des Entwurfs statt nur des gespeicherten Stands** (die Entscheidung aus 0.54.0 wird damit zurückgenommen): Der Entwurf wird mit demselben Schema und denselben Rechten geprüft wie beim Speichern, also gibt es keine zweite Prüflogik. Entwürfe liegen **nur im Speicher des Server-Prozesses** (je Person, 30 Minuten, höchstens 500), nicht in der Datenbank und nicht im Protokoll: sie sind kurzlebig und sollen nichts auslösen (kein Manifest, keine Benachrichtigung). Bei mehreren Server-Instanzen hinter einem Load Balancer bräuchte es Sticky Sessions – heute läuft eine Instanz.
- **Nicht gefüllte Zonen als „noch leer“:** Sonst bliebe die Vorschau bei jeder neuen Zone leer, bis alles ausgefüllt ist.
- **Vorschau rechts und mitlaufend (Variante B)**, auf schmalen Bildschirmen über dem Formular; Quer/Hochkant umschaltbar in voller Größe statt zwei kleiner Bilder.
- Die Vorschau lädt neu über die Statusabfrage der Player-Oberfläche (alle 2 s); kein eigener Nachrichtenkanal in den Player.

## 2026-12 – Seiten (0.54.0)

- **Eigene Sammlung je Bereich** (abgestimmt), nicht als Folie innerhalb einer Playlist: Eine Seite (z. B. „Garderobe“) läuft in mehreren Playlists, Änderungen wirken überall. In Playlists steht sie wie ein Medium; die Dauer gehört zur Seite.
- **Fünf feste Raster** statt frei gezogener Zonen: bedienbar ohne Maus und Ziehen (WCAG 2.5.7), passt quer und hochkant ohne zweite Gestaltung (hochkant stehen die Zonen untereinander), und die Größen der Zonen sind bekannt – der Server wählt danach die Fassung eines Mediums. Die Fußleiste ist eine eigene Zonenart mit nur kleinen Inhalten, damit nichts Großes gequetscht wird.
- **Bausteine rechnet der Player**, nicht der Server: Termine, Heute und Woche ändern sich mit der Uhrzeit und müssen offline weiterlaufen (Grundsatz „Offline zuerst“). Nur die **nächste Premiere** wählt der Server je Bildschirm (Anzeigegruppen, Sparte), weil sie weiter als die 30 Tage des Schnappschusses liegen kann; ihre Termine kommen dafür ins Manifest.
- **Premiere zählt Tage, keine Sekunden:** keine Bewegung außer dem Folienwechsel (Design-Bausteine).
- **Vorschau nur des gespeicherten Stands:** Die Vorschau baut das echte Manifest; ungespeicherte Formularwerte müssten dafür ein zweites Mal geprüft und gebaut werden. Der Editor sagt das über der Vorschau.
- **„Seite hinzufügen“ als Auswahlfeld auf der Playlist-Seite**, kein Dialog: wie „Folie hinzufügen“ für Medien, einfacher und ohne Fokusfalle.
- **„Heute im Spielplan“ wird umgewandelt, nicht gelöscht:** Die Migration macht jede solche Folie zu einer Seite (*Vollbild*, Baustein *Heute*, gleiche Spielstätte, Dauer und Leer-Verhalten) an derselben Stelle der Playlist. Player vor 0.54.0 bekommen eine reine Heute-Seite weiter als die alte Vorlage, damit Bildschirme bis zum Update nichts verlieren; andere Seiten lassen sie aus (Flotte zeigt den Versionshinweis).
- **Gespeichert wird nur, was der Baustein braucht** (z. B. bei *Woche* nur die Woche): Das JSON bleibt klein, und ein Wechsel des Bausteins hinterlässt keine verwaisten Filter.

## 2026-12 – Layout der Gruppe entfällt (0.53.0)

- **Zonen gehören zur Folie, nicht zur Gruppe** (abgestimmt): Das Layout der Gruppe wirkte auf alle Folien. Vorlagen aus der API (Fokus, Monatsspielplan …) bringen aber eigenen Kopf, Fuß, Adresse und QR-Code mit; in einer Zone wurden sie nur kleiner, Teile standen doppelt (dafür gab es eine Ausnahme für die Adresse). Künftig gestaltet die Redaktion Zonen auf einer eigenen Folienart „Seite“ (eigene Sammlung, wie Medien in Playlists nutzbar); alles andere läuft im Vollbild.
- **Jetzt schon entfernt** (Wunsch des Auftraggebers), nicht erst mit den Seiten: Bis dahin zeigen Gruppen mit Seiten- oder Fußleiste Vollbild.
- **Manifest behält `layout: vollbild`:** Player 0.47.0 bis 0.52.0 verlangen das Feld; neuere ignorieren es. Andere Werte lehnt das Schema ab.
- **Geplante Vorlage „Hinweis“ entfällt:** Ein Hinweis wird eine Seite mit Text. **Vorlage „Heute“** entfällt mit den Seiten (wird dann Baustein; bestehende Folien werden zu Seiten umgewandelt).

## 2026-12 – Übersicht (0.52.0)

- **Zeitleiste statt Tabelle** (abgestimmt): Die Redaktion fragt eher „wann läuft heute was“ als „was läuft jetzt“. Die Leiste nutzt dieselbe Berechnung wie die Woche und der Player (`tagesVerlauf`), kann also nichts anderes zeigen. Fester Ausschnitt **6 bis 24 Uhr** (abgestimmt), damit Gruppen vergleichbar sind; an Tagen der Zeitumstellung wird auf die Wanduhr umgerechnet.
- **Player als Kästchen in der Zeile der Gruppe** statt als eigener Block (abgestimmt): Man sieht den Zusammenhang („Sonder läuft, aber ein Player ist offline“), ohne eine dritte Sicht neben Wand und Flotte. Nur für die IT.
- **„Neu“ gilt 7 Tage oder bis zur ersten Fokus-Folie oder Kampagne** (abgestimmt). Ohne eigene Tabelle zum Ausblenden: Das Datum des ersten Abrufs gibt es schon.
- **„Fokus-Folie anlegen“** führt zur Liste der Playlists mit „Hier anlegen“ je Zeile, weil eine Folie immer in einer Playlist steht; die Produktion ist dann vorgewählt.
- **Block „System“** (abgestimmt, über die Spec hinaus): zeigt auch, dass alles läuft, nicht nur Warnungen.
- **Positionen per Skript** (`use:lage`): Die CSP erlaubt keine Inline-Styles; Positionen der Zeitleiste setzt der Browser über das CSSOM.
- **Bei größeren Erweiterungen** gehört ein Vorschlag dazu, was davon auf die Übersicht gehört (Wunsch des Auftraggebers; steht in `CLAUDE.md`).

## 2026-12 – Logo aus der Verwaltung (0.51.0)

- **Hochladen statt Image** (abgestimmt): Ein neues Logo brauchte bisher ein neues Image und ein Update aller Player. Jetzt lädt die IT es unter Darstellung hoch, wie die Schriften; es liegt nicht im Repository.
- **Umrechnen im Worker** (Regel: Medien nur über den Worker): Die Verwaltung prüft nur Kennung und Größe und legt das Original ab; der Worker rechnet beim nächsten Bau der Manifeste um. Der Worker darf die Einstellungen sonst nicht ändern; eine eigene Datenbankfunktion setzt nur das Ergebnis am Logo und nur, solange dasselbe Original wartet.
- **Verlustfreies WebP statt PNG oder SVG für die Player:** WebP nehmen Manifest und Agent schon an (kein neuer Dateityp, keine Änderung am Agent); verlustfrei mit Transparenz bleibt das Logo scharf. 1.024 px an der langen Seite reichen für den Kopf der Vorlagen auch auf 4K.
- **SVG** wird nur im Worker aus dem Speicher gezeichnet (ohne Pfad, also ohne Nachladen anderer Dateien); DOCTYPE und Entitäten lehnt schon die Verwaltung ab. Auf die Player kommt nie das SVG selbst.
- **Vorrang:** Logo der Verwaltung vor dem des Geräts; ohne eins gilt das des Geräts, ohne beides das neutrale Zeichen. Damit auch Bildschirme ohne Vorlagen (Rückfall) das Logo bekommen, bringt das Manifest die Darstellung mit, sobald ein Logo gesetzt ist.
- **Startbild** bleibt beim Logo aus dem Image: Es läuft vor dem Kiosk und ohne Manifest.

## 2026-12 – Besetzung nutzt den Platz (0.50.0)

- **Querformat ohne feste Grenze** (abgestimmt): Die Besetzung steht als letztes in der Textspalte, neben ihr liegt die Terminspalte; mehr Zeilen nehmen also niemandem Platz weg. Die feste Grenze von 4 Zeilen kürzte auch dann, wenn darunter noch Raum war.
- **Kürzen nach ganzen Namen** mit „u. a.“: Das Abschneiden am Zeilenende mit „…“ zerschnitt Namen. Die Namen kommen mit Komma getrennt (Spec, Zuordnung der API-Felder); der Player sucht die größte Zahl von Namen, die in die freien Zeilen passt (gemessen an einer unsichtbaren Kopie, binäre Suche). Namen bis 28 Zeichen brechen nicht um; längere dürfen umbrechen, damit nichts über den Rand läuft.
- **Hochformat bleibt bei 2 Zeilen:** Dort teilen sich Besetzung und Termine die Höhe.
- **Lange Besetzungen** machen die Tafel textlastiger; das ist bewusst in Kauf genommen.

## 2026-12 – Ruhigerer Monatsspielplan

- **Hochformat einspaltig** (abgestimmt nach Mockup, statt der früher abgestimmten zwei Spalten): Bei 1080 px Breite blieben je Spalte rund 470 px, fast jede Angabe brach um und jeder Termin war anders hoch. Mehr Seiten, dafür feste Zeilen; das Auffüllen (0.45.0) verhindert halb leere Seiten.
- **Spielstätte je Termin** (abgestimmt): bleibt bei jedem Termin stehen, klein und grau, statt einmal oben „wenn nicht anders angegeben“.
- **Adresse klein und einheitlich:** ohne Schema und „www.“, normale Schreibweise, grau, einzeilig, QR-Code etwa zwei Zeilen hoch – auf Monatsplan, Fokus-Folien und in der Fußleiste der Layouts gleich.

## 2026-12 – Live-Vorschau in Liste und Wand

- **Soll statt Ist** (abgestimmt): die Player-Oberfläche mit dem Manifest des Bildschirms, wie in der Großansicht; keine regelmäßigen Screenshots (Netz, Speicher, nur IT).
- **Nur sichtbare Rahmen laufen** (`IntersectionObserver`, 200 px Vorlauf): Ein Rahmen entsteht, wenn die Kachel in den sichtbaren Bereich kommt, und verschwindet beim Wegscrollen.
- **Wand mit stehenden Videos** (`?standbild` an der Vorschau): Videos laden nur die Metadaten und zeigen das erste Bild, die Folie wechselt nach ihrer Dauer. Zwanzig gleichzeitig dekodierte Videos würden Tablet und Browser spürbar ausbremsen.
- **Kachel ohne verschachtelte Bedienelemente:** Der Rahmen liegt neben dem Link, der Link deckt die ganze Kachel über `::after` ab (iframe im Link wäre ungültig).

## 2026-12 – Layouts und Zonen (Abschluss Etappe 2)

- **Inhalte (abgestimmt):** Fußleiste mit Uhr und Datum, nächster Vorstellung heute, Web-Adresse mit QR-Code und Logo, frei kombinierbar; Seitenleiste im Bereich Öffentlich mit *Heute im Spielplan*, *Uhr und Datum* oder *Nächste Vorstellungen der Woche*. Intern und Bereich C folgen mit Etappe 4. Kein Laufband (Bewegungsregel).
- **Layout fest je Gruppe** (abgestimmt, wie in der Spec), kein Wechsel je Zeitplan-Eintrag.
- **Spalten an `gruppen` statt Tabelle `layouts`:** Es gibt vier feste Layouts ohne eigene Namen oder Zonen; eine Tabelle hätte nur Verweise und Umwege gebracht. Die Datenbank prüft die Werte (CHECK).
- **Alles passt sich der Zone an** (abgestimmt): Jede Zone ist ein Größen-Container (`container-type: size`), `--px` rechnet mit `100cqmin` statt `100vmin`, der Sicherheitsrand der Vorlagen mit `cqw`/`cqh`. Außerhalb eines Containers entsprechen die Einheiten dem Bildschirm, ohne Layout ändert sich also nichts. Seiten- und Fußleiste behalten den Maßstab des Bildschirms (Mindestschrift nach Leseabstand), nur die Hauptzone skaliert.
- **„Medien + Infos“ dreht die Hauptzone** (`hauptAusrichtung` im Manifest-Paket, gemeinsam für Server und Player): Eine halbe Querfläche ist fast quadratisch und hochkant besser genutzt, eine halbe Stele quer. Der Server wählt danach Medienfassung, Produktionsbild und passende Playlists.
- **Adresse nur einmal:** Zeigt die Fußleiste die Web-Adresse, lassen Fokus und Monatsspielplan ihre eigene weg (Svelte-Kontext der Zonen).
- **Notfall, Abschaltzeit und Rückfall bleiben bildschirmfüllend:** Der Rückfall soll nie halb leer wirken, der Notfall muss alles überdecken.

## 2026-12 – Monatsspielplan auffüllen, Seitenkreis, QR-Code, Fokus-Titel

- **Auffüllen statt fester 7-Tage-Regel** (abgestimmt): Die feste Regel war ein grober Ersatz für „die Seite ist zu leer“ und half Mitte des Monats nicht. Der Player misst die Seiten ohnehin; er rechnet erst bis Monatsende und füllt nur die letzte Seite, wenn sie unter zwei Dritteln liegt – bis sie voll ist, weil eine zu 70 % gefüllte Seite genauso halb leer wirkt. Ganze Tage, damit ein Tag nie auf zwei Seiten steht.
- **Seitenkreis füllt sich stetig** (abgestimmt): bewusste Ausnahme von „keine Bewegung außer Folienwechsel“, weil die Redaktion sehen will, wann die Seite wechselt. Klein (40 px), in der Akzentfarbe auf heller Spur, nur bei mehreren Seiten, nur im Monatsspielplan.
- **QR-Code im Player erzeugt** mit `uqr` 0.1.3 (MIT, ohne Abhängigkeiten, gepflegt im unjs-Umfeld): offline, keine Datei im Manifest. Gezeichnet wird ein eigener SVG-Pfad aus der Modul-Matrix, kein fremdes Markup. Fehlerkorrektur M, Ruhezone 4 Module, schwarz auf weiß – auch auf farbigen Flächen lesbar. Ziel ist die Web-Adresse (ohne Schema mit `https://`); einen Link je Produktion liefert die API nicht.
- **Fokus-Titel:** Notstufen 64/56 px nur, wenn ein einzelnes Wort bei 72 px nicht passt (sonst bleiben 112/92/72); eine führende Zahl wird mit geschütztem Leerzeichen an das nächste Wort gebunden. Die Messung wartet auf `document.fonts.ready`, sonst misst sie mit der Ersatzschrift und das Wort bricht später doch.

## 2026-12 – Kein Sprung nach oben auf derselben Seite

- **Eine Regel im Layout statt Attribute an jedem Link** (`seite-bleiben.ts`): Ändert eine Navigation nur die Abfrage der aktuellen Seite (Filter, Blättern, Reiter, ein Formular, das auf dieselbe Seite zurückleitet), stellt der Layout-Code nach der Navigation Scrollposition und Fokus wieder her. Neue Seiten müssen nichts tun; eine andere Seite beginnt weiter oben, Zurück/Vor stellt SvelteKit selbst wieder her.
- **Formulare mit `use:enhance`**, auch der Bestätigungsdialog: Ergebnis als Toast, ohne die Seite neu zu laden. Abmelden und Bereichswechsel laden bewusst neu (Sitzung und Bereichskontext ändern sich).
- **Toasts aus der Adresse** (`?geloescht`, `?gesendet` …) nach jeder Navigation statt nur beim ersten Aufbau, sonst fehlen sie, wenn ein Formular auf dieselbe Seite zurückleitet.
- **Filterformulare ersetzen den Verlaufseintrag** (`data-sveltekit-replacestate`): Der Zurück-Knopf führt zur vorigen Seite statt durch jeden Filter.

## 2026-12 – Hinweis für ältere Player

- **Vergleich statt Liste je Folienart:** Der Worker baut das Manifest eines Bildschirms zusätzlich mit allen Fähigkeiten und vergleicht Playlists und Zeitplan. Die nötige Version ist die erste Stufe aus `AB_VERSION`, mit der beide gleich sind. So deckt der Hinweis jede künftige Fähigkeit ab, ohne dass man ihn pflegen muss.
- **Gespeichert am Manifest** (`manifeste.version_hinweis`), nicht bei jedem Seitenaufruf gerechnet: Flotte und Playlist-Seite lesen nur eine Spalte. Die Änderung löst keine Benachrichtigung an das Gateway aus (der Trigger reagiert nur auf eine neue Manifest-Version).
- **Ohne gemeldete Version kein Hinweis:** Ein Player, der sich noch nie gemeldet hat, bekommt ohnehin das kleinste Manifest; „Noch nie verbunden“ sagt dort mehr.

## 2026-12 – Updates live (Server-Sent Events)

- **Server-Sent Events statt Abfrage** (abgestimmt): Eine LISTEN-Verbindung je Server-Prozess (`live.ts`) verteilt die Datenbank-Benachrichtigung `signage_updates_live` an die offenen Seiten. Die Benachrichtigung trägt keinen Inhalt; jede Seite liest mit ihren Rechten neu (RLS), höchstens alle 500 ms. Trigger an Update-Ständen, Prüfungen, Freigaben, Player-Versionen und Ringen.
- **Sitzung:** Der Strom endet nach 10 Minuten, der Browser verbindet sich neu (`retry: 3000`) – dabei prüft der Server die Sitzung erneut. Alle 25 Sekunden ein Kommentar gegen Proxys, die ruhende Verbindungen schließen; `X-Accel-Buffering: no`.
- **Fortschritt beim Laden:** Der Agent misst alle 2 Sekunden die Größe der fertigen und der `.part`-Dateien des Updates (unabhängig vom Herunterladen selbst) und schickt geänderte Stände alle 5 Sekunden, nicht nur mit dem Heartbeat (30 s). Geschwindigkeit und Restzeit rechnet die Seite aus zwei Meldungen (Zeit der Meldung am Server).
- **Hochladen:** gleiche Ablagefläche wie bei den Medien, ein Paket auf einmal; die Version kommt aus dem Dateinamen nur als Hinweis (geprüft wird sie im Paket).

## 2026-12 – Monatsspielplan

- **Zeitraum** ab heute bis Monatsende, ab 7 Tagen vor Monatsende bis zum Ende des nächsten Monats (abgestimmt). Dafür reicht der Spielplan-Schnappschuss bei einer Monats-Folie 40 statt 30 Tage.
- **Seiten statt Verkleinern** (abgestimmt): Der Player misst jede Zeile in der echten Spaltenbreite und füllt die Spalten der Reihe nach; eine Zeile wird nie geteilt. Die Dauer der Folie gilt je Seite; die Vorlage meldet die Zahl der Seiten, die Wiedergabe verlängert die Folie entsprechend.
- **Aufbau je Termin** (abgestimmt): Tag nur beim ersten Termin des Tags (und oben auf jeder Seite), Uhrzeit, Sparte und Preis in einer Zeile – in schmalen Spalten wäre eine eigene Preis-Spalte zu eng –, darunter Oberzeile, Titel, Untertitel, Ort mit Einführung. Schrift mindestens 30 px (screen-note).
- **Oberzeile** = Reihe, sonst Werbezeile, sonst Hinweis/Terminart: wie auf dem gedruckten Plan steht höchstens eine Zeile über dem Titel.
- **Preis** aus `price.min_price`/`max_price` je Termin; „0.00“ oder leer = kein Preis (freier Eintritt, kein Verkauf); nur einer gesetzt = Einzelpreis.
- **Einführung** = die erste Einführung, die vor dem Beginn und höchstens 6 Stunden davor liegt; beginnt ihr Text mit „Familien…“, heißt sie „Familieneinführung“.

## 2026-12 – Seite „Vorlagen“ zum Durchspielen

- **Eine Seite statt einer Galerie:** links die Vorlagen, rechts Einstellungen, die echte Player-Oberfläche und Blättern. Eine Galerie aller Produktionen als kleine Bilder wäre schwer (viele Player-Oberflächen gleichzeitig) und zu klein zum Prüfen.
- **Nichts wird gespeichert:** Die Einstellungen stehen in der Adresse (Formular mit GET), die Vorschau bekommt sie als einen Pfadteil (`/vorschau/vorlage/<Gruppe oder Bereich>/<Format>/<Einstellungen>/…`, base64url, am Server gegen ein Schema geprüft). Das Vorschau-Manifest enthält genau eine Vorlagen-Folie; „Fokus“ zeigt dort auch ohne Termine.
- **Ansicht** = eine Gruppe oder alle Gruppen eines Bereichs: bestimmt über die Anzeigegruppen, welche Termine erscheinen, wie auf einem Bildschirm dieser Gruppe.
- **Gemessene Hinweise** liest die Seite aus der Player-Oberfläche im Rahmen (gleicher Ursprung): Titelstufe, Zeilen der Besetzung, „+ N“. Sie werden nicht geschätzt.
- **„In Playlist übernehmen“** nutzt dieselbe Prüfung und dasselbe Anlegen wie die Folie in der Playlist (`ausFormular`, `addVorlage`); „ohne Termine“ steht dabei auf „überspringen“.

## 2026-12 – Kampagnen auf den Bildschirmen (Etappe 3, Teil B)

- **Plätze setzt der Server, Laufen entscheidet der Player:** Der Server fügt Folien `art: "kampagne"` fest in die Playlists der Standard-Einträge ein; das Manifest ändert sich also nur bei Änderungen an Kampagne, Material oder Spielplan. Ob eine Kampagne gerade läuft (ab, Tage, Tageszeit), rechnet der Player in jedem Moment (`kampagneLaeuft` in `packages/manifest`), auch offline; läuft sie nicht, wird die Folie übersprungen wie eine Vorlage ohne Inhalt.
- **„Jede n-te Folie“:** nach je n − 1 Folien, mindestens einmal je Runde, gleichmäßig verteilt (`kampagnenPlaetze`). Mehrere Kampagnen bekommen ihre Plätze unabhängig voneinander; treffen sie sich, laufen sie nacheinander (nach Kürzel).
- **Nur Standard-Einträge:** Sonderprogramm und Notfall gehen vor. Grenze: Wird dieselbe Playlist auch in einem Sonder-Eintrag genutzt, hat sie dort ebenfalls die Kampagnen-Plätze.
- **Dauer:** Video in seiner Länge, Bild 10 s, Fokus-Folie (Hochformat-Weg „Fokus“) 12 s mit allen Terminen, Bild und Besetzung.
- **Leiste:** rechnet der Player aus den kommenden Vorstellungen der Produktion (alle, nicht nur die der Anzeigegruppen), damit „Heute“ und „Heute zum letzten Mal“ stimmen; die Werte bleiben während einer Folie fest. Gestaltung: `screen-ink`-Fläche mit `screen-ground`-Text in `screen-dates`, mittig; das Bild steht darüber und wird nie überdeckt.
- **Unfertiges Material** (Umrechnung läuft, Ausschnitt fehlt noch) lässt die Kampagne auf diesem Bildschirm aus, bis die Datei fertig ist.
- **Verteilungsstand:** ein Bildschirm ist „bereit“, wenn sein Player das aktuelle Manifest meldet und dieses die Kampagne enthält (der Player schaltet erst um, wenn alle Dateien da sind). Player vor 0.38.0 zählen mit, werden aber nie bereit.
- Die Texte und Regeln liegen in `packages/manifest` (gemeinsam für Server und Player); die Verwaltung nutzt dieselben Funktionen.

## 2026-12 – Kampagnen: Verwaltung (Etappe 3, Teil A)

- **Einblendung als Leiste unter dem Bild** statt „über dem Video“ (abgestimmt): Gestaltungsregel „nie Text auf Bildern“. Aus den Terminen: „Premiere Sa 23.1. · 18:00“, am Spieltag „Heute · 19:30“, an der letzten Vorstellung „Heute zum letzten Mal · 19:30“; mit Kartenstatus angehängt „· Restkarten“/„· Ausverkauft“. Höchstens 60 Zeichen.
- **Hochformat auf vier Wegen** (abgestimmt): eigene Datei, Ausschnitt aus dem Querformat (Bilder haben ihn immer; aus einem Video rechnet der Worker einmal einen Ausschnitt 1080×1920 um den Fokuspunkt, Spalte `medien.hoch_ausschnitt`), Vorlage „Produktion im Fokus“, nicht zeigen (Prüfen nennt die betroffenen Bildschirme).
- **Material:** Video oder Bild (abgestimmt). „Rechte bis“ ist Pflicht.
- **Ende:** der früheste Tag aus eigenem Ende, letzter Vorstellung und Rechte-Ende. Ohne kommende Vorstellung endet die Kampagne auch dann, wenn ein eigenes Ende später liegt. Der Worker prüft stündlich (`kampagnen.beenden`) und beendet auch, wenn die Produktion aus dem Spielplan verschwindet.
- **Protokoll durch den Worker:** Die Rolle des Workers darf nur Einträge des Moduls `kampagnen` schreiben (erlaubende und einschränkende RLS-Richtlinie, sonst ließe die allgemeine Richtlinie Einträge ohne Bereich in jedem Modul zu); ohne Person.
- **Verteilung nachts** = `aktiv_ab` nächste Nacht 1 Uhr Ortszeit; sofort = jetzt. Ausgewertet wird das im Manifest (Teil B).
- **Nur Bereich „Öffentlich“:** Anlegen prüft den Bereich serverseitig; der Menüpunkt erscheint nur mit Inhaltsrecht dort.
- Entwürfe werden nicht Schritt für Schritt protokolliert, Änderungen an veröffentlichten Kampagnen schon. Löschen nur als Entwurf; Beenden mit Bestätigung, nicht umkehrbar.
- **Doppelung mit der automatischen Auswahl** (abgestimmt, Teil B): „Produktionen im Fokus (automatisch)“ überspringt Produktionen mit laufender Kampagne in der Gruppe.

## 2026-12 – Produktionen im Fokus (automatisch)

- **Eigene Vorlage statt Option an „Fokus“:** Die Einstellungen sind andere (Kriterien statt einer Produktion), die bestehenden Fokus-Folien bleiben unberührt.
- **Auswahl auf dem Server je Bildschirm:** Der Server macht beim Bau des Manifests daraus einzelne Fokus-Folien. Ältere Player zeigen sie damit ohne Update, und jeder Bildschirm bekommt nur Produktionen seiner Anzeigegruppen.
- **Zeitraum höchstens 30 Tage:** so weit reicht der Schnappschuss im Manifest; für die gewählten Produktionen kommen wie bei „Fokus“ alle kommenden Termine dazu (höchstens 60).
- **Kampagnen (3.5)** folgen nach der API-Arbeit und sollen eine Produktion nicht doppelt zeigen, wenn sie auch über eine Auswahl läuft – das wird beim Entwurf der Kampagnen entschieden.

## 2026-12 – Reihe und Störer

- **Felder** (abgestimmt): Reihe aus der Liste der Reihen/Festivals am Termin (erste mit Titel), Störer aus der Werbezeile am Termin, sonst aus dem Hinweis. Die Felder kamen aus einer Suche nach typischen Störer-Texten in der Antwort der API.
- **Je Produktion vom nächsten Termin:** Die Tafel zeigt eine Produktion, die Werte hängen am Termin; der nächste kommende Termin mit Wert ist der, um den es beim Publikum gerade geht.
- **Keine Dopplung:** Wird der Hinweis zum Störer, entfällt er am Termin (der Player vergleicht den Text).
- **Störer nicht auf dem Bild** (Bildschirm-Regel „nie Text auf Bildern“), sondern oben in der Terminspalte, in der Farbe der Produktion; die Farben haben mindestens 4,5 : 1 zu Weiß.
- **Hochformat:** Besetzung auf 2 Zeilen begrenzt (gilt weiter, auch ab 0.50.0), sonst schnitt der Textblock die vierte Zeile mitten durch und es blieb kaum Platz für Termine.

## 2026-12 – Großansicht und Wand

- **Vorschau aus dem gespeicherten Manifest:** zeigt genau das, was der Bildschirm bekommen hat (auch den Notfall), statt es neu zu berechnen; sichtbar mit dem Bildschirm (RLS), Dateien nur, wenn sie in diesem Manifest stehen. So reicht das Recht „Bildschirme“, ohne Zugriff auf alle Inhalte.
- **Wand als Text, nicht als Mini-Vorschau:** Eine eingebettete Oberfläche je Kachel wäre bei vielen Bildschirmen zu schwer für den Browser; Screenshots gibt es nur für die IT und nur auf Anforderung. Die Kachel zeigt daher den zuletzt gemeldeten Inhalt; das Bild gibt es in der Großansicht.
- **Skalierung per Skript:** Die Oberfläche läuft in der Auflösung des Bildschirms und wird auf den Rahmen verkleinert; der Faktor wird über CSSOM gesetzt, weil die CSP keine Inline-Stile erlaubt.

## 2026-12 – Protokoll-Seite

- **Nur IT:** Die Spec nennt in 12.1 eine „Bereichsverwaltung“, die Rollen in 4.2 kennen sie nicht. Die Seite hängt daher am Recht Verwaltung; RLS trennt trotzdem nach Bereich, falls später eine solche Rolle kommt.
- **Filter als GET-Formular:** Filter stehen in der Adresse (Lesezeichen, Zurück-Knopf, Export mit demselben Filter); Tage gelten in `Europe/Berlin`.
- **Seiten statt endloser Liste:** 50 je Seite mit „Neuere/Ältere“, damit die Tabelle ohne inneren Scrollbalken auskommt.
- **Export begrenzt** auf 50.000 Zeilen (Speicher des Servers); wer mehr braucht, schränkt den Zeitraum ein.

## 2026-12 – Datensicherung

- **Inkrementell mit Vollsicherung:** Jeder Lauf sichert die ganze Datenbank, aber nur neue Dateien; voll, sobald die behaltenen Läufe keine Vollsicherung mehr enthalten. Die Aufbewahrung löscht nie die Vollsicherung und die Läufe danach, auf denen ein behaltener Lauf aufbaut – sonst ließe er sich nicht zurückspielen.
- **Worker mit Eigentümer-Verbindung:** `pg_dump` muss alles lesen (an RLS vorbei); die Läufe schreibt nur der Worker, die Anwendung liest und fordert „Jetzt sichern“ an (Zeile mit Status „angefordert“, der Worker prüft jede Minute). Höchstens eine offene Anforderung oder ein laufender Lauf (eindeutiger Index).
- **GnuPG statt eigener Verschlüsselung:** Zurückspielen geht notfalls auch ohne die App (`gpg --decrypt`, `pg_restore`, `tar`). Passphrase über einen Dateideskriptor, nie auf der Befehlszeile; Datenbank-Passwort über `PGPASSWORD`.
- **Object Storage ohne SDK:** S3-kompatibel (die meisten Hoster), Signatur V4 selbst (geprüft gegen das Beispiel der AWS-Dokumentation), nur PUT und DELETE; keine neue Abhängigkeit. Grenze 5 GB je Datei (kein Multipart) – eine größere Vollsicherung der Dateien kommt nicht außer Haus und wird gemeldet.
- **Ohne S3** läuft die Sicherung lokal (abgestimmt: lokal immer, außer Haus zusätzlich), mit roter Warnung.
- **Nach dem Zurückspielen** steht der Lauf, aus dem die Datenbank stammt, als fertig da (der Dump entstand, während er lief); andere offene Läufe als fehlgeschlagen.
- **`/metrics`** mit Bearer-Token statt offen, weil der Endpunkt am Reverse Proxy hängt.

## 2026-12 – Gerätezertifikate erneuern, neu koppeln, Gerät tauschen

- **Erneuern über den Server, nicht über das Gateway:** Nur der Server hat den Schlüssel der Zwischen-CA (das Gateway soll ohne ihn auskommen). Der Agent beweist den Besitz des aktuellen Schlüssels mit einer Signatur über Zweck, Zeit (±5 Minuten) und die neue CSR; der Server prüft Zertifikat, Fingerabdruck, Gerätekennung und Sperren in der Datenbank (Funktionen mit `SECURITY DEFINER`, Protokoll dort).
- **Übergang:** Das bisherige Zertifikat bleibt bis zu seinem Ablauf gültig (`alt_fingerabdruck`); der Agent prüft das Gateway mit dem neuen Zertifikat und schaltet erst dann um (neuer Schlüssel erst nach dem Speichern übernommen, ein Abbruch dazwischen wird beim Start abgeschlossen).
- **Gerätekennung fest:** Ohne TPM ist sie der Hash des ersten Schlüssels und liegt in `device.id`; ältere Geräte schreiben sie beim ersten Start. So bleibt sie bei neuem Schlüssel gleich.
- **Neu koppeln:** Lehnt das Gateway ab (`403`) oder ist das Zertifikat abgelaufen, fragt der Agent wie beim Koppeln an und spielt weiter. Gesperrte Geräte bekommen keinen Code (`403`, stündlich neu), damit sie nicht alle 15 Minuten eine Anfrage ins Protokoll schreiben; ausgemusterte Bildschirme zählen nicht als Sperre.
- **Gerät tauschen:** auch bei gesperrtem Bildschirm; das bisherige Gerät wird als „getauscht“ auf die Sperrliste gesetzt (beide Fingerabdrücke). Gleiche Hardware → „Neu koppeln“, ein Gerät eines anderen aktiven Bildschirms → abgelehnt.
- **Monitoring:** Einen Messwerte-Endpunkt gibt es noch nicht; die Warnung erscheint bis dahin unter „Braucht Aufmerksamkeit“.

## 2026-12 – Neue Fokus-Vorlage und Darstellung

- **Vorlage** nach den gedruckten Tafeln des Hauses (abgestimmt): Aufbau wie dort, Größen aus den Bildschirm-Tokens (Titel 112/92/72 px, Untertitel 44, Text 34, Termine 40, Hinweise 30). Titel werden nie mit Bindestrich getrennt: Die Stufe wird so gewählt, dass jedes Wort ganz in die Breite passt (ab 0.36.1).
- **Farbe** (abgestimmt: zufällig): je Produktion fest aus den Farben der IT (Prüfsumme der Produkt-ID), damit sie auf allen Bildschirmen und in jedem Durchlauf gleich ist. Die Farben sind eine Ausnahme von „nur Token-Farben“: Sie gehören dem Haus und dürfen nicht ins öffentliche Repo; ohne eigene gilt `screen-accent`. Der Server nimmt nur Farben mit Kontrast ≥ 4,5 : 1 auf Weiß an.
- **Schriften** (abgestimmt: Upload in der Verwaltung): WOFF2 bis 900 KB (Formulargrenze 1 MB), am Inhalt geprüft, wie Medien als Datei verteilt (`font/woff2`, Agent ab 0.28.0), auf dem Player per FontFace-API geladen (die CSP erlaubt keine Inline-Stile). Lizenzen prüft die IT; im Repo liegen keine Schriftdateien.
- **Kopf, Web-Adresse:** Texte der IT, damit keine Namen ins Repo kommen. Das Logo bleibt im Image (`lokal/`).
- **Nachweis** neben dem Bild, nicht darauf, **Besetzung** höchstens 4 Zeilen (abgestimmt; ab 0.50.0 im Querformat ohne feste Grenze, siehe „Besetzung nutzt den Platz“).
- **Alle Termine** (abgestimmt): für Produktionen auf Fokus-Folien alle kommenden, höchstens 60; der Player zeigt, was passt, und „+ N“. Das Fenster für alles andere bleibt 30 Tage.
- **Reihe und Störer** (abgestimmt: aus der API): umgesetzt in 0.33.0, siehe „Reihe und Störer“.

## 2026-12 – Warnung bei übersprungenen Vorlagen-Folien

- Anlass: Eine Gruppe ohne passende Anzeigegruppe zeigte statt der Fokus-Folien nur den Rückfall, ohne Hinweis in der Verwaltung.
- **Je Gruppe gerechnet**, mit derselben Regel wie der Manifestbau (Anzeigegruppen der Gruppe, Termine bis Ende des 30-Tage-Fensters, Produktion aktiv); nur aktuelle Zeitplan-Einträge zählen.
- **Warnung**, wenn die Folie übersprungen wird; **Hinweis**, wenn sie ohne Termine erscheint („zeigen“). Gruppen ohne Anzeigegruppen: ein Hinweis je Gruppe und Playlist statt je Folie.
- „Heute im Spielplan“ nur bei Gruppen ohne Anzeigegruppen – ein Tag ohne Vorstellung ist normal.
- Hat die Produktion gar keine kommenden Termine, bleibt es beim bisherigen Hinweis an der Folie (keine doppelte Meldung).

## 2026-12 – Update jetzt einspielen

- **Knopf** in der Diagnose (Reiter Wiedergabe) und **Sammelaktion** in der Flotte, nur IT, mit Bestätigung, weil der Bildschirm einige Minuten aus ist (abgestimmt).
- **Befehl `update_jetzt`** an den Agent: Er öffnet das Wartungsfenster für genau die freigegebene Version zwei Stunden lang und stößt die Prüfung sofort an; Laden, Prüfen, Einspielen, Gesundheitsprüfung und Zurücksetzen bleiben unverändert.
- **Keine Ringe überspringen** (abgestimmt): Der Knopf erscheint nur, wenn der Agent für seinen Ring eine neuere Version meldet, die auf das Fenster wartet (`wartet`/`bereit`). Wer ein Gerät früher will, setzt es auf Ring 0.
- **Keine gescheiterten Versionen** erneut: Der Agent lehnt sie mit Grund ab (wie im Fenster).
- Nur Agents ab 0.26.0 kennen den Befehl; ältere bekommen den Knopf nicht und holen das Update nachts.
- **Update-Pakete löschen** (abgestimmt): nur, wenn die Version nicht freigegeben ist und kein Player sie ausführt, lädt, bereithält oder einspielt; mit Bestätigung und Protokoll. Dateien, die ein anderes Update noch nennt (gleicher Kernel), bleiben im Speicher. Fehlgeschlagene Prüfungen lassen sich aus der Liste entfernen. Freigegebene Versionen erst zurückziehen – so löscht niemand versehentlich, was gerade verteilt wird.

## 2026-12 – Playlist-Assistent

- **Ersetzt** das bisherige Anlegen (abgestimmt). Schritt 1 legt die Playlist gleich an; die Schritte 2–4 arbeiten auf ihr. So geht nichts verloren, wenn man abbricht – die Playlist bleibt als Entwurf in der Liste.
- **Folien** auf der vorhandenen Seite der Playlist statt einer zweiten Oberfläche dafür; die Schritte erscheinen dort, solange die Playlist ein Entwurf ist.
- **Folienquellen** (abgestimmt): Medien und Vorlagen. Kampagnen und „Dynamisch“ gibt es noch nicht.
- **Zuweisen** (abgestimmt): mehrere Gruppen, alle Eintragsarten, Tage wählbar, Entwurf. Für mehrere Gruppen alles oder nichts in einer Transaktion, damit kein halber Plan entsteht.
- **Kopie** kopiert die Folien (neue Zeilen), damit Dauer und Vorlagen-Einstellungen der Kopie unabhängig vom Original sind.
- **Vorschau** (abgestimmt): die echte Player-Oberfläche wie in der Zeitreise, unter `/vorschau/playlist/<Playlist>/<Format>/`; das Manifest spielt nur diese Playlist ganztägig. Vorlagen bekommen die Vorstellungen der Anzeigegruppen aller Gruppen des Bereichs.

## 2026-12 – Vorschau der Player-Oberfläche in der Zeitreise

- **Dieselbe Oberfläche** wie auf den Playern (`apps/player-web`), keine Nachbildung: Der Server liefert sie unter `/vorschau/player/<Gruppe>/<Format>/` aus und beantwortet dort die lokale Schnittstelle des Agents (Status, Manifest, Lebenszeichen, Medien). Die Oberfläche nutzt dafür nur noch relative Pfade; auf dem Player ändert sich nichts.
- **Zeit:** Unterhalb von `/vorschau/` nimmt die Oberfläche `?zeit=` als Startzeitpunkt und läuft von dort weiter. Auf dem Player wird der Parameter nie gelesen.
- **Manifest** wie für einen Bildschirm der Gruppe im gewählten Format, aber mit Vorstellungen und Ausnahmen für das ganze Fenster der Zeitreise (8 Wochen) und ohne Notfall.
- **Sicherheit:** nur mit Recht „Inhalte“, Gruppe und Medien nur aus sichtbaren Bereichen (RLS), statische Dateien nur aus dem gebauten Ordner (Pfad geprüft, feste Dateitypen). Eigene CSP mit `frame-ancestors 'self'` und `X-Frame-Options: SAMEORIGIN` nur für diese Pfade; alle anderen Seiten bleiben bei `DENY`.
- Darstellung: Die Oberfläche rendert in Bildschirmgröße (1920 × 1080 bzw. 1080 × 1920) und wird verkleinert, damit Schriftgrößen und Sicherheitsrand wie auf dem Gerät wirken. Der Rahmen ist nicht fokussierbar (`tabindex=-1`); was läuft, steht ohnehin als Text daneben.
- Betrieb: Das Server-Image enthält die gebaute Oberfläche (`PLAYER_WEB_PFAD`); fehlt sie, entfällt nur die Vorschau.

## 2026-12 – Kernel-Paket im Image absichern

- Anlass: Ein Bau 0.22.0 hatte kein UKI in der Startpartition. Vermutete Ursache (bekannter Debian-Fehler #1107159): Für `systemd-boot` wurde die signierte Variante installiert, der `linuxx64.efi.stub` fehlt; ohne Stub baut mkosi kein UKI.
- `systemd-boot-efi` steht deshalb ausdrücklich in `mkosi.conf`, und `build.sh` prüft nach jedem Bau mit `uki-pruefen.sh`, dass genau ein UKI vorhanden ist. Ein Image ohne UKI würde nicht starten; ein abgebrochener Bau ist besser als ein Gerät, das nach dem Aufspielen hängt.
- Dasselbe für den Installations-Stick (0.24.1): Er hat ein eigenes `mkosi.conf` und war beim ersten Fix vergessen worden.
- Beim Bau im Container wird ein fehlerhaftes Image als `…_fehlerhaft.raw` abgelegt, damit man nachsehen kann, ohne neu zu bauen.

## 2026-12 – Wochenansicht, Prüfung, Zeitreise

- **Darstellung** (abgestimmt): Ergebnis-Leiste je Tag, die Ebenen aufklappbar (`details`, ohne Skript bedienbar). Unter „Ebenen“ verstehen wir die Stufen der Auflösung (Spec 9.2).
- **Zeitraum** (abgestimmt): aktuelle Woche, blättern bis 8 Wochen voraus – passend zu den Daten, die es gibt (Spielplan, Ausnahmen).
- **Prüfung** (abgestimmt): Lücken, leere oder unpassende Playlists, Spielplan-Einträge ohne Vorstellungen, Einträge, die nie greifen. Lücken sind Hinweise, keine Warnungen: Rückfall ist ein gültiger Zustand.
- **Rechnen an Wechselpunkten:** Statt jede Minute aufzulösen, rechnet `tagesVerlauf` nur an den Zeitpunkten, an denen sich etwas ändern kann (Uhrzeiten der Einträge und der Abschaltzeit mit ±60 Minuten für die Zeitumstellung, Einlass und Ende der Vorstellungen, volle Stunden). Dazwischen ist der Zustand gleich; so bleiben 8 Wochen Prüfung schnell und trotzdem exakt.
- **Zeitreise in zwei Schritten:** Zuerst Text (was läuft, welche Ebene entscheidet, was jede Ebene sagt); die Vorschau der Player-Oberfläche (abgestimmt) folgt als eigener Schritt, weil sie die Oberfläche des Players im Server ausliefern muss.
- Notfälle stehen nicht in Woche und Zeitreise: Sie sind nicht geplant und haben ihr eigenes Band.

## 2026-12 – Ausnahmen (Schließtage)

- **Geltung** (abgestimmt): je Bereich, optional für eine Gruppe. Die Ausnahme der Gruppe geht der des Bereichs vor; auf derselben Ebene gilt die stärkere Wirkung (aus vor Rückfall vor Wochenplan).
- **Zeitraum** (abgestimmt): erster und letzter Tag, ganze Tage in `Europe/Berlin`; **keine Wiederholung** (abgestimmt) – auch Heiligabend wird jedes Jahr neu eingetragen, weil sich Spielpausen ohnehin jährlich ändern.
- **Wirkungen** (abgestimmt): „Displays aus“, „Nur Rückfall“, „Wochenplan gilt“. Ohne automatische Feiertage ist „Wochenplan gilt“ vor allem für eine Gruppe sinnvoll, die trotz Schließung des Bereichs normal läuft; für den ganzen Bereich bleibt es ein Vermerk.
- **Rechte** (abgestimmt): Redaktion des Bereichs wie bei Zeitplänen (Recht „Inhalte“).
- Überschneidungen für dasselbe Ziel werden abgewiesen (eine Sperre je Bereich verhindert gleichzeitiges Doppel-Anlegen). Ausnahmen werden gelöscht statt beendet; das Protokoll hält fest, was galt.
- Im Manifest von gestern bis in 60 Tagen (Spec 6.7). Damit das Fenster weiterwandert, baut der Worker die Manifeste jede Nacht um 0:05 neu (geänderte Inhalte ergeben nur dann eine neue Version).

## 2026-12 – Eintragsarten: Sonder, aus dem Spielplan, verlängerte Abschaltzeit

- **Einlass** (abgestimmt): Die API liefert keinen; Vorlauf je Bereich, Vorgabe 60 Minuten, einstellbar 0–240 von der IT unter Datenquelle (dort, wo auch die Anzeigegruppen stehen).
- **Vorstellung ohne Ende** (abgestimmt): 3 Stunden ab Beginn; der Server füllt das Ende im Manifest, der Player rechnet nur mit Beginn und Ende.
- **Sonder-Zeitplan** (abgestimmt): ein Datum mit von–bis am selben Tag, gilt auch in der Abschaltzeit (Stufe 2 der Auflösung). Mehrtägige Sonderfälle werden als mehrere Einträge angelegt; Schließtage folgen mit den Ausnahmen.
- **Verlängerung je Gruppe statt je Bereich:** Die Spalte gab es schon an der Gruppe, und die Abschaltzeit selbst gilt je Gruppe; ein Schalter je Bereich hätte sie für Gruppen mit anderen Abschaltzeiten nicht unterscheiden können.
- **Vorstellungen im Manifest:** nur die der Anzeigegruppen der Gruppe, ab gestern (Vorstellungen über Mitternacht) für die Tage des Schnappschusses, höchstens 500, und nur, wenn die Gruppe einen Eintrag aus dem Spielplan oder die Verlängerung hat – sonst änderte jeder Spielplan-Abruf alle Manifeste.
- **Einer „aus dem Spielplan“ je Tag und Gruppe:** zwei solche Einträge am selben Tag hätten kein sinnvolles Ergebnis. Er geht festen Einträgen vor (Stufe 5 vor 6), deshalb keine Überschneidungsprüfung mit ihnen.
- Tage und Gültigkeit bleiben in der Oberfläche zunächst „täglich, unbefristet“ wie bei festen Einträgen; sie kommen mit „Bearbeiten“ und der Wochenansicht.
- Neue Teile im Manifest nur für Player ab 0.21.0 (`AB_VERSION.eintragsarten`); ältere bekommen nur die festen Einträge und spielen außerhalb davon den Rückfall.

## 2026-12 – Etappe 2 abschließen: Umfang und Notfall

- **Umfang und Reihenfolge (abgestimmt):** Notfall, weitere Eintragsarten (Sonder, Spielplan, Verlängerung der Abschaltzeit), Ausnahmen, Prüfung und Wochenansicht mit Ebenen und Zeitreise, Playlist-Assistent, zuletzt Layouts und Zonen.
- **Keine automatischen Feiertage** (abgestimmt): Ausnahmen werden als Schließtage von Hand eingetragen (z. B. Heiligabend, Spielpause, Betriebsferien). Lässt sich später ergänzen.
- **Fußleiste ohne Laufband** (abgestimmt): Die Spec nannte ein Laufband, die Gestaltungsregeln verbieten Bewegung außer dem Folienwechsel; die Regel gilt.
- **Notfall – Freitext für alle mit der Rolle** (abgestimmt, gegen die Empfehlung „Freitext nur IT“): Vorlagen der IT stehen zuerst zur Wahl; Freitext höchstens 300 Zeichen, Vorschau im Bildschirm-Format und Prüfschritt mit den betroffenen Bildschirmen vor der Bestätigung, voller Text im Protokoll.
- **Notfall über das Manifest** statt einer eigenen Nachricht im Gateway: Der Player rechnet ohnehin aus dem Manifest, was gilt (Stufe 1 der Auflösung, auch offline nach einem Neustart), und das Manifest ist signiert. Der Weg (Trigger → Worker → Manifest → Gateway meldet die Version → Agent lädt) dauert wenige Sekunden. Nur für Player ab 0.20.0 (`AB_VERSION`); ältere würden das Manifest ablehnen und den letzten Stand weiterspielen – die Prüfung vor dem Auslösen nennt ihre Zahl.
- Ein Notfall schaltet das Display ein: Lebenszeichen „notfall“, hebt auch „Display aus“ der IT auf.
- Notfälle sind nicht löschbar (Nachweis); die Anwendung darf nur die Spalten des Beendens ändern. Ziel innerhalb eines Bereichs: der ganze Bereich, ein Standort (dessen Bildschirme des Bereichs) oder eine Gruppe; gelten mehrere, zeigt der Player den neuesten.

## 2026-12 – Flotte & Diagnose

- Umsetzung in Schritten (abgestimmt): (1) Flotte und Diagnose aus vorhandenen Daten mit Verlauf, (2) Netz- und Wiedergabe-Messwerte vom Agent, (3) Screenshot und Logs, (4) Display aus/an, Testbild, Sammelaktion.
- **Nur die IT** (Recht „verwaltung“), wie in der Spec; Seite unter Bildschirme › Flotte, Diagnose unter `/bildschirme/<id>/diagnose` (höchstens fünf Hauptbereiche).
- **Verlauf:** Der Heartbeat (alle 30 s) überschreibt nur den letzten Stand. Für die Diagramme speichert `gateway_heartbeat` höchstens eine Stichprobe alle 5 Minuten in `player_messwerte` (288 je Tag und Player); Löschung nach 14 Tagen wie technische Logs (`messwerte.bereinigen`). Lücken über 12 Minuten unterbrechen die Linie und erscheinen als Ereignis „Keine Meldung vom Player“ – ein eigenes Online/Offline-Protokoll ist damit nicht nötig.
- **Ereignisse** kommen aus dem Protokoll (Einträge mit dem Bildschirm als Objekt, 14 Tage, höchstens 50) und den Lücken im Verlauf; Logs des Players folgen mit Schritt 3.
- **Reiter als Links** (`?reiter=…` mit `aria-current`) statt ARIA-Tabs: funktioniert ohne Skript, ist verlinkbar und braucht kein eigenes Tastaturmuster.
- **Excel-Export ohne SheetJS:** Die Spec nennt SheetJS (Bezug von `cdn.sheetjs.com`) für den Excel-**Import** im Worker. Für den Export reicht ein kleiner eigener Schreiber (`xlsx.ts`, ein Blatt, Kopfzeile fett, Zip mit `node:zlib`) ohne neue Abhängigkeit. Texte stehen als Inline-Text in den Zellen und werden nie zu Formeln (kein Formel-Einschleusen über Bildschirmnamen). Der Export steht im Protokoll.
- **Inhalte aktuell:** Vergleich der Manifest-Version auf dem Server mit der, die der Agent im Heartbeat meldet.
- **Schritt 2 (Netz und Wiedergabe):** Der Agent schickt mit dem Heartbeat eine Netz-Zusammenfassung (Schnittstelle der Standardroute, Art Kabel/WLAN, Adresse, Router, Geschwindigkeit, SSID aus dem Image, Zustand des VPN-Clients – nie Schlüssel oder Fehlertexte) und den letzten Stand der Oberfläche (Playlist, Folie x von n; nur wenn jünger als eine Minute). Die **Latenz misst das Gateway** per Ping/Pong selbst, statt sie vom Player anzunehmen. Im Verlauf steht nur die Latenz; Netz und Wiedergabe nur als letzter Stand. VPN nicht verbunden wird zum Hinweis in der Flotte. Reihenfolge beim Ausrollen: erst der Server (das Schema ist streng und würde unbekannte Felder älterer Server abweisen), dann die Player.
- **Schritt 3 (Screenshot und Logs):** Nur die IT fordert an (Befehle `screenshot`/`logs` nur in der Diagnose, die Seite des Bildschirms nimmt sie nicht an; Lesen per RLS nur mit voller Sicht). Der Player lädt per HTTPS über das Gateway zum Befehl hoch, statt über den WebSocket (Nachrichten höchstens 64 KiB). Ablage **in der Datenbank** statt im Medienspeicher: Das Gateway darf dort nur lesen, und die Mengen sind klein (JPEG mit Qualität 80, rund 0,2–0,5 MB; Logs einer Stunde). Das Bildschirmfoto nimmt ein eigener Dienst als Kiosk-Benutzer auf (`grim` braucht die Wayland-Sitzung von cage); der Agent darf ihn per polkit nur starten und das Bild nur lesen. Die Logs liest der Agent über die Gruppe `systemd-journal` – damit sieht er auf dem Gerät das ganze Journal, schickt aber nur eine feste Auswahl (eigene Dienste, VPN-Dienste, Netz, Kernel ab Warnung) der letzten Stunde, Meldungen gekürzt und ohne Steuerzeichen. Befehle laufen im Agent außerhalb der Leseschleife, damit Pings während des Hochladens beantwortet werden. **Mitbestimmung:** Screenshots und Logs nach Spec 16 erst nutzen, wenn die Vereinbarung mit dem Betriebsrat steht.
- **Schritt 4 (Display, Testbild, Sammelaktion):** Display aus/an nur, wenn das Gerät HDMI-CEC hat (der Agent meldet `display.steuerbar`); sonst fehlen die Knöpfe statt eines Fehlers. „Display aus“ von der IT hält, bis „Display an“ kommt oder der Agent neu startet – sonst schaltete das nächste Lebenszeichen der Oberfläche es nach Sekunden wieder ein; die Flotte zeigt es als Hinweis. Das **Testbild** nutzt als technische Ausnahme von den Design-Bausteinen die Standardfarben eines Testbilds (Farbbalken, Graustufen, Randlinien, Sicherheitsrand) – mit Token-Farben ließe sich das Display nicht prüfen. Testbild auch auf der Seite des Bildschirms (Recht „Bildschirme steuern“), Display nur in der Diagnose (IT). **Sammelaktion** zweistufig ohne Skript: Auswahl per GET, Bestätigung mit Anzahl und Namen, Senden per POST (die Ziele berechnet der Server beim Senden neu, nur Player mit aktivem Gerät; ein Eintrag „sammelaktion“ plus je Befehl der übliche Eintrag im Protokoll). Screenshot, Logs und Display sind keine Sammelaktionen. Der Start-Aufruf `cec-ctl --playback` nimmt jetzt das Gerät aus `agent.env` statt fest `/dev/cec0`.

## 2026-12 – Updates über das Netz: A/B-Images (Entwurf, abgestimmt)

- Anlass: Bisher hieß jede neue Version Neubespielen vor Ort; ein Server-Update brach Player, die noch nicht aktualisiert waren (Drehung im Manifest, alte Oberfläche lehnte es ab). Deshalb vorgezogen vor Etappe 2c.
- **A/B-Images** (ursprünglich mit `systemd-sysupdate` geplant, siehe Schritt 3) statt nur Agent und Oberfläche zu tauschen: Auch Paketänderungen am System (z. B. `wlr-randr`) kommen so ans Gerät, und ein schlechtes Image wird über die Startversuche des Bootmenüs (systemd-boot, Boot-Zählung) automatisch zurückgesetzt.
- **Sicherheitsupdates weiter nachts per apt** (mit der Person abgestimmt, 1b) – einfacher im Betrieb. Folgen: Systempartition bleibt ext4 (kein erofs/dm-verity, Update-Paket größer), Kernel und Bootloader für apt gesperrt (jede Version startet ihr eigenes Kernel-Paket), apt-Fehler sind nicht durch A/B geschützt (wie bisher). Später möglich: nur noch Images (1a) mit erofs und dm-verity.
- **Bau lokal** in WSL wie bisher (2a); später CI möglich, wenn gerätespezifische Einstellungen nach `/var` wandern.
- **Signatur beim Hochladen** durch den Server (Zertifikat aus der Zwischen-CA, wie Manifeste): kein Signaturschlüssel auf dem Bau-Rechner; Vertrauen wie bei Inhalten (nur IT, zweiter Faktor, Protokoll). Später strenger möglich (Schlüssel beim Bau, Server prüft nur) – die Geräte prüfen ohnehin gegen die Wurzel-CA.
- **Größen:** Pilotgeräte mit 64 GB eMMC bzw. SSD – ESP 1 GB, System A/B je 6 GB, Rest für `/var`.
- **Gesundheitsprüfung** ohne VPN-Pflicht (abgestimmt).
- **Manifest je Player-Version (Schritt 1, umgesetzt):** Der Worker baut das Manifest passend zur Version, die der aktive Player beim Verbinden meldet (`player.version`): Vorlagen und Spielplan erst ab 0.7.0, Drehung ab 0.8.0 (`AB_VERSION` in `manifest/bauen.ts`). Ohne gemeldete Version (noch nie verbunden) nichts davon; Entwicklungsstände ohne Versionsnummer bekommen alles. Meldet ein Player eine andere Version, werden die Manifeste neu gebaut (Trigger auf `player.version`). Neue Felder im Manifest bekommen künftig immer einen Eintrag in `AB_VERSION`.
- **Partitionen und Gesundheitsprüfung (Schritt 2, umgesetzt):** ESP 1 GB, System A (`infobildschirme-system-<Version>`) und B (`_empty`, frei für das nächste Update) je 6 GB, dann `/var`. Das Kernel-Paket hängt seine Systempartition über `root=PARTLABEL=…` ein; `build.sh` setzt Version in Partitionsname und Kernel-Parameter (Vorlagen in `os-image/repart/`, über eine erzeugte `--include`-Datei). Kernel-Pakete sind für apt gesperrt (`apt-mark hold`), auch heute schon nötig: Ein Kernel-Update von apt hätte Module für einen Kernel geliefert, der nicht läuft. Gesundheitsprüfung `infobildschirme-gesund` vor `boot-complete.target`: nur bei gezählten Startversuchen (EFI-Variable von systemd-boot), wartet bis 10 Minuten auf die Meldung des Agents (`/run/infobildschirme/gesund`: Oberfläche lebt und Gateway erreicht oder Manifest spielt), sonst Neustart. Wirksam wird das erst mit Schritt 3 (Updates setzen den Zähler).
- **Update-Paket und Einspielen (Schritt 3, umgesetzt):** `systemd-sysupdate` ist in Debian 13 nicht enthalten (weder im Paket `systemd` noch in den Backports, geprüft 12/2026); Backports-systemd oder ein eigener Bau hätten den Kern des Systems an Fremdquellen gehängt. Stattdessen schreibt `infobildschirme-agent update-einspielen` als eigener root-Dienst (abgestimmt): freie Partition über `/sys` (Name `_empty` oder `infobildschirme-system-*`, nicht die von `/`), Umbenennen mit `sfdisk`, Kernel-Paket als `infobildschirme-player_<Version>+3.efi` (Startzählung von systemd-boot, Gesundheitsprüfung aus Schritt 2 unverändert). Vertrauen: Wurzel-Zertifikat im Image statt aus der Kopplung (die liegt auf der Datenpartition, die der Agent beschreiben kann). Bis zur Verwaltung (Schritt 5) signiert die IT im Worker-Container (`update-cli signieren`); Einspielen von Hand per SSH.
- **Verteilung über das Gateway (Schritt 4, umgesetzt):** Das Manifest trägt den signierten Update-Umschlag (keine eigene Nachricht, keine eigene Abfrage; neue Freigabe = neue Manifest-Version). Die Dateien liegen im Medienspeicher unter ihrer SHA-256 und kommen über denselben fortsetzbaren Download wie Medien (`gateway_update_datei` prüft, dass das Manifest des Players sie nennt). Ring je Bildschirm (bleibt beim Gerätetausch), Vorgabe 2. Nach neuem Manifest-Zertifikat signiert der Worker freigegebene Umschläge neu (Inhalt gleich), sonst würden sie mit dem alten Zertifikat ungültig. Fenster 1–3 Uhr, weil der nächtliche Neustart um 3:30 ein laufendes Schreiben abbrechen würde. Zurückgesetzt erkennt der Agent am Zustand auf der Datenpartition: eingespielt, aber eine ältere Version läuft. Keine Wiederholung einer fehlgeschlagenen oder zurückgesetzten Version – sonst Endlosschleife aus Einspielen und Zurücksetzen.
- **Verwaltung › Updates (Schritt 5, umgesetzt):** Hochladen als eine tar-Datei (statt drei Dateien oder Ordner): ein Upload, eine Prüfsumme zum Abgleich mit dem Bau. Die Anwendung legt sie nur im Eingang ab (wie Medien); auspacken, prüfen und signieren macht der Worker (der Schlüssel liegt nur dort). Eigener tar-Leser ohne Abhängigkeit, der nur die drei erwarteten Dateien annimmt. Warnung vor dem nächsten Ring: übersprungen, vorige Freigabe jünger als 24 Stunden oder Fehler/Zurücksetzen im früheren Ring – nur Warnung, die IT entscheidet.
- Schritte: (1) Manifest je Player-Version, (2) Partitionen, Kernel-Pakete mit Startversuchen, Gesundheitsprüfung, Umstieg per Stick, (3) Update-Paket und Einspielen aus lokaler Datei, (4) Verteilung über das Gateway mit Rückmeldung, (5) Verwaltung: Updates, Ringe, Stand je Bildschirm.

## 2026-12 – Installations-Stick: „Gerät behalten“

- Neu bespielen bedeutete bisher: neue Kopplung in der Verwaltung und neue Anmeldung im VPN (neuer Peer). Das Gerät ist aber nur eine Handvoll Dateien auf der Datenpartition. Der Stick übernimmt sie jetzt auf Wunsch: Kopplung und Geräteschlüssel, Drehung und die Pfade aus `BEHALTEN` (Daten des VPN-Clients – herstellerneutral, steht nur in `os-image/lokal/bau.conf`). Medien und Manifest nicht: Ein übernommenes Manifest ließe den Agenten fehlende Medien nie nachladen (er fragt nur nach neuen Versionen).
- Gesichert wird in den Arbeitsspeicher **vor** dem Schreiben; fehlt etwas Nötiges, schreibt der Stick nichts. Nach dem Schreiben wird der Anmeldeschlüssel des neuen Images gelöscht, damit sich das Gerät nicht erneut anmeldet. Eigentümer der Dateien setzt `systemd-tmpfiles` beim Start (Benutzerkennungen können zwischen Images abweichen). Das WLAN kommt aus dem neuen Image, nicht vom alten Gerät (geänderte Zugangsdaten sollen gelten).
- Grundlage für den späteren Umstieg auf A/B-Updates ohne neue Registrierung; schon jetzt nutzbar, um Geräte auf eine neue Version zu bringen.

## 2026-12 – Drehung der Anzeige (Montage)

- Am Testgerät ließ sich ein hochkant montiertes Display nicht drehen: „Hochformat“ stellte nur die Inhalte um. Jetzt hat der Bildschirm eine **Montage** (Querformat, Hochformat 90°, Hochformat 270°, Querformat 180°); zwei Hochformat-Varianten, weil ein Display links- oder rechtsherum hängen kann. Die Datenbank erzwingt, dass Ausrichtung und Drehung zusammenpassen. Ändern nur mit Recht „verwaltung“ (IT), mit Protokoll.
- Gedreht wird im Kiosk: Der Agent schreibt die Drehung aus dem Manifest nach `/var/lib/infobildschirme-anzeige/drehung` (nur die Gradzahl, für den Kiosk lesbar) und startet den Kiosk bei einer Änderung neu; das Startskript dreht alle Ausgänge mit `wlr-randr` (cage unterstützt wlr-output-management; eine eigene Drehoption von cage ist für die Version in Debian 13 nicht dokumentiert).
- Im Manifest steht `drehung` nur, wenn sie nicht 0 ist – ältere Player mit Querformat-Displays laufen unverändert weiter.
- Vor der Kopplung kennt das Gerät seine Drehung nicht und zeigt den Code ungedreht (mit der Person abgestimmt: hinnehmen). Startbild und Textkonsole bleiben ungedreht.
- Zu prüfen im Pilot: Ein gedrehtes Bild muss der Kiosk selbst drehen (keine direkte Ausgabe) – Videoleistung auf dem N150.

## 2026-12 – Vorlagen „Fokus“ und „Heute“ (Etappe 2b)

- **Manifest:** Vorlagen-Folien tragen nur ihre Einstellungen; die Daten kommen als Schnappschuss `spielplan` ins Manifest (Termine der Anzeigegruppen der Gruppe ab heute 0 Uhr für 30 Tage, die nötigen Produktionen, Bilder nur für Fokus-Folien mit Bild). Der Player berechnet daraus selbst, was gilt – vergangene Termine fallen weg, auch offline. Das Feld fehlt, solange keine Vorlage eingeplant ist: Ältere Player (Agent und Oberfläche vor 0.7.0) lehnen Manifeste mit Vorlagen ab und behalten den letzten Stand; ohne Vorlagen laufen sie unverändert weiter. Zeitstempel ist der letzte Abruf mit Änderungen, damit sich die Version nicht alle 5 Minuten ändert.
- **Bilder der API:** einmal geladen über denselben SSRF-geschützten Abruf wie die API (höchstens 20 MB, 30 s, nur JPEG/PNG/WebP, Inhalt mit sharp geprüft), sofort in die Bildbereiche der Vorlage geschnitten (quer 730 × 1080, hoch 1080 × 768) und als Datei abgelegt. Die API liefert keinen Fokuspunkt; der Ausschnitt folgt dem auffälligsten Bildteil (sharp „attention“). Nur aktive Produktionen mit kommenden Terminen, 40 je Lauf; nach einem Fehler neuer Versuch nach 6 Stunden, ein funktionierendes altes Bild bleibt bis dahin. Ein eigenes Ersatzbild und die Warnung bei zu kleinem Bild (Spec 8.1) folgen.
- **Was erscheint:** Kartenstatus nur „Ausverkauft“ und „Restkarten“ (andere Werte der API, z. B. „Tickets“, nicht). Hinweis am Termin: der kurzfristige Hinweis der API, sonst die Terminart außer „Vorstellung“ (die Regeln je Terminart, Spec 8.1, folgen). Spielstätte im Kopf von Fokus nur, wenn alle gezeigten Termine dort sind. Leitungsteam: höchstens 4 Rollen. Die Besetzung zeigt die Vorlage nicht (Design-Bausteine „ScreenFocus“ ohne Besetzung). Bildnachweis mit „Foto: “ in 22 px neben dem Bild, nie darauf (Design-Bausteine).
- **Heute:** zeigt nur Vorstellungen, die noch nicht begonnen haben; der Tag richtet sich nach Europe/Berlin. Mehr Zeilen als Platz (quer 8, hoch 16): Seiten teilen sich die Dauer der Folie.
- **Ohne Inhalt:** Fokus ohne kommende Termine – überspringen (Vorgabe) oder ohne Termine zeigen; Heute ohne weitere Vorstellung – Hinweis (Vorgabe) oder überspringen. Eine Produktion, die nicht mehr in der API ist, wird immer übersprungen; die Verwaltung zeigt dazu einen Hinweis an der Folie. Bleibt keine Folie übrig, kommt der Rückfall.
- **Überschreiben:** In v1 nur Titel und Untertitel (Fokus). Weitere Felder bei Bedarf.
- **Offen (Design, erledigt mit 0.28.0 über den „Fuß“ der Darstellung):** Die Adresse unten rechts aus „ScreenFocus“ hat keine Datenquelle (weder API noch Einstellung) und fehlt deshalb; das Logo kommt vom Gerät wie beim Rückfall. Eine Vorschau der Vorlagen in der Verwaltung folgt mit dem Playlist-Assistenten.

## 2026-12 – Installations-Stick für eMMC-Geräte

- Fest verlöteter eMMC ließ sich bisher nur mit Live-Linux, zweitem Stick und `dd` von Hand bespielen – fehleranfällig (falsches Ziel) und nichts für Kolleginnen und Kollegen vor Ort. Auf Wunsch der Person: ein eigener Stick aus demselben Bau (`build.sh --installer`), nicht Ventoy (wäre schneller, aber weiter von Hand und mit offener Frage, ob das Live-System die Stick-Partition einhängt).
- Eigenes kleines Image (`os-image/installer/`, mkosi, nur Kernel, systemd, zstd) statt eines Modus im Player-Image: Das Player-Image vom Stick zu starten und sich selbst zu kopieren, würde den Zustand nach dem ersten Start mitkopieren (vergrößerte Partition, verbrauchter VPN-Schlüssel, Geräteschlüssel).
- Ziele nur eingebaute Datenträger: alles unter einem USB-Gerät ausgeschlossen (damit nie der Stick selbst), dazu Boot-/RPMB-Bereiche des eMMC, schreibgeschützte und Partitionen. Schreiben erst nach Eingabe „JA“; danach Prüfsumme vom Datenträger statt aus dem Zwischenspeicher. Eingaben nur „JA“ und Ziffern – auf deutscher und US-Tastatur gleich, deshalb kein Tastaturlayout im Stick.
- Der Stick enthält das Player-Image samt Geheimnissen – Umgang wie mit dem Image. Er selbst ist schreibgeschützt eingehängt und bleibt unverändert.
- Nicht geprüft in der Entwicklungsumgebung (kein mkosi/Root): Start vom USB-Stick und Erkennung des eMMC. Treiber für USB-Speicher stehen deshalb ausdrücklich im initrd.

## 2026-12 – WLAN am Player (WPA2-PSK, zum Testen)

- Die Spec sieht LAN vor, WLAN nur als Notlösung. Auf Wunsch der Person: WLAN mit SSID und WPA2-Passwort aus `os-image/lokal/bau.conf`, nicht im Repository. Umsetzung mit `iwd` (klein, eigene Schlüsselablage) und DHCP über das vorhandene systemd-networkd statt NetworkManager.
- Ins Image kommt der abgeleitete Schlüssel (PBKDF2, wie WPA2 ihn selbst bildet), nicht das Passwort. Das schützt nur das Passwort selbst (falls es woanders auch gilt); der Schlüssel reicht für den Zugang zum WLAN. Deshalb: Image wie ein Geheimnis behandeln, eigenes WLAN/VLAN für Player empfohlen.
- Kabel hat Vorrang (Routen-Metrik), beide dürfen gleichzeitig verbunden sein. Funk-Region fest DE. Kein 802.1X/Enterprise – bräuchte Zertifikate je Gerät.
- Geräte-Info: Schritt „Netzwerkkabel“ heißt jetzt „Netzwerk“, gilt auch mit WLAN als erfüllt und zeigt Name und Signalstärke; den Namen des WLANs bekommt der Agent aus `/etc/infobildschirme/wlan.env`, die Signalstärke aus `/proc/net/wireless` (ohne Rechte).

## 2026-12 – Spielplan-API: feste Zuordnung, Anzeigegruppen, Einlass

- Die Beispiel-Antwort und das JSON-Schema der API liegen vor. Statt einer Seite, auf der die IT API-Felder zuordnet (Spec 8.2 alt), ist die Zuordnung **fest im Code** (`spielplan/adapter.ts`): Das Schema steht fest, eine Oberfläche dafür wäre viel Aufwand für seltene Änderungen. Die Seite „Datenquelle“ zeigt Stand, Abruf-Protokoll, Abdeckung je Feld und Vorschau. Mit der Person abgestimmt.
- Die Antwort hält sich nicht überall an ihr Schema (z. B. `category_id` als Zahl): Der Adapter liest tolerant, ignoriert unbekannte Felder und überspringt einzelne unlesbare Produktionen oder Termine (gezählt im Protokoll) statt den ganzen Abruf zu verwerfen. HTML in Texten wird zu Klartext; nur `http(s)`-Bilder.
- Keine Produktions-ID in der API: Schlüssel aus Titel, Untertitel und Kategorie. Gleicher Schlüssel zweimal ergibt eine Produktion mit allen Terminen. Offener Punkt beim Hersteller der API.
- Besetzung aus `cast`; fehlt sie, aus dem Eintrag „Cast“ im Leitungsteam. Das Leitungsteam ohne „Cast“.
- **Anzeigegruppen** (`show_in_display_groups`) steuern, welche Termine eine Bildschirmgruppe zeigt; die IT ordnet sie je Gruppe zu. Mit der Person abgestimmt.
- **Einlass** liefert die API nicht: fester Vorlauf je Bereich (kommt mit den Zeitplänen „aus dem Spielplan“). Mit der Person abgestimmt.
- Abruf ohne Anmeldung; die **Adresse trägt die IT in der Verwaltung ein** (auf Wunsch der Person), `SPIELPLAN_URL` ist nur der Startwert ohne Eintrag. Weil die Oberfläche damit bestimmt, was der Worker abruft (SSRF), prüft er jede Verbindung: nur `http(s)`, keine Zugangsdaten, gesperrt sind Loopback, `0.0.0.0/8`, Link-Local (`169.254/16`, `fe80::/10`, dort liegen Cloud-Metadaten), Multicast – geprüft an der tatsächlich verwendeten IP (eigener DNS-Lookup bei der Verbindung, gegen DNS-Rebinding) und bei jeder Weiterleitung (höchstens 3). Interne Netze bleiben erlaubt, falls die API intern läuft. Loopback nur für die E2E-Tests (`SPIELPLAN_ERLAUBE_LOOPBACK=1`). Antwort höchstens 50 MB und 60 s; Plausibilitätsprüfung wie Spec 8.1; Abruf-Protokoll 30 Tage. Die Spielplan-Daten haben keinen Bereich (gelten für alle) und sind für die App nur lesbar; schreiben darf nur der Worker.
- Bilder der API werden noch nicht geladen und umgerechnet – das kommt mit den Vorlagen (Etappe 2, nächster Schritt).

## 2026-12 – Deutsches Tastaturlayout am Player

- `Keymap=de` in `mkosi.conf` wirkte nicht: Ohne Tastaturtabellen im Image bleibt die Konsole still beim US-Layout. Jetzt Pakete `kbd` und `console-data`, `/etc/vconsole.conf` mit `de-latin1-nodeadkeys` (ohne Tottasten, für Befehle angenehmer) und für die Kiosk-Oberfläche `XKB_DEFAULT_LAYOUT=de`/`nodeadkeys`. `mkosi.postinst.chroot` lässt den Bau scheitern, wenn die Tabelle fehlt – so fällt ein falsches Paket beim Bau auf, nicht am Gerät. Nachtrag: `/etc/vconsole.conf` schreibt ebenfalls `mkosi.postinst.chroot` und ersetzt dabei den Verweis, den Debian auf `/etc/default/keyboard` anlegt – als Datei aus `dateien/` scheiterte das Kopieren am leeren Verweis.

## 2026-12 – Früh startende Dienste warten auf /var

- Am Testgerät brach `systemd-resolved` beim Start mit 226/NAMESPACE ab: Er startet vor `local-fs.target`, richtet `PrivateTmp` ein und braucht dafür `/var/tmp` – das liegt auf der eigenen Datenpartition, die zu dem Zeitpunkt noch nicht eingehängt ist, und auf der schreibgeschützten Wurzel lässt es sich nicht anlegen. Gleiches gilt für `systemd-timesyncd`. Lösung: Drop-in `RequiresMountsFor=/var/tmp` für beide (statt leerer Verzeichnisse auf der Wurzel, damit die Dienste wirklich die Datenpartition sehen). `test.sh` prüft das.
- Systempartition mit `GrowFileSystem=no`: Sie ist fest und schreibgeschützt; das Vergrößern scheiterte nur.

## 2026-12 – Prüfkette in der Geräte-Info

- Die Geräte-Info zeigte nur den letzten Fehler; ob Netz, Firewall, VPN oder Server schuld ist, blieb offen. Jetzt eine Prüfkette in fester Reihenfolge (Kabel → IP → Router → DNS → Uhrzeit → VPN-Server → VPN-Anmeldung → VPN-Verbindung → Verwaltung → Kopplung → Gateway). Der erste Fehler beendet die Kette und nennt einen festen Handlungshinweis; die Uhr ist nur Warnung, weil der Rest trotzdem prüfbar ist. Entwurf mit der Person abgestimmt.
- Aktive Tests nur gegen Adressen aus der Konfiguration (Verwaltung, `VPN_SERVER`), jeweils mit Zeitgrenze; beim Öffnen, mit `T` und alle 30 s solange offen, nicht im Hintergrund. Die DNS-Probe fragt einen Namen, der ohne VPN auflösbar sein muss (VPN-Server, ohne VPN die Verwaltung). Den Router „anpingen“ würde Rohsockets bzw. zusätzliche Rechte brauchen – weggelassen.
- Grund einer gescheiterten VPN-Anmeldung: Ein Wrapper (`infobildschirme-vpn-anmelden`) startet das lokale Skript, gibt dessen Ausgabe wie bisher ins Journal und schreibt bei Fehler **eine** Zeile nach `/run/infobildschirme-vpn/fehler` – gewählt aus festen Mustern in `/etc/infobildschirme/vpn-fehler.conf`, nie die Rohausgabe. Bewusst nicht der Weg über `systemd-journal` für den Agenten: der dürfte dann alle Protokolle lesen. Die mitgelieferten Muster sind allgemeine Fehlerwörter, kein Hersteller; eigene Muster kommen über `os-image/lokal/`.
- Verlauf im Speicher des Agenten (letzte 10 Ereignisse), nicht auf der Platte. Der „Code für Ticket“ aus dem Entwurf kommt später, er braucht eine bestehende Verbindung.

## 2026-12 – Uhrzeit in der Geräte-Info

- Eine falsche Uhr lässt jedes Zertifikat ungültig erscheinen; die Geräte-Info zeigt deshalb Datum, Uhrzeit (Europe/Berlin) und ob der Kernel die Uhr als abgeglichen meldet (`adjtimex` ohne Änderung, `STA_UNSYNC` – dieselbe Quelle wie `timedatectl`; keine Rechte, keine Abhängigkeit). Bei Zertifikatsfehler und nicht abgeglichener Uhr der Hinweis „Uhrzeit prüfen (NTP, UDP 123)“. Den NTP-Server zeigt sie nicht. Mit der Person abgestimmt.

## 2026-12 – VPN-Zustand in der Geräte-Info

- Fehlt am Player die VPN-Verbindung, war ohne Journal nicht zu sehen, ob die Anmeldung, der Dienst oder die Verbindung das Problem ist. Die Geräte-Info zeigt jetzt eine Zeile „VPN“, in dieser Reihenfolge geprüft: Dienst vorhanden und aktiv → Anmeldung noch offen (Verzeichnis `/var/lib/infobildschirme-vpn` existiert; Zahl der fehlgeschlagenen Versuche aus `NRestarts` des Anmeldedienstes) → Schnittstelle mit Adresse. Mit der Person abgestimmt.
- Allgemein gehalten wie der übrige VPN-Baustein: `build.sh` schreibt `VPN_DIENSTE` und `VPN_SCHNITTSTELLE` aus `bau.conf` nach `/etc/infobildschirme/vpn.env`; Bau und Agent prüfen die Namen. Der Agent fragt systemd mit `systemctl show` (ohne zusätzliche Rechte), liest weder Protokolle noch Anmeldedaten. Produkt-eigene Details (z. B. Status-Befehle des Clients) bewusst nicht: das würde das Repo an einen Hersteller binden und Rohtexte anzeigen.

## 2026-12 – Werkzeugbaum für das Player-Image aus Debian stable

- Der Bau im Container lässt mkosi einen eigenen Werkzeugbaum anlegen. mkosi nimmt dafür standardmäßig Debian testing; dort wurde am 7.12.2026 `dnf` entfernt, das mkosi für den Baum verlangt, und der Bau brach ab. Jetzt `--tools-tree-release=trixie`: stabil und passend zum Image (ebenfalls trixie).

## 2026-12 – Geräte-Info am Player (Strg+Alt+I)

- Hängt ein Player bei „Verbindung zum Server wird aufgebaut …“, sah die IT vor Ort nichts, ohne per SSH (über das VPN, das dann oft selbst fehlt) heranzukommen. Jetzt blendet `Strg+Alt+I` über jeder Anzeige ein Infofeld ein: Rechnername, Schnittstellen mit IP und MAC, Router, Server- und Gateway-Adresse, Kopplung, Verbindung, letzter Fehler mit Zeit, Versionen. Mit der Person abgestimmt.
- Fehler in festen deutschen Texten (DNS, abgelehnt, keine Route, Zeitüberschreitung, Zertifikat, HTTP-Status), nie der Rohtext der Ausnahme; der Agent liefert sie über `GET /api/diagnose` am lokalen Server (nur Loopback, wie alles dort). Keine Geheimnisse im Feld: kein Schlüssel, kein Token, kein Kopplungscode.
- Schließt mit derselben Kombination, `Esc` oder nach einer Minute ohne Taste, damit es nicht versehentlich stehen bleibt. Wer eine Tastatur anschließt, sieht damit Netzdaten des Geräts – das ist vor Ort ohnehin per BIOS bzw. am Switch zu sehen; die Entwicklerwerkzeuge von Chromium sind dafür jetzt per Richtlinie gesperrt.
- Der Agent braucht dafür `AF_NETLINK` (Go liest Schnittstellen über Netlink).
- Das Startbild zeigt beim Herunterfahren und Neustarten jetzt einen eigenen Text statt „System startet …“.

## 2026-12 – Rechnername aus der MAC, Chromium ohne Übersetzung

- Bisher hießen alle Player `player`; im VPN und beim DHCP-Server waren sie nicht auseinanderzuhalten. Jetzt `player-` und die letzten vier Hex-Stellen der MAC der ersten kabelgebundenen Netzwerkkarte (nach Name sortiert, ohne lo, VPN und WLAN). Mit der Person abgestimmt. 65.536 Namen: eine Doppelung ist bei der Gerätezahl sehr unwahrscheinlich, aber möglich – dann von Hand umbenennen.
- Gesetzt bei jedem Start vor dem Netz direkt im Kernel (`/proc/sys/kernel/hostname`), weil die Systempartition schreibgeschützt ist und D-Bus so früh noch nicht läuft. `/etc/hostname` bleibt `player` als Rückfall; DHCP darf den Namen nicht überschreiben (`UseHostname=no`).
- Chromium zeigte die Übersetzungs-Leiste: `--disable-translate` wirkt in aktuellen Versionen nicht mehr. Jetzt Richtlinie `TranslateEnabled=false` (dazu Anmeldung, Synchronisation, Passwort-Manager, Autofill und Rechtschreibprüfung aus), außerdem `--lang=de`.

## 2026-12 – Startbild mit Statuszeile am Player

- Bisher blieb der Bildschirm vom BIOS-Logo bis zum Kiosk schwarz – auch wenn der Start scheiterte. Jetzt zeigt Plymouth ein eigenes Thema: weißer Grund, Logo, eine Statuszeile. Mit der Person abgestimmt.
- Logo aus `os-image/lokal/`, beim Bau mit sharp (aus `apps/server`) in PNG umgewandelt, weil Plymouth kein SVG kann. Ohne Logo nur die Statuszeile.
- Statuszeilen setzt `/usr/local/bin/infobildschirme-startstatus` aus den Diensten (Netz, VPN-Anmeldung, Kiosk). Bei `emergency`/`rescue` bleibt das Startbild mit „Startfehler – bitte IT informieren“ stehen, statt auf die Konsole zu wechseln (root ist ohnehin gesperrt).
- Der Kiosk beendet Plymouth mit `--retain-splash`, damit bis zum ersten Bild von cage keine schwarze Lücke entsteht; `plymouth-quit.service` ebenso.
- Plymouth läuft erst nach dem Wechsel aus der initrd (die initrd von mkosi enthält es nicht); davor ist der Bildschirm wenige Sekunden leer.

## 2026-12 – sudo ohne Passwort für die IT am Player

- Die Gruppe `it-admin` darf auf dem Player per `sudo` ohne Passwort alles als root (`/etc/sudoers.d/infobildschirme-it-admin`, Modus `0440`). Mit der Person abgestimmt. Ohne Root-Rechte wären Wartung und Testplan am Gerät nicht möglich (Updates prüfen, Dienste neu starten, Systempartition für Reparaturen beschreibbar machen); nur ein neues Image hätte geholfen.
- Ohne Passwort, weil ein Passwort im Image stünde und auf allen Geräten gleich wäre. Schutz geben Anmeldung nur mit SSH-Schlüssel, nur über das VPN und nur für `it-admin`; ein erbeuteter IT-Schlüssel bedeutet damit Root-Rechte auf den Playern. Jeder `sudo`-Aufruf steht im Journal.
- Zusätzlich empfohlen: das IT-Konto in `systemd-journal`, damit Protokolle ohne `sudo` lesbar sind (Konto in `os-image/lokal/`).

## 2026-12 – Versions-Tags legt GitHub selbst an

- `.github/workflows/release.yml` läuft nach jedem Merge in `main`. Ist die Version in `package.json` neu (kein Tag `v<Version>`), legt er den Tag auf dem Merge-Commit an, erstellt ein GitHub-Release mit dem Abschnitt aus `CHANGELOG.md` und startet den Image-Bau für den Tag. Mit der Person abgestimmt; bisher hat sie den Tag von Hand angelegt, weil die Arbeitsumgebung von Claude keine Tags anlegen darf.
- Ein Tag, den ein Workflow mit `GITHUB_TOKEN` anlegt, löst keine weiteren Workflows aus; deshalb startet der Workflow `image.yml` ausdrücklich (`workflow_dispatch` ist davon ausgenommen).
- Fehlt der Abschnitt im CHANGELOG, bricht der Workflow ab, bevor er etwas anlegt. Rechte `contents: write` und `actions: write` nur in diesem Job.
- Schlägt nur der Image-Bau fehl, lässt er sich unter Actions → Container-Image von Hand für den Tag nachholen; ein erneuter Lauf von `release.yml` überspringt einen vorhandenen Tag.

## 2026-12 – Player-Image ohne Debian-Rechner bauen

- `os-image/build-im-container.sh` baut das Image in einem Docker-Container (Debian 13 mit Node 24, Go, mkosi; `--privileged`). Damit reicht Docker unter Linux, Windows (WSL2) oder macOS. Mit der Person abgestimmt; Alternativen waren ein Bau in GitHub Actions (bräuchte einen Weg, Einstellungen erst nach dem Bau aufs Gerät zu bringen) und eine Debian-VM.
- Im Container wird ein Klon des eingecheckten Stands gebaut (Repository nur lesend eingebunden), damit keine Dateien von root im Arbeitsverzeichnis landen und der Bau nachvollziehbar bleibt. mkosi nutzt dort einen eigenen Werkzeugbaum (`--tools-tree=default`).
- Lokale Einstellungen (Server-Adresse, VPN-Netz, SSH-Schlüssel, Logo) liegen in `os-image/lokal/` außerhalb der Versionierung. Bisher wurden versionierte Dateien vor dem Bau von Hand geändert – mit dem Risiko, sie zu committen.
- `mkosi.extra/` heißt jetzt `dateien/`: `build.sh` setzt einen einzigen Dateibaum in fester Reihenfolge zusammen (Vorgaben, Agent und Oberfläche, lokale Einstellungen). Den Ordner `mkosi.extra/` würde mkosi sonst zusätzlich und in eigener Reihenfolge einlesen.

## 2026-12 – VPN-Client auf dem Player, ohne Produkt im Repository

- Jeder Player kann selbst Teil des VPN sein (mit der Person abgestimmt; Alternative war ein Routing-Peer im Netz der Player). Vorteil: SSH für die IT von überall, Gateway und Verwaltung können nur im VPN erreichbar sein, die Regeln des VPN gelten auch für die Player.
- Das Repository ist öffentlich. Welcher Client eingesetzt wird, steht deshalb nur in `os-image/lokal/` (Paketquelle, Pakete, Dienste, Anmeldeskript); im Repository liegen allgemeine Bausteine: Pakete und Paketquelle für mkosi (`--package`, `--sandbox-tree`), Preset für die Dienste, Firewall-Regel an der Markierung `# VPN-REGELN`, Dienst `infobildschirme-vpn-anmelden`.
- Anmeldung einmalig beim ersten Start, Wiederholung jede Minute; danach werden Skript und Schlüssel gelöscht. Das Verzeichnis `/var/lib/infobildschirme-vpn` gehört root (`0700`), getrennt von `/var/lib/infobildschirme` des Agent-Kontos – sonst könnte der Agent ein Skript unterschieben, das als root läuft.
- Der Anmeldeschlüssel steckt in jedem gebauten Image: kurzlebig und für wenige Geräte ausstellen, Gruppe automatisch zuweisen, Image nach dem Ausrollen löschen.
- Eingehend über die VPN-Schnittstelle nur SSH, dazu optional ein UDP-Port für direkte Verbindungen. Werte aus `bau.conf` prüft `build.sh` auf erlaubte Zeichen.
- `os-image/test.sh` prüft den Zusammenbau ohne Go, pnpm und mkosi (in der CI mit shellcheck). Gebaut und am Gerät getestet ist das Image weiterhin nicht.
- WLAN bleibt vorerst weg (Entscheidung der Person).
## 2026-12 – Server-Zertifikate erneuert der Worker selbst

- Gateway-Zertifikat und Zertifikat der Manifest-Signatur stellt der Worker mit der Zwischen-CA aus: beim ersten Start und danach 30 Tage vor Ablauf (Auftrag `zertifikate.pruefen`, täglich und beim Start). Bisher erneuerte die IT beide jährlich von Hand mit dem CA-Werkzeug; mit der Person abgestimmt, Spec 3.2, 15.2, 15.3 angepasst.
- Begründung: Der Schlüssel der Zwischen-CA liegt ohnehin auf dem Server (Gerätezertifikate). Die Automatik legt keinen zusätzlichen Schlüssel offen und vermeidet, dass nach einem Jahr Gateway oder Manifeste ausfallen.
- Ablage im Volume `zertifikate` statt in Docker-Secrets (Worker schreibt, Gateway liest). Nicht in der Sicherung, weil es jederzeit neu entsteht. Die Secrets `gateway_tls_key` und `manifest_signatur_key` und die Befehle `ca gateway`/`ca manifest` entfallen.
- Das Gateway prüft alle 5 Minuten, ob ein neues Zertifikat da ist, und übernimmt es ohne Neustart (`setSecureContext`); bestehende Verbindungen bleiben. Beim ersten Start wartet es bis zu 2 Minuten auf den Worker.
- Neu ausgestellt wird auch bei geändertem Hostnamen in `GATEWAY_URL` und nach einem Wechsel der Zwischen-CA. Nie, wenn ein neues Zertifikat nicht länger gälte (Ende der Zwischen-CA) – sonst täglich neu.
- Der Agent holt ein neu signiertes Manifest nicht extra ab, solange sich der Inhalt nicht ändert: Ein gespeichertes Manifest wurde beim Empfang geprüft und spielt auch nach Ablauf seines Zertifikats weiter.
- Stand in `server_zertifikate`, geschrieben nur über `server_zertifikat_melden` (mit Protokoll). Warnung in der Übersicht für die Verwaltung: 14 Tage vor Ablauf, Zwischen-CA 6 Monate vorher. Eine Kennzahl fürs Monitoring kommt mit dem Prometheus-Endpunkt (Etappe 3).
- Die Zwischen-CA bleibt Handarbeit (Wurzel-Schlüssel offline).

## 2026-12 – Container-Image in der Registry

- `.github/workflows/image.yml` baut `deploy/Dockerfile` bei jedem PR (nur Prüfung mit Rauchtest), bei jedem Merge in `main` (`:main`, `:sha-<commit>`) und bei jedem Versions-Tag (`:1.2.3`, `:1.2`) und lädt nach `ghcr.io/extrempro/infobildschirme`. Kein `:latest`: Der Betrieb nennt die Version ausdrücklich in `IMAGE`.
- Nur Docker vom Runner und das `GITHUB_TOKEN` des Laufs (Recht `packages: write` nur in diesem Job), keine Actions von Dritten – weniger Lieferkette. Auf Build-Cache wird dafür verzichtet.
- Ein Image zu einem vorhandenen Tag lässt sich von Hand nachbauen (`workflow_dispatch` mit Version), etwa für `v0.1.0`.

## 2026-12 – Player: Agent, Oberfläche, Image (Phase 5)

**Mit der Person abgestimmt**
- **Geräteschlüssel:** jetzt als Datei (EC P-256, Modus 0600, eigenes Konto) hinter der Schnittstelle `keystore.Store`; die TPM-Anbindung folgt im Pilot mit echter Hardware. Die Gerätekennung ist bis dahin der SHA-256 des öffentlichen Schlüssels statt des Endorsement-Schlüssels.
- **Schreibschutz und Updates:** Die Systempartition ist schreibgeschützt eingehängt (kein flüchtiges Overlay); apt hängt sie nur während `dpkg` schreibbar ein, `/var` liegt auf einer eigenen Partition. So bleiben `unattended-upgrades` erhalten. Spec 3.3 angepasst.
- **Nacht-Fenster:** im Agent eingebaut (Videos ab 50 MB nur 1–5 Uhr, Erstbefüllung sofort), aber **abgeschaltet** (`INFOBILDSCHIRME_NIGHT_ONLY=0`), bis die Verwaltung „sofort“ anbietet. Spec 6.5 ergänzt.
- **Logo im Rückfall:** neutrales Zeichen im Repository; liegt auf dem Gerät `/etc/infobildschirme/logo.svg`, wird diese Datei gezeigt.

**Agent**
- Go nur mit der Standardbibliothek, auch der WebSocket-Client (`agent/internal/ws`, etwa 250 Zeilen: Text, Ping/Pong, Close, Fragmente). Grund: keine Fremdmodule auf dem Gerät, keine Lieferkette zu pflegen. Getestet gegen einen eigenen Test-Server und im Zusammenspiel gegen das echte Gateway (`ws`).
- Der Agent prüft vom Manifest, was er selbst braucht (Kette, Signatur, Version, Schema-Nummer, Dateiliste); das vollständige Schema prüft die Oberfläche mit `packages/manifest`. Ein ungültiges Manifest ersetzt nie den laufenden Stand.
- Das gespeicherte Manifest wird beim Start nicht erneut gegen die Zertifikatslaufzeit geprüft: Ein Player, der lange ohne Netz war, spielt weiter.
- Dateien, die kein Manifest mehr braucht, werden nach 7 Tagen gelöscht, bei knappem Speicher sofort (Spec 6.5).
- Lokaler Server nur auf Loopback, zusätzlich Prüfung des `Host`-Headers; `POST /api/lebenszeichen` nur als JSON von derselben Herkunft.
- Display aus/an (`cec-ctl`), Neustart und Kiosk-Neustart (`systemctl`) sind **fest hinterlegte Programme** ohne Shell; die Einstellungen schalten sie nur ein und nennen das CEC-Gerät (`/dev/cecN`, geprüft). Frei einstellbare Befehle gibt es bewusst nicht. Ob die Mini-PCs HDMI-CEC können, zeigt der Pilot; ohne CEC bleibt das Bild in der Abschaltzeit schwarz. Steuerung per LAN/RS-232 des Displays käme als eigene Aktion hinzu.
- Der WebSocket-Handshake verlangt SHA-1 (RFC 6455). Dafür steht an genau einer Stelle eine begründete Ausnahme für Semgrep (`nosemgrep`), sonst sind alle Funde behoben.
- Eine Quelle für „was läuft“: Die Oberfläche rechnet mit `packages/schedule` und meldet dem Agent ihren Zustand; der Agent rechnet den Zeitplan nicht nach.

**Oberfläche**
- Eigene statische Svelte-App (kein SvelteKit), vom Agent ausgeliefert, strikte CSP. Fragt alle 2 Sekunden den Status ab (localhost) statt einer dauerhaften Verbindung.
- Bilder füllen den Bildschirm (vom Server passend zugeschnitten), Videos behalten ihr Format. Eine einzelne Bild-Folie bleibt stehen, ein einzelnes Video läuft in Schleife.
- Ist keine Datei einer Playlist abspielbar, zeigt sie eine Minute den Rückfall und versucht es dann erneut.
- E2E mit Chrome statt Playwrights Chromium, weil dieses kein H.264 abspielt.

**Gateway**
- Dateien über `GET /v1/dateien/<sha256>`, nur aus dem aktuellen Manifest des Bildschirms (`gateway_datei`), mit `Range` zum Fortsetzen; 600 Anfragen je Player und Minute. Das Gateway hat die Medienablage nur lesend.

**Image**
- `mkosi` mit Debian trixie; `cage` 0.2.0 aus Debian reicht (Bericht in `os-image/README.md`). Das Image ist **noch nicht gebaut und nicht auf Hardware geprüft**.
- `svelte-check` für die Player-Oberfläche läuft über die Installation der Server-App: Eine zweite Installation scheiterte an der pnpm-Regel `trustPolicy: no-downgrade` (chokidar 4.0.3 ohne Provenienz); die Regel bleibt unverändert.

## 2026-12 – Medien, Playlists, Manifest (Phase 4)

**Hintergrundaufträge**
- pg-boss läuft **nur im Worker**. Der Server spricht nie mit pg-boss: Trigger melden neue Medien (`signage_medien`) und geänderte Inhalte (`signage_inhalte`, je Anweisung) per `NOTIFY`, der Worker hört mit `LISTEN` zu und legt die Aufträge an. So braucht die Anwendungsrolle keine Rechte am pg-boss-Schema.
- Der Worker richtet als Eigentümer beim Start das Schema `pgboss` und die Warteschlangen ein (wie die Migrationen) und arbeitet danach mit der eigenen Anmelde-Rolle `signage_wk` (Mitglied nur von `signage_jobs`, nicht von `signage_rw`). Diese Rolle liest Inhalte, Gruppen und Bildschirme aller Bereiche (eigene RLS-Richtlinien `…_worker`) und schreibt nur Status und Meldung der Medien (Spaltenrechte), Varianten, Dateien und Manifeste.
- Nach einem Neustart setzt der Worker Medien in „in_arbeit“ auf „neu“ zurück und holt verpasste Aufträge nach. Das setzt **einen** Worker voraus (wie bisher).
- `manifest.bauen` wird mit `sendDebounced` (3 s) gebündelt und baut die Manifeste aller aktiven Bildschirme. Ein Manifest bekommt nur eine neue Version, wenn sich sein Inhalt ändert; dann meldet ein Trigger dem Gateway die neue Version.
- Neu gegenüber Spec 15.3: `anmeldung.aufraeumen` (stündlich, abgelaufene Sitzungen und Anmeldevorgänge) und `dateien.aufraeumen` (täglich, Dateien ohne Medium und Variante nach einem Tag, Reste abgebrochener Uploads). Spec ergänzt.

**Medienablage**
- Docker-Volume `medien` (`MEDIEN_PFAD`), Dateien nach SHA-256: `dateien/ab/abcd…`. Uploads laufen in `eingang/`, die Arbeit des Workers in `arbeit/` auf demselben Volume (große Videos nicht im tmpfs).
- Tabellen: `dateien` (nach SHA-256, ohne Bereich, Zugriff nur über Medien), `medien` (Bereich, Name, Fokuspunkt, Status) und `medien_varianten` (quer, hoch, vorschau). Das weicht von der Skizze in Spec 18 ab (dort Varianten und Fokuspunkt an `dateien`), weil dieselbe Datei in mehreren Bereichen vorkommen kann. Spec 18 angepasst.
- Upload als **Rohdaten** (`application/octet-stream`, kein Multipart) an `/inhalte/medien/hochladen`: wird beim Empfang gehasht, die Art am Inhalt erkannt (JPEG, PNG, WebP, MP4/MOV, WebM; kein HEIC/SVG/PDF). Grenzen: Bilder 50 MB, Videos 2.048 MB (`MEDIEN_MAX_BILD_MB`, `MEDIEN_MAX_VIDEO_MB`). Nach Überschreiten liest der Server noch bis 32 MB weiter (ohne zu speichern), damit der Browser die Meldung bekommt. Alle anderen Anfragen begrenzt der Server auf 1 MiB, weil `BODY_SIZE_LIMIT` für den Upload aufgehoben ist.
- Bilder: Zuschnitt quer 1920 × 1080 und hoch 1080 × 1920 um den Fokuspunkt (Vorgabe Mitte), EXIF-Drehung angewendet, Metadaten entfernt, WebP. Kleinere Bilder werden vergrößert, die Oberfläche weist darauf hin.
- Videos: erste Videospur, Ton/Untertitel/Metadaten entfernt, H.264 High, yuv420p, höchstens 1920 × 1080 (hochkant 1080 × 1920), höchstens 60 Bilder/s, nicht vergrößert, `faststart`, höchstens 30 Minuten. Ein Video hat **eine** Fassung in seiner Ausrichtung; die andere Ausrichtung überspringt es (Spec 7.2).
- Ein neuer Fokuspunkt setzt das Medium auf „neu“; bis die neuen Zuschnitte fertig sind, laufen die alten weiter.

**Manifest und Signatur**
- Signatur: ECDSA P-256 mit SHA-256 (DER, base64) über die UTF-8-Bytes des Manifest-Textes. Der Umschlag trägt `inhalt` als Text, damit der Player genau die signierten Bytes prüft (kein Kanonisieren im Go-Agent). `version` = erste 32 Hex-Zeichen des SHA-256 von `inhalt`.
- Eigenes Zertifikat „Manifest-Signatur“ aus der Zwischen-CA mit `codeSigning`. Der Player vertraut nur der Wurzel-CA aus der Kopplung. Ohne Zertifikat baut der Worker keine Manifeste. (Seit 12/2026 stellt der Worker es selbst aus, siehe unten.)
- Der Agent holt das Manifest über das Gateway (`GET /v1/manifest`, mTLS, ETag), nicht über den Server: das Gateway ist der einzige Dienst mit Client-Zertifikaten. Die Dateien folgen in Phase 5 auf demselben Weg.
- Inhalt in Etappe 1: Bildschirm, Layout „Vollbild“, Abschaltzeit, Standard-Einträge mit fester Uhrzeit, Playlists mit den Dateien der passenden Ausrichtung, Dateiliste. Ausnahmen, Sonder-Einträge, Daten-Schnappschüsse und Notfall kommen mit Etappe 2 hinzu.

**Umfang in Phase 4**
- Zuweisung im Zeitplan nur „täglich, Uhrzeit“; das Datenmodell kennt schon Tage und Gültigkeit. Ein Ende vor dem Beginn läuft über Mitternacht, 00:00 als Ende ist Mitternacht.
- Überschneidungen fester Einträge einer Gruppe werden beim Speichern abgelehnt. Kommen sie trotzdem vor, gewinnt im Player der später beginnende Eintrag (eindeutig auf allen Playern).
- Abschaltzeit „Am Wochenende aus“: Samstag und Sonntag ganztägig aus.
- Die Ausrichtung einer Playlist bestimmt, für welche Bildschirme ihre Folien gelten (quer, hoch, beides).
- Inhalte bearbeiten Redaktion, Lokale Redaktion und Verwaltung. „Bildschirme pflegen“ darf laut Spec 4.2 Inhalte zuweisen; das folgt mit den Zeitplänen in Etappe 2, weil die Rolle je Standort gilt und Gruppen je Bereich.
- Image: Worker, Gateway und CA-Werkzeug werden mit Vite gebündelt (`build-dienste/`), weil Node keine TypeScript-Dateien aus `node_modules` ausführt und `pnpm deploy` die Workspace-Pakete dorthin kopiert. In der Entwicklung laufen sie weiter direkt aus `src/`.

## 2026-12 – Sicherheitsfunde in Unterabhängigkeiten

- **glob 14.0.6 und minimatch 11.0.9** per pnpm-Override unter `node-pg-migrate` (moderate Funde). Entfernen, sobald `node-pg-migrate` 9.0.1 oder neuer älter als 14 Tage ist und übernommen wird.
- **cross-spawn 7.1.1** (unter ESLint, nur Windows betroffen): **bewusste Ausnahme** von der 14-Tage-Regel, mit der Person abgestimmt (`minimumReleaseAgeExclude`). Ab 12.12.2026 die Ausnahme entfernen.
- **minimatch 11.0.10** (niedrig, unter ESLint): noch zu jung; ab 14.12.2026 aktualisieren.
- **github/codeql-action v4.39.5** (Dependabot-PR #7): **bewusste Ausnahme** von der 14-Tage-Regel, auf ausdrücklichen Wunsch der Person übernommen. Betrifft nur die CI, nicht die App.

## 2026-12 – Gateway und Koppeln (Phase 3)

Mit der Person abgestimmt (Spec 0.4):

- **Gateway mit eigenem TLS-Port** (8443), Serverzertifikat aus der eigenen Zwischen-CA. Die Player vertrauen nur unserer Wurzel; der Reverse Proxy hat damit nichts zu tun (kein Weiterreichen von Client-Zertifikaten per Header).

Selbst entschieden:

- **Zertifikate mit `@peculiar/x509` 2.2.0** (MIT). Version 3 ging nicht: `@simplewebauthn/server` bringt Version 2 mit, und beide tragen sich in denselben globalen Container (`tsyringe`) ein – dann schlägt das Signieren fehl. Mit einer Version gibt es nur eine Kopie. `ws` (MIT) für WebSocket, `reflect-metadata` (Apache-2.0) als Voraussetzung von `@peculiar/x509`.
- **Algorithmen:** EC P-384 für Wurzel- und Zwischen-CA, EC P-256 für Geräte und Gateway (P-256 kann jedes TPM 2.0). Seriennummern 128 Bit zufällig, 5 Minuten Rückdatierung gegen Uhrenabweichung.
- **Gerätezertifikat:** Inhaber und Namen setzt der Server (Player-ID), nicht die CSR. Nur `clientAuth`.
- **CA-Werkzeug** (`src/ca-cli.ts`) statt automatischer Einrichtung: Der Wurzel-Schlüssel soll nie auf den Server.
- **Kopplungscode:** 6 Zeichen ohne verwechselbare Zeichen, in der Datenbank als HMAC mit dem App-Schlüssel (der Code ist kurz, ein einfacher Hash wäre durchprobierbar). Das Zertifikat holt der Agent mit einem eigenen Zufallstoken ab, nur einmal.
- **Kopplungs-Endpunkt** unter `/api/player/v1/` im Server (über den Reverse Proxy, öffentliches Zertifikat), ohne Anmeldung; Anfragen gehen über Datenbankfunktionen (`kopplung_anfragen`, `kopplung_abholen`), damit die Tabelle selbst nur für die Verwaltung sichtbar bleibt.
- **Gateway ohne Tabellenrechte:** eigene Datenbankrolle, nur `EXECUTE` auf `gateway_*`. Befehle und Sperren per `LISTEN/NOTIFY`. In v1 genau eine Gateway-Instanz (bei mehreren müsste die Zustellung an die Instanz mit der Verbindung gehen).
- **Befehle an nicht verbundene Bildschirme** werden sofort als „nicht zugestellt“ gemeldet, nicht aufgehoben (Neu laden, Neustart und Identifizieren sind nur im Moment sinnvoll). Ohne Ergebnis nach 60 Sekunden zeigt die Verwaltung „Nicht zugestellt“.
- **Status zwischen 2 und 5 Minuten ohne Meldung:** „Warnung“ mit Grund (die Spec nennt nur online bis 2 und offline ab 5 Minuten).
- **Rechte an Bildschirmen:** Verwaltung alles; „Bildschirme pflegen“ sieht und steuert die Bildschirme seiner Standorte, gleich in welchem Bereich (RLS über `app.standorte`); Redaktion, Notfall und lokale Redaktion sehen die Bildschirme ihres Bereichs nur lesend. Koppeln, Sperren, Gruppen und Standorte nur Verwaltung.
- **Gruppen und Standorte** bekommen einfache Seiten (anlegen, löschen wenn leer), weil das Koppeln sie braucht. Abschaltzeit und Layout der Gruppen folgen in Phase 4 bzw. Etappe 2.
- **Gateway in eigenem Compose-Profil** (`--profile gateway`): Ohne eingerichtete CA startet der Rest wie bisher.
- **Neu koppeln, Gerät tauschen, automatische Erneuerung, Wandansicht** folgen in Etappe 3 (Spec 19); das Datenmodell (`kopplungen.art`, `player.ersetzt_am`, Sperrliste mit Grund) ist vorbereitet.

## 2026-12 – Anmeldung (Phase 2)

Mit der Person abgestimmt (Spec 0.3):

- **Gruppen aus dem Claim des ID-Tokens** (Vorgabe `groups`, `OIDC_GROUPS_CLAIM`) statt Abfrage per API des Identity Providers. Grund: Standard-OIDC, unabhängig vom Anbieter. Grenze: Bei sehr vielen Gruppen kürzen manche Anbieter den Claim – dann im Identity Provider nur die der App zugewiesenen Gruppen ausgeben.
- **Zuordnung Gruppe → Rolle auf einer Seite der Verwaltung** (`sso_gruppen`), Änderungen im Protokoll. Damit Änderungen sofort wirken, speichert die App die Gruppen der letzten Anmeldung (`benutzer.idp_gruppen`) und gleicht alle Firmenkonten bei jeder Änderung neu ab.
- **Einladungen als Link zum Kopieren**, kein Mailversand.
- **Sitzungen:** 30 Minuten Leerlauf, höchstens 8 Stunden.

Selbst entschieden:

- **Einstieg für die erste Verwaltung:** `OIDC_VERWALTUNG_GRUPPE` ergibt immer die Rolle Verwaltung. Ohne sie gäbe es niemanden, der Zuordnungen anlegen darf.
- **Argon2id aus Node selbst** (`crypto.argon2`, seit Node 24) statt einer Bibliothek: eine Abhängigkeit weniger, keine nativen Module. Parameter nach RFC 9106 (64 MiB, t=3, p=4).
- **Bibliotheken:** `openid-client` (OIDC, MIT, vom Autor von `jose`), `@simplewebauthn/server` und `/browser` (Passkeys, MIT), `otplib` v13 (TOTP, MIT), `zod` (Eingaben prüfen, MIT), `uqr` (QR-Code als SVG ohne Abhängigkeiten, MIT), `@fontsource/inter` und `/space-grotesk` (Schriften der Design-Bausteine selbst ausliefern statt eines externen Dienstes, OFL). Für Tests: `jose` (OIDC-Mock), `otplib`, `pg`.
- **SSO-Start als Link (GET)**, nicht als Formular: Die CSP-Regel `form-action 'self'` würde die Weiterleitung zum Identity Provider nach einem Formular blockieren. Die Weiterleitung ist auf dessen Ursprung beschränkt.
- **Passwort und erster zweiter Faktor gemeinsam speichern:** Das Passwort aus der Einladung liegt bis zum Abschluss nur als Hash im Anmeldeschritt. So gibt es nie ein Konto mit Passwort, aber ohne zweiten Faktor.
- **„Passwort vergessen“** in v1 als „Zugang zurücksetzen“ durch die IT (neuer Link, alles neu einrichten).
- **Ratenbegrenzung:** 300 Versuche je Adresse und 15 Minuten (viele Personen können sich eine Adresse teilen), 10 je Adresse und Konto für das Passwort. Die Sperre nach 3 falschen Codes schützt den zweiten Faktor zusätzlich.
- **„Bildschirme pflegen“** gilt je Standort und gibt in Phase 2 allein keinen Bereich. Die Sicht auf Bildschirme des Standorts kommt mit Phase 3 – dort ist zu klären, welche Inhalte diese Rolle sieht.
- **Navigation:** nur Seiten, die es gibt und die die Person nutzen darf. Bildschirme, Inhalte und Zeitpläne erscheinen mit ihren Phasen.
- **Bereichsumschalter** speichert die Wahl in der Sitzung; der RLS-Kontext enthält dann nur diesen Bereich.
- **Menüs** (Bereich, Konto, Menü am Handy) als Disclosure-Muster statt ARIA-Menü: einfacher und mit Screenreadern verlässlicher.
- **Strikte CSP ohne `unsafe-inline`:** Die Ansage von SvelteKit beim Seitenwechsel setzt ihr Verstecken inline; dieselben Regeln stehen deshalb in `app.css` (die Konsole meldet die blockierte Inline-Regel weiter).
- **E2E mit echter Datenbank und OIDC-Mock** (`e2e/server/start.ts`): eigene Testdatenbank je Lauf, Mock prüft Client-Secret, Redirect-URI und PKCE.

## 2026-12 – Migrationswerkzeug: node-pg-migrate mit reinen SQL-Dateien

- **Entscheidung:** `node-pg-migrate` (MIT, aktiv gepflegt), Migrationen als `.sql`-Dateien in `apps/server/migrations` mit den Abschnitten `-- Up Migration` und `-- Down Migration`.
- **Warum:**
  - RLS-Richtlinien, Trigger und Funktionen lassen sich in reinem SQL am klarsten schreiben und prüfen; kein ORM-Dialekt dazwischen.
  - Nutzt den Treiber `pg`, den Server und pg-boss ohnehin brauchen – keine zweite Datenbankbibliothek.
  - Advisory Lock: Server und Worker können gleichzeitig starten, ohne dass Migrationen doppelt laufen.
  - Alle offenen Migrationen laufen in einer Transaktion; die Reihenfolge wird geprüft.
  - Programmatisch aufrufbar (Worker beim Start, Tests je Testdatenbank).
- **Verworfen:** dbmate (eigenes Binary im Image), Drizzle/Kysely-Migrationen (TypeScript-DSL statt SQL), eigenes Skript (Sperre und Buchführung selbst bauen).

## 2026-12 – Wer migriert: der Worker beim Start

- Der Worker meldet sich als Eigentümer der Datenbank an und wendet beim Start alle offenen Migrationen an. Der Server meldet sich mit der Rolle `signage_app` an, die keine Eigentümerrechte hat und deshalb der RLS unterliegt.
- So bleibt es bei den drei Diensten `server`, `worker`, `db`. Die Hintergrundaufträge (pg-boss) kommen in Phase 4 in denselben Worker.

## 2026-12 – Datenbankrollen

| Rolle | Anmeldung | Zweck |
|---|---|---|
| `signage_owner` | ja | Eigentümer, nur Migrationen (Worker) |
| `signage_rw` | nein | Rechte der Anwendung (Lesen/Schreiben, Protokoll nur anhängen) |
| `signage_jobs` | nein | Zusätzliche Rechte für Aufträge (z. B. Protokoll bereinigen) |
| `signage_app` | ja | Anmeldung des Servers, Mitglied von `signage_rw` |
| `signage_wk` | ja | Anmeldung des Workers für Aufträge, Mitglied von `signage_jobs` (ab Phase 4) |

Seit Phase 4 meldet sich der Worker für die Aufträge mit der eigenen Rolle `signage_wk` an, Mitglied nur von `signage_jobs` (siehe Phase 4). Das Gateway nutzt `signage_gw` (nur Funktionen `gateway_*`).

## 2026-12 – Bereichskontext

- Je Anfrage `set_config('app.bereiche', '{uuid,…}', true)` und `set_config('app.voll', 'on'|'off', true)` am Anfang einer Transaktion (`withContext`). Die Werte gelten nur bis zum Ende der Transaktion.
- `app.voll` steht für die Rolle Verwaltung (IT) und gibt zusätzlich Zugriff auf Einträge ohne Bereich (z. B. Anmeldungen im Protokoll) und auf das Ändern von Rollen.

## 2026-12 – Versionen

- TypeScript 6.0 statt 7.0: `typescript-eslint` unterstützt TypeScript 7 noch nicht.
- SvelteKit 3: Konfiguration im Vite-Plugin (`vite.config.ts`), kein `svelte.config.js`; Pfad-Alias über Subpath-Imports (`#lib/*` in `package.json`), den auch Node direkt versteht (Worker).
- Node 24 führt TypeScript-Dateien direkt aus (Type Stripping); in der Entwicklung brauchen Worker und Gateway keinen Build. Im Image sind sie gebündelt (Phase 4).

## 2026-12 – Icons auf Knöpfen und im Menü (0.63.0)

- **Entscheidung:** Jeder Knopf und Menüpunkt bekommt ein Icon **und** ein Wort (Mockup Variante A). Reine Icons nur für wiederkehrende Zeilen-Aktionen in Tabellen und für Schließen – mit Tooltip bei Maus und Fokus (Esc schließt) und vollem Namen für Screenreader.
- **Warum nicht nur Icons:** Viele Aktionen haben kein eindeutiges Symbol (Angleichen, Zuweisen, Koppeln); Icons allein müssen gelernt werden und erschweren Bedienung und Spracheingabe (WCAG 2.5.3). Das Wort bleibt, das Icon hilft beim schnellen Finden.
- **Icon-Set:** eigenes, kleines Set im Repo (`lib/icons.ts`, 24er-Raster, Linie 1,7, runde Enden) statt einer Bibliothek – keine neue Abhängigkeit, einheitlicher Strich, nur was gebraucht wird. Zuordnung Wort → Icon zentral (`iconFuer`), damit gleiche Bedeutung überall gleich aussieht.
- **Kopfleiste:** Mit Icons braucht die Leiste mehr Platz: unter 1.360 px entfallen Markenname und Kontoname (bleiben für Screenreader), unter 1.100 px wandern die Hauptbereiche ins Menü.

## 2026-12 – Zeitpläne neu gegliedert (0.64.0)

- **Entscheidung:** Zeitpläne zeigen einen Tag über alle Gruppen als Zeitleiste; jede Gruppe hat eine Seite mit Woche, Einträgen und Abschaltzeit; Ausnahmen eine eigene Seite (Mockups „Zeitplan A“).
- **Bearbeiten:** Einträge lassen sich ändern (Art, Playlist, Tage, Zeiten). Gruppe bleibt fest – ein Umzug wäre Beenden und Neuanlegen in der anderen Gruppe. Kein „gilt ab Datum“ (nicht in der Spec).
- **Vorschau:** Die Felder der Fläche stehen in der Adresse; der Server rechnet die Woche mit dem Entwurf wie der Player. Keine zweite Rechnung im Browser.
- **Leave-Schutz:** Nach dem Senden eines Formulars endet die Freigabe zum Verlassen, sobald man per Link oder Zurück weitergeht (vorher bis zu 10 s ohne Rückfrage); Weiterleitungen und Neuladen nach dem Speichern bleiben frei.

## 2026-12 – Ansicht als … (0.65.0)

- **Entscheidung:** Die IT kann die App nur lesend aus Sicht eines Kontos oder einer Rolle sehen. Zugriff und RLS-Kontext werden aus den Rollen des Ziels berechnet (keine Nachbildung im Browser).
- **Grenzen:** nur Rolle Verwaltung; nicht für Konten der IT oder das eigene; höchstens 30 Minuten; hängt an der Sitzung; jede Änderung wird serverseitig abgelehnt (außer Beenden, Abmelden, Bereichswahl).
- **Firmenkonten:** Rollen wie bei der letzten Anmeldung (aus den gespeicherten Zuweisungen); der Balken nennt das Datum.
- **Protokoll:** Beginn und Ende; Abmelden beendet die Ansicht mit der Sitzung.

## 2026-12 – Logo nach Form, Umlaute im Titel (0.66.1)

- **Logo:** feste Höhe ersetzt durch „Höhe nach Bild, höchstens 100 px“; ohne Kopfwörter bis 60 % breit. Grund: breite Wortmarken wurden auf 30 % Breite verkleinert und hinterließen einen leeren Streifen.
- **Umlaute:** statt mehr Abstand über dem Titel (kostet im Hochformat eine Zeile Besetzung) schneidet die Textspalte mit Rand (`overflow-clip-margin: 1em`); Maße und Stufen des Titels bleiben gleich.

## 2026-12 – Navigation A: Pfad und Querverweise (0.67.0)

- **Entscheidung:** Pfad (Brotkrumen) über dem Titel jeder Unterseite statt unterstrichener Zurück-Links in wechselnden Wörtern (Mockup Navigation A). Querverweise als Knöpfe in der Titelzeile.
- **Warum nicht Zurück-Knopf (B):** zeigt nur eine Ebene; bei tiefen Seiten (Playlist › Prüfen) fehlt der Überblick.
- **Handy:** nur der Schritt darüber, damit der Pfad nicht umbricht.

## 2026-12 – Liste und Flotte getrennt (0.68.0)

- **Entscheidung:** Bildschirme-Liste für die Redaktion (Kacheln je Gruppe, Alltagssprache, keine Technik), Flotte für die IT (Aufmerksamkeit zuerst, Messwerte, Sammelaktion über Haken). Mockups „Bildschirme-Redaktion“, „Bildschirme-Flotte“.
- **Gestört:** Der Text sagt „Die IT sieht die Störung in der Flotte.“ statt „Die IT ist informiert“, solange es keine Meldung ans Monitoring gibt.
- **Neue Messwerte** (Agent 0.68.0): RAM- und CPU-Last in %, freier Speicher in GB; ältere Agents zeigen sie nicht.
- **Seitenleiste der Liste entfällt;** Befehle bleiben auf der Seite des Bildschirms.

## 2026-12 – Diagnose in Stufen (0.69.0 bis 0.72.0)

- **Entscheidung:** Alle zehn Diagnose-Vorschläge werden umgesetzt, in vier PRs: Teil 1 (0.69.0: Neustartgrund, Uhr, HDMI, Selbsttest), 2a (Verlauf/Verfügbarkeit, Wiedergabe-Gesundheit), 2b (Netz, Sync, Hardware inkl. SSD), 2c (Schwellwerte und Alarm über Prometheus).
- **Neustartgrund:** über Merker im Datenverzeichnis des Agents. Stromausfall und Absturz sind ohne zusätzliche Hardware nicht unterscheidbar und heißen gemeinsam „unerwartet“.
- **Uhr-Abweichung** rechnet das Gateway gegen die eigene Uhr (halbe Latenz abgezogen); Hinweis ab 30 s.
- **HDMI-Modell** nur mit eingeschränktem Zeichensatz; der Agent lässt andere Namen weg, damit der Heartbeat nicht am Schema scheitert.

## 2026-12 – Diagnose 2a (0.70.0)

- **Erreichbarkeit:** aus den vorhandenen Stichproben (alle 5 Minuten), Lücke ab 12 Minuten, gezählt ab Kopplung des aktiven Geräts; Hinweis in der Flotte unter 95 % in 7 Tagen, erst nach einem Tag Beobachtung. Keine neue Tabelle.
- **Bildprüfung auf dem Player:** alle 10 Minuten über den vorhandenen Screenshot-Dienst; nur das Ergebnis geht an den Server (Datenschutz, Bandbreite). Schwarz: kein Feld eines 8×8-Rasters heller als 16/255. Hängt: neue Folie gemeldet, Bild gleich – oder 30 Minuten kein Wechsel bei mehreren Folien.
- **Startgrund „Update“** nur, wenn nach dem Neustart eine andere Version läuft (ein gescheitertes Update hinterlässt sonst einen falschen Merker). **„Watchdog“** über den Boot-Status des Hardware-Watchdogs, wo der Treiber ihn liefert.

## 2026-12 – Diagnose 2b (0.71.0)

- **Paketverlust misst das Gateway** (unbeantwortete Pings), nicht der Player – wie die Latenz.
- **SSD über smartmontools:** Ohne root gibt es keinen SMART-Zugriff (NVMe und SATA). Deshalb ein eigener, eng begrenzter Dienst als root ohne Netz, den der Agent nur starten darf; das Ergebnis liegt als Datei unter `/run`. `iw` für den WLAN-Kanal (iwd liefert ihn nicht ohne zusätzliche Rechte). Beide Pakete sind Debian-Standard.
- **Drosselung** als Ereignis höchstens einmal je Stunde, damit ein heißes Gerät das Protokoll nicht flutet.
- **Neuer Stand nicht übernommen** erst nach 24 Stunden als Hinweis: Große Videos laden im Nacht-Fenster.

## 2026-12 – Alarme im Monitoring statt in der App (0.72.0)

- **Entscheidung:** Die IT richtet Alarme selbst in Zabbix ein. Die App bekommt weder Grenzwert-Seite noch Mail/Push; sie liefert die Werte je Bildschirm über `/metrics` (Prometheus-Textformat, das Zabbix lesen kann).
- **Fehlende Werte fehlen**, statt 0 zu sein, damit ein älterer Player keinen Fehlalarm auslöst.
- **Behoben:** `/metrics` lief ohne Bereiche im Datenbank-Kontext; RLS zeigte keine Bildschirme, die Zähler standen immer auf 0.

## 2026-12 – Keine Inline-Styles, gebundene Formulare nicht zurücksetzen (0.72.1)

- **Inline-Styles:** Die CSP (`style-src 'self'`) verwirft `style="…"` im Server-HTML. Positionen und Größen zur Laufzeit nur über die Aktionen in `lib/lage.ts` (`lage`, `flaeche`, `stil`); ein Unit-Test verbietet `style=` und `style:` in `.svelte`-Dateien.
- **Formulare mit `bind:`** speichern mit `use:enhance={behalten}` (`lib/behalten.ts`): Das Zurücksetzen von SvelteKit schrieb sonst den Stand beim Laden der Seite in die gebundenen Felder zurück.

## 2026-12 – Medien überarbeitet (0.85.0)

- **Suche, Filter und Seiten auf dem Server:** Bei vielen Medien lädt die Seite nur, was zu sehen ist (je 40, „Weitere anzeigen“); Zähler je Filter berücksichtigen die Suche. Alles steht in der Adresse.
- **„Nutzbar bis“ wirkt im Manifest:** Der Server lässt abgelaufene Medien weg (Playlists, Seiten, Kampagnen), so wirkt es auch auf älteren Playern. Ein Trigger meldet Änderungen am Datum; über Mitternacht sorgt der nächtliche Neubau der Manifeste.
- **Bildnachweis nur in der Verwaltung:** Auf den Bildschirmen gilt weiter die Regel „nie Text auf Bildern“; Nachweise aus der API bleiben wie bisher.
- **Datei ersetzen statt neu anlegen:** Das Medium behält Kürzel und alle Verwendungen; nur gleiche Art (Bild/Video), Fokuspunkt zurück auf Mitte, Umrechnung neu. Die alte Datei räumt der vorhandene Aufräumauftrag weg.
- **Maße des Originals:** Der Worker trägt Breite, Höhe und Dauer des Originals beim Umrechnen nach (Recht nur auf diese Spalten). Bereits umgerechnete Medien zeigen die Werte erst nach einem neuen Zuschnitt.
- **Sammel-Löschen mit Rückfrage**, verwendete Medien bleiben stehen; `Bestaetigen` meldet dafür das Ergebnis an die Seite (`fertig`) und lässt sich sperren (`gesperrt`).

## 2026-12 – Ausrichtung und Fußleiste (0.86.0)

- **Feste Ausrichtungen statt freier Gestaltung:** je drei Werte waagerecht und senkrecht, für den ganzen Textblock; einzelne Absätze nicht, damit Bildschirme ruhig bleiben.
- **Vorgaben ohne sichtbare Änderung:** Gespeicherte Text-Zonen und Hinweise lesen sich als Links/Mitte, gespeicherte Fußleisten als Links. Neue Fußleisten sind „Verteilt“.
- **Nächste Vorstellung in der Fußleiste:** Neben „Heute“ oder „Woche“ lässt sie der Server weg (wirkt sofort auch auf alten Playern). Ob sie zur Produktion einer anderen Zone gehört, entscheidet sich erst zur Laufzeit – das macht der Player (ab 0.86.0). Keine Sperre im Editor, nur ein Hinweis, damit beim Umbauen nichts verloren geht.
- **Ältere Player** bekommen die neuen Felder nicht (Manifest-Schema ist streng); sie zeigen wie bisher links.

## 2026-12 – Format als Icon (0.87.0)

- **Ein Icon-Paar** (Rechteck quer, hoch, beide; gedreht nur bei der Montage) im eigenen Icon-Set, überall gleich.
- **Kurz in Listen, lang in Auswahlen:** Chips zeigen „Quer“/„Hoch“; Auswahlen behalten den vollen Namen, damit die Wahl eindeutig bleibt. In Sätzen bleibt das Wort ohne Icon.
- **„Hochkant“ entfällt** zugunsten von „Hoch“.

## 2026-12 – Fußleiste gehört zur Playlist (0.88.0)

- **Variante B:** Die Fußleiste ist ein eigener Inhalt je Bereich und hängt an der Playlist, nicht mehr an der Seite. So steht sie unter allen Folien (auch Medien und Vorlagen) und bleibt beim Wechsel stehen; vorher sprang sie mit jeder Seite. Seiten verlieren die Raster mit Fuß.
- **Drei feste Plätze statt „Anordnung“:** Links, Mitte, Rechts mit je einem Inhalt. Die freie Anordnung aus 0.86.0 war unklar (was steht wo?) und brach die Vorstellung um; sie entfällt.
- **Nächste Vorstellung nie leer:** Gibt es heute keine mehr oder zeigt die Folie sie schon, kommt die nächste danach statt einer Lücke. Das rechnet der Player je Folie, auch offline.
- **Update ohne Verlust:** Fußzonen werden benannte Fußleisten (gleiche zusammengelegt), Playlists übernehmen die häufigste; wo die Seiten verschiedene hatten, bittet die Playlist um Prüfung statt still eine zu wählen.
- **Ältere Player** bekommen das Feld nicht (Manifest-Schema streng) und spielen ohne Fußleiste; Flotte und Diagnose zeigen wie bei anderen Fähigkeiten den Versionshinweis.
- Bereichswechsel: Eine Fußleiste gehört zu ihrem Bereich; eine Playlist, die in einen anderen Bereich geht, startet ohne.

## 2026-12 – Texte in der Fußleiste (0.89.0)

- **Stufen statt „…“:** Texte brechen nie um und werden nicht still gekürzt. Was auch in der kleinsten Stufe nicht passt, lässt sich nicht speichern. „…“ bleibt nur die Notbremse auf dem Player.
- **Länge geschätzt, nicht gemessen:** Server und Editor rechnen mit derselben Schätzung der Zeichenbreiten (`packages/manifest/src/fusstext.ts`), kalibriert an der Bildschirmschrift und etwas zu lang gerechnet. So kann der Server prüfen, ohne die Schrift zu rendern. Eine eigene Schrift unter Darstellung kann breiter sein; dann greift die Notbremse.
- **Hochformat nur, wo es läuft:** Geprüft werden die Formate der Playlists, die die Fußleiste nutzen; eine unbenutzte nur quer. Wer sie an eine Playlist mit Hochformat hängt, bekommt die Prüfung dort.
- **Wechsel nach der Uhr:** Welcher Text dran ist, ergibt sich aus der Uhrzeit, damit nebeneinander stehende Bildschirme gleich sind; auch offline. Ein Lauftext behält ganze Takte, die Zeit dafür rechnet jeder Player aus derselben Schätzung.
- **Lauftext als Ausnahme der Regel „keine Bewegung“:** nur auf ausdrücklichen Wunsch je Fußleiste (Innenräume), höchstens doppelte Breite, nie bei „Wichtig“.
- **Eigene Farbe „Wichtig“:** Rot bleibt dem Notfall. Neues Token `screen-important` (dunkles Orange, Weiß 5,0 : 1), unter Darstellung überschreibbar; das Repo bleibt neutral.
- **Offen gelassen:** Die Meldung „Text passt nicht mehr“ aus dem Mockup (Player meldet die Notbremse zurück) kommt nicht in diese Version; sie bräuchte einen neuen Wert im Lebenszeichen.

## 2026-12 – Darstellung überarbeitet (0.90.0)

- **Vorschau mit Platzhaltern statt echtem Player:** Die Vorschau zeichnet die Vorlagen vereinfacht in der Seite nach. So folgt sie jedem Tastendruck ohne Entwurf auf dem Server; die echte Wirkung zeigt weiter die Live-Vorschau der Bildschirme. Eigene Schriften erscheinen darin nicht.
- **Kontrastvorschlag in OKLCH:** gleicher Farbton, nur dunkler (bei Bedarf etwas weniger bunt, damit die Farbe in sRGB bleibt), die hellste Stufe mit mindestens 4,5 : 1. Eine Funktion (`lib/farben.ts`) für Seite und Server.
- **Kontrast abgerundet:** 4,49 : 1 erscheint als „4,4 : 1“, damit die Anzeige nie besser aussieht als die Prüfung.
- **Ein Speichern** für alles, was zusammen gilt; Dateien (Logo, Schriften) bleiben sofort wirksam, weil der Worker sie umrechnen muss.

## 2026-12 – Playlist bearbeiten (0.91.0)

- **Ein Speichern für Reihenfolge und Dauer:** Umsortieren und Dauern sind ein Arbeitsgang; die Bildschirme sehen erst das Ergebnis. Hinzufügen und Entfernen wirken sofort (Variante A), damit nach dem Hinzufügen nichts verloren geht, wenn das Speichern vergessen wird.
- **Live-Sortieren mit Pointer-Events statt Drag-and-drop des Browsers:** Nur so rutschen die anderen Zeilen mit, und es geht auch mit dem Finger. Eigener Code (`lib/sortieren.ts`), keine Abhängigkeit. Pfeile und Tastatur bleiben (WCAG 2.5.7).
- **Mehrfach hinzufügen in Klick-Reihenfolge:** Die Fläche sendet die Auswahl in der Reihenfolge des Anklickens; die neuen Folien kommen zusammen an die gewählte Stelle.
- **Vorschau zeigt den gespeicherten Stand:** Die Live-Vorschau nutzt das Manifest; ungespeicherte Reihenfolge erscheint dort erst nach „Speichern“.

## 2026-12 – Verwaltung › Standorte (0.91.0)

- **Eigene Seite je Standort** statt Formularen in der Liste: Anlegen führt auf die neue Seite, Umbenennen, Verschieben und Löschen stehen dort. Die Liste bleibt eine Übersicht.
- **Verschieben statt Bearbeiten je Bildschirm:** Wer einen Standort räumen will, wählt Bildschirme aus und verschiebt sie gesammelt; der Server prüft, dass sie noch am Standort sind. Danach lässt sich der leere Standort löschen.
- **Löschen gesperrt mit Grund:** Solange Bildschirme oder Rollen am Standort hängen, steht statt des Knopfs der Grund da (weglassen statt ausgrauen).
- Kürzel bleibt eindeutig; der Vorschlag aus dem Namen (Umlaute ausgeschrieben, Bindestriche) ist nur eine Hilfe.

## 2026-12 – Aufräumen nach dem Rollout (0.92.0)

- **Ein Manifest für alle Player:** Server und alle Player laufen auf 0.91.0. Die 20 Stufen „Manifest je Player-Version“ und 17 Stufen „braucht Agent ab …“ entfallen samt Hinweis „Ältere Player“ (Spalte `manifeste.version_hinweis`) und Neubau der Manifeste bei neuer Player-Version (Trigger). Abgestimmt: Ein Ersatzgerät mit altem Image zeigt bis zum Update den Rückfall – vertretbar, weil neue Sticks immer aus der aktuellen Version gebaut werden.
- **Künftige Stufen nur befristet:** Braucht ein neues Feature eine Stufe, kommt sie gezielt für dieses Feature und wird nach dem Rollout wieder entfernt, statt sich anzusammeln.
- **Schema-Migrationen bleiben:** Sie bauen jede frische Datenbank auf (Tests, CI, Wiederherstellung) und stehen in `pgmigrations` der Produktion. Zusammenfassen hieße die Produktion per Hand anzupassen – kein Nutzen, der das Risiko trägt.
- **Übergangsmarken entfernt (0.92.1):** „Bitte prüfen“ für übernommene Spielstätten und Fußleisten fällt weg, nachdem in der Produktion keine Marke mehr offen war (Migration 0055). Die Tests, die nur diese früheren Umstellungen prüften (`migration-*.test.ts`), entfallen mit ihnen; die Migrationsdateien selbst bleiben.

## 2026-12 – Anmeldeseite (0.92.2)

- **Keine Interna vor der Anmeldung:** Der Name eines Bereichs stand als Trenner über dem lokalen Konto und verriet die Aufteilung; zudem nutzt auch die IT das lokale Konto als Notzugang. Jetzt „oder“ mit einem allgemeinen Hinweis.
- **Kurz und ohne Fachbegriffe:** Name und Untertitel in der Karte entfallen (der Name steht links), „Identity Provider“ heißt auf der Seite „Firmenkonto“, die unbeschrifteten Bereichs-Symbole links entfallen.
- Ein einstellbarer Kontakt für „Passwort vergessen“ wurde erwogen und nicht umgesetzt.

## 2026-12 – Bestätigungsdialoge ohne Verlassen-Schutz (0.92.3)

- Formulare in Bestätigungsdialogen zählen nicht als ungespeicherte Änderung: Abbrechen ist eine Entscheidung, und solange der Dialog offen ist, lässt sich die Seite nicht über Links verlassen. Vorher galt so ein Formular als geändert, wenn sich nach dem Abbrechen versteckte Felder änderten (Auswahl, neu geladene Daten), und „Seite verlassen?“ erschien ohne sichtbaren Grund.

## 2026-12 – Links (0.93.0)

- **Drei Arten statt Browser-Vorgabe:** Bisher war jeder Link blau und unterstrichen (69 Stellen). Namen von Objekten brauchen keine Linie – die Zeile oder Karte ist ohnehin klickbar, Fettdruck und Linie bei Maus/Fokus zeigen es. „Mehr“-Links bekommen Akzent und ›. Nur Links mitten im Satz behalten die Linie, weil sie dort ohne Farbe erkennbar sein müssen (WCAG 1.4.1); sie ist feiner (1 px, halb transparent, Abstand 3 px).
- **Aktionen sind Knöpfe** (wie die Bedienregeln es vorsehen), Umschalter Pillen. Ein Unit-Test (`lib/links.test.ts`) prüft Namen in Tabellenzeilen und Aktionen als Textlink.

## 2026-12 – Baustein „Woche“ in schmalen Zonen (0.93.1)

- **Tag als Kopfzeile statt eigener Spalte**, sobald die Zone schmaler als etwa 900 Bildpunkte ist (Container-Abfrage in `em` der Zonenschrift, gilt auch in der Vorschau). Die Tagesspalte nahm in der Seitenspalte rund ein Drittel der Breite; Titel brachen dreifach um und der Status rutschte mit „·“ in eine eigene Zeile. Kosten: eine Zeile mehr je Tag, „+ N weitere“ kommt etwas früher.
- Status nie nur als Symbol (Bedienregel „Status nie nur über Farbe/Zeichen“).

## 2026-12 – Bau-Dienst räumt auf (0.93.2)

- **Aufräumen nach jedem Bau, nicht nur nach Erfolg:** Fehlgeschlagene Builds ließen Images mit `_fehlerhaft` (mehrere GB) im Volume und der Arbeitsordner `/work` blieb im Container bis zum nächsten Bau. Fehlerhafte Images entfallen ganz – zur Fehlersuche reicht das Protokoll in der Verwaltung; lokal (`build-im-container.sh`) bleiben sie wie bisher.
- **Paket-Zwischenspeicher** wird mit dem mkosi-Zwischenspeicher nach spätestens 7 Tagen geleert (wuchs sonst ohne Grenze); der nächste Bau dauert dann einmal länger.
- **Letzte 20 Bau-Aufträge** bleiben in der Datenbank; wer wann gebaut hat, bleibt im Protokoll (`bau_gestartet`, `bau_beendet`). Recht `DELETE` nur für die Rolle des Workers.


## 2026-12 – Logo in der Fußleiste (0.93.3)

- **Höhe statt Breite als Maß:** Das Logo füllt 80 % der Leistenhöhe und behält sein Seitenverhältnis; begrenzt wird es nur durch die Breite seines Platzes. Die Grenze von 60 % der Breite gilt nur für die Rückfall-Anzeige.
- **Durchsichtiger Rand in der Datei** bleibt sichtbar als Abstand; ein automatisches Zuschneiden beim Hochladen ist nicht umgesetzt.

## 2026-12 – Konten löschen und aufräumen (0.94.0)

- **Löschen statt Deaktivieren:** Ein gelöschtes Konto ist weg (Rollen, Sitzungen, Anmeldedaten); das Protokoll behält Name und Aktionen. Den Zugang eines Firmenkontos entzieht der Identity Provider; die App räumt nur auf.
- **Schutz vor Aussperren:** Nie das eigene Konto, nie das letzte aktive Konto mit der Rolle Verwaltung (IT).
- **Aufräumen nur Firmenkonten ohne Rolle, nur auf Wunsch:** Vorgabe aus, 90 Tage. Lokale Konten (eingeladene Partner, Notzugang) löscht nur die IT von Hand.

## 2026-12 – Gruppe versetzt abspielen (0.95.0)

- **Je Gruppe, nicht je Eintrag:** Eine Gruppe bleibt „ein Zeitplan“; versetzt ist nur der Startpunkt je Bildschirm. Bildschirme mit eigenem Programm bekommen weiter eine eigene Gruppe.
- **Takt nach der Uhr:** Alle Player rechnen dieselbe Stelle aus der Uhrzeit, ohne Abstimmung untereinander; so bleibt der Versatz auch nach Neustarts. Videos und mehrseitige Spielpläne ordnen sich dem Takt unter.
- **Redaktion darf umschalten** (wie die Abschaltzeit); die Reihenfolge steht an der Gruppe, nicht an den Bildschirmen, damit dafür kein Recht auf die Bildschirme nötig ist.
- **Ältere Player** kennen `versatz` nicht und spielen wie bisher alle gleich.

## 2026-12 – Handbuch in der App (0.96.0)

- **Ein Handbuch, Kapitel je Rolle**, eigene Rollen zuerst; andere Kapitel bleiben lesbar.
- **Hilfe als Seitenleiste statt Aufklapp-Fenster:** Platz für Schritte und Hinweise, die Seite bleibt bedienbar.
- **„i“ nur an Seiten und Karten**, nicht an jedem Feld – Feldhinweise bleiben als Text unter dem Feld.
- **Texte als Markdown im Repo** mit eigenem kleinen Leser (keine neue Abhängigkeit, kein HTML); Pflege mit jeder Änderung an einer Funktion.
- **Ausnahme von „Icon und Wort“:** Das „i“ ist ein reiner Symbol-Knopf (mit vollem Namen „Hilfe: …“ und Tooltip), wie Schließen.

## 2026-12 – Umbenennen und „Versetzt“ vereinfacht (0.97.0)

- **Bildschirme umbenennen** nur durch die IT (wie Montage und Gruppe); das Kürzel `S-xx` bleibt, das Manifest folgt, Protokoll vorher/nachher.
- **„Versetzt“ als ein Schalter:** Einschalten genügt, die Reihenfolge folgt dem Kürzel; Sortieren nur auf Wunsch.
- **Kein Zufall:** Eine zufällige Reihenfolge je Bildschirm würde Nachbarn oft dasselbe zeigen lassen und die Abstände der Kampagnen auflösen.

## 2026-12 – Hinweise neu (0.98.0)

- **Am Ort statt in der Playlist:** Ein Hinweis gilt für Gruppen und läuft dort, egal welche Playlist gerade läuft. Die Freigabe einer Playlist entfällt; bestehende Hinweise wurden zu Bändern in den Gruppen ihrer Playlist.
- **Band und Folie** (abgestimmt): Band über der Fußleiste über jeder Folie (Vorgabe), oder eigene Folie nach jeder dritten Folie für 10 Sekunden. Der Player entscheidet nach seiner Uhr, auch offline.
- **Von – bis mit Uhrzeit:** „Ab sofort“ oder ab Zeitpunkt; „Bis“ heute, morgen, 1 Woche oder ein Tag – jeweils bis 24 Uhr. Beenden nimmt ihn sofort herunter; abgelaufene bleiben 30 Tage mit „Erneut zeigen“.
- **Höchstens 3 gleichzeitig je Ort;** im Band wechseln sie alle 8 Sekunden (ein Schnitt, keine Bewegung).
- **Vorlagen** pflegt die Redaktion (höchstens 12 je Bereich).
- **Freigabe je Gruppe:** Die Redaktion schaltet auf der Zeitplan-Seite frei, ob das Personal dort Hinweise zeigen darf; sie selbst darf in jeder Gruppe ihres Bereichs. Die Rolle bleibt je Bereich (Gruppen gehören zu einem Bereich), nicht je Standort.

## 2026-12 – Notfall-Konsole absichern, Stufe 1 (0.100.0)

- **Bootmenü gesperrt:** `editor no` statt offener Kernel-Kommandozeile; damit gibt es keine Root-Shell ohne Passwort mehr per `systemd.debug-shell=1`.
- **Notfall-Konsole auf tty9 mit Wartungspasswort** statt Debug-Shell: ein gemeinsames Passwort für alle Player (Hash in den lokalen Bau-Einstellungen, Passwort im Tresor); ein Passwort je Gerät wäre sicherer, im Alltag aber umständlich (abgestimmt: Empfehlung übernommen). Ohne Hash bleibt root gesperrt.
- **Bestehende Geräte** bekommen die Sperre per Dienst beim Start, nicht erst mit dem übernächsten Update (der einspielende Agent ist noch der alte).
- **Grenzen:** Ohne Firmware-Passwort und USB-Sperre (Stufe 2, je Gerät) kann jemand von einem eigenen Stick starten und die Datenpartition lesen – auch den Geräteschlüssel, der bis zur TPM-Anbindung als Datei in `/var` liegt. Secure Boot und Verschlüsselung (Stufe 3) folgen gesondert. Unabhängig davon empfohlen: Player-Geräte im VPN nur zu Gateway und Server lassen.

## 2026-12 – Wartungsmenü der Notfall-Konsole (0.101.0)

- **Einfaches nummeriertes Menü** (Bash) statt `whiptail` mit Pfeiltasten: kein zusätzliches Paket, läuft auf jeder Textkonsole, testbar mit Platzhalter-Programmen (abgestimmt).
- **Mit „Protokolle auf USB-Stick sichern“** für Geräte ganz ohne Netz (abgestimmt). Eingehängt nur mit `nosuid,nodev,noexec`, danach ausgehängt.
- **Anmeldung als Ereignis in Diagnose und Protokoll** (abgestimmt): Das Menü schreibt nur die Zeit, der Agent schickt sie im Heartbeat, der Server protokolliert jede neue Zeit einmal. Kein Benutzername (immer root), keine Auswahl im Menü (die steht im Journal des Geräts).
- **Bewusst nicht im Menü:** Entkoppeln und Daten löschen. Der Rettungsmodus bleibt eine Shell (falls das Menü selbst nicht startet).
- **Tastatur:** Das deutsche Layout lädt ein eigener Dienst vor der Anmeldung. Nachtrag 0.101.1: Am Gerät war `/etc/vconsole.conf` wieder Debians Verweis auf `/etc/default/keyboard` – ein späterer Bauschritt hatte die Datei aus `mkosi.postinst.chroot` ersetzt, und das Ziel fehlte. Deshalb bringt das Image jetzt `/etc/default/keyboard` mit (Verweis bleibt), und der Dienst lädt `de-latin1-nodeadkeys` mit festem Namen statt aus der Datei. Die frühere Vermutung (nur in der Initrd angewendet) stimmte nicht.

## 2026-12 – Display-Steuerung über RS232 (Samsung MDC) und CEC (0.105.0)

- **RS232 statt LAN** für Samsung-Signage-Displays (QM43C) (abgestimmt): kein Display im Netz, keine Firewall-Regel, kein PIN – das „Secured Protocol“ mit PIN gilt nur über LAN. Viele Player haben RS232 eingebaut, sonst ein USB-Adapter.
- **Automatisch finden** (abgestimmt): Der Agent fragt alle echten seriellen Schnittstellen mit einer reinen Statusabfrage (IDs 0 und 1) und merkt sich die gefundene; ein Eintrag in `agent.env` geht vor und schaltet die Suche ab. CEC ebenso: eingetragenes Gerät oder das erste `/dev/cec*`.
- **Prüfen einmal nach dem Start, sonst auf Knopfdruck** in der Diagnose (abgestimmt, nicht stündlich).
- **In Etappen:** 1 Prüfen und Melden (dieser Stand), 2 Ein/Aus über MDC, 3 Eingang lernen und alle 5 Minuten korrigieren, Wecken vor der Gesundheitsprüfung (abgestimmt: alles).
- Ein Player ohne Display-Steuerung ist kein Fehler: Der Selbsttest nennt sie nur, wenn es sie gibt.

## 2026-12 – Player ohne Display: Update und Watchdog (0.104.0)

- Anlass: Ein Update ging auf einem Player zurück, obwohl das Image in Ordnung war. Das Display war ausgeschaltet und hatte sich vom Anschluss abgemeldet; ohne Ausgang startet die Oberfläche nicht, die Gesundheitsprüfung verlangte aber ihr Lebenszeichen, und der Watchdog startete den Kiosk alle drei Minuten neu.
- **Ohne Display genügt das erreichte Gateway** für die Gesundheitsprüfung (abgestimmt). Mit Display bleibt es bei Oberfläche plus Gateway oder Manifest. Ohne Display und ohne Netz gilt die Version nicht als gesund: Dann lässt sich nichts beurteilen.
- **Watchdog ruht ohne Display** (abgestimmt) und wartet nach der Rückkehr die Anlaufzeit ab; Ein- und Ausstieg stehen im Journal.
- „Display da“ heißt: irgendein Anschluss (HDMI, DisplayPort …) meldet `connected`. Ein Display im Standby, das angemeldet bleibt, zählt als da – dort läuft die Oberfläche normal.
- **Logs der Diagnose mit cage und Chromium** (abgestimmt): Sie laufen in einer eigenen Sitzung des Kontos `kiosk` und fehlten bisher.

## 2026-12 – Absicherung Stufe 3: Secure Boot (0.103.0)

- **Signaturschlüssel im Bau-Container** (`lokal/secureboot/`, für den Bau-Dienst `deploy/bau-lokal/secureboot/`) statt offline mit Handschritt bei jedem Bau (abgestimmt). Abwägung: Wer den Bau-Rechner hat, kann signieren. Der Schlüssel kommt nie ins Image; der Bau bricht ab, wenn er an anderer Stelle in `lokal/` liegt (`lokal/` wird sonst komplett ins Image kopiert).
- **Nur eigene Schlüssel in der Firmware**, die von Microsoft raus (abgestimmt; zuerst „behalten“, dann geändert). Damit starten keine fremden Systeme, auch keine von Microsoft signierten. Risiko: keine Microsoft-signierten Option-ROMs mehr; erst an einem Gerät testen. Eintragen automatisch im Setup-Modus durch `systemd-boot`.
- **Bestehende Geräte** über eine Neuinstallation mit dem Stick („Gerät behalten“), nicht über ein Bootloader-Update aus der Ferne: `systemd-boot` hat keine A/B-Aufteilung, ein Fehler dort machte das Gerät unbrauchbar. Der Termin vor Ort ist für Stufe 2 ohnehin nötig.
- **Stufe 3b** (Verschlüsselung `/var` mit TPM) erst, wenn 3a an einem Gerät läuft. Gibt der TPM den Schlüssel nicht frei: `/var` neu anlegen und neu koppeln statt Wiederherstellungsschlüssel je Gerät (abgestimmt). **Keine dm-verity** für die Systempartition: Die nächtlichen apt-Updates bleiben (abgestimmt). Restlücke: Wer eine ausbaubare SSD an einem anderen Rechner verändert, umgeht die Prüfung der Systempartition.

## 2026-12 – Monatsspielplan im Hochformat mit kleinerem Rand (0.100.1)

- **Ausnahme vom Sicherheitsrand:** Im Hochformat hat der Monatsspielplan oben und unten 40 px statt 5 % der Höhe (96 px); links und rechts bleiben 5 % der Breite. Die lange Liste braucht die Höhe, die Displays haben keinen Overscan. Andere Vorlagen behalten den Rand.
- **Bewusst nicht:** kleineres Logo im Kopf (abgelehnt) und Restplatz unten auf die Abstände zwischen den Tagen verteilen (abgelehnt, die Termine bleiben oben ausgerichtet).


## 2026-12 – Geräteangaben und Verbindungsabbrüche (0.107.0)

- **Geräteangaben einmal je Verbindung** mit `hello`, nicht im Heartbeat: Sie ändern sich praktisch nie. Gespeichert am Player (nicht am Bildschirm), damit ein Gerätetausch sichtbar wird. Keine Seriennummer: nur als root lesbar, der Agent läuft ohne root; bei Bedarf später über einen eigenen Dienst.
- **Lese-Frist je Rahmen statt fest:** Die 90 Sekunden beginnen mit jedem Rahmen neu, auch mit dem Ping. Vorher endete jede ruhige Verbindung nach 90 Sekunden – Ursache für Hunderte gezählter „Abbrüche“ am Tag.
- **Warnung nach Rate:** mehr als 12 Abbrüche in 2 Stunden (ab Agent 0.107.0), statt 5 in 24 Stunden. Geplante Trennungen (Server-Neustart mit 1012, Sperre) zählen nicht. Ältere Agents bekommen keine Warnung, ihre Zählung ist unbrauchbar.
- **Bewusst nicht:** eigene Warnung „Erreichbarkeit unter 98 % in 6 Stunden“. Stichproben alle 5 Minuten erkennen erst Lücken über 12 Minuten; das deckt schon der Zustand „offline“ (nach 5 Minuten) und die Erreichbarkeit über 7 Tage ab.

## 2026-12 – Display schalten über RS232 (0.108.0, Etappe 2)

- **RS232 zuerst, HDMI-CEC als Rückfall:** MDC bestätigt jeden Befehl (ACK), CEC oft nicht. Antwortet das Display über RS232 nicht (Kabel, belegter Anschluss), versucht der Agent CEC; erst wenn beides scheitert, meldet der Befehl einen Fehler.
- **Gleicher Weg für die Abschaltzeit** wie für „Display aus/an“.
- **Vor der ersten Prüfung** nach dem Start gilt der gemerkte Anschluss; eine Prüfung ohne Antwort über RS232 hebt ihn auf.

## 2026-12 – Notfall-Konsole und Geräte-Info mit Display (0.109.0)

- **Konsole fragt den Agent über einen Unix-Socket**, nicht über den lokalen HTTP-Server: den erreicht auch der Kiosk, und Schalten des Displays soll nur root vor Ort können. Der Socket hat `0600` und nimmt nur vier feste Befehle an.
- **„Display aus“ nur als Test:** In der Konsole geht das Display mit der Konsole selbst aus. Deshalb gibt es kein dauerhaftes Aus im Menü, sondern „Schalten testen“ (10 s aus, dann an).
- **Geräte-Info ohne Secure Boot:** Sie ist ohne Anmeldung vor Publikum sichtbar; der Sicherheitsstand bleibt in Diagnose und Notfall-Konsole.
- **„i“ auch auf Unterseiten** zum Anlegen, Bearbeiten und Prüfen; nicht auf Konto, Handbuch und Großansicht. Eine Monitoring-Karte, an die man „Monitoring“ hängen könnte, gibt es in der Oberfläche nicht – das Thema bleibt im Handbuch.

## 2026-12 – Display-Wächter über RS232 (0.110.0, Etappe 3)

- **Eingang lernen statt vorgeben:** Der Server übernimmt den Eingang aus der ersten Prüfung über RS232; die IT kann ihn ändern oder „nicht korrigieren“ wählen. NULL heißt „übernehmen“, `nicht` ist eine bewusste Wahl und wird nie überschrieben.
- **Nur RS232:** HDMI-CEC liefert den Eingang nicht verlässlich; dort gibt es keinen Wächter.
- **Erst Strom, dann Eingang:** Ein Display, das gerade aufwacht, lehnt den Eingangswechsel oft ab; den Eingang stellt der Agent erst im nächsten Lauf, wenn das Display schon an war.
- **Wecken ohne Meldung der Oberfläche:** Nach einem Start kennt der Agent die Abschaltzeit noch nicht; er schaltet das Display ein, damit die Oberfläche überhaupt ein Bild bekommt. Liegt der Start in der Abschaltzeit, schaltet die erste Meldung der Oberfläche es wieder aus.
- **Broadcast-ID 0xFE** bei der Prüfung, damit auch Displays mit ID über 1 gefunden werden; danach gilt die eigene ID des Displays.

## 2026-12 – Notfall je Bereich ein- und ausschaltbar (0.111.0)

- **Variante A:** Notfall ist eine Funktion des Bereichs wie Seiten oder Kampagnen, kein Hauptschalter für die ganze Anwendung. Bestehende Bereiche bleiben an, damit sich ohne bewusste Entscheidung nichts ändert.
- **Sicherheit:** Ausschalten fragt immer nach und geht nicht, solange ein Notfall läuft; Beenden bleibt immer möglich. Die Datenbank lehnt ein Auslösen ohne Funktion zusätzlich ab (Trigger).
- **Rolle nicht gesperrt:** Die Rolle „Notfall auslösen“ lässt sich weiter vergeben (Konten, SSO-Gruppen, Einladungen); ohne Funktion wirkt sie nicht. Eine Sperre an drei Stellen hätte mehr Fehlerquellen als Nutzen.

## 2026-12 – Bau abbrechen (0.122.0)

- **Kein eigener Status „abgebrochen“:** Ein abgebrochener Bau endet als „Fehler“ mit der Meldung, wer ihn abgebrochen hat – keine Migration, die Liste zeigt es trotzdem eindeutig.
- **Der Bau-Dienst merkt es selbst:** Er nimmt keine Verbindungen an (Spec 6.6), also fragt er bei jeder Meldung nach; 409 heißt aufhören. Spätestens nach 5 Sekunden steht der Bau.
- **Neustart beendet Verwaistes:** Es gibt nur einen Bau-Dienst; was beim Start noch „läuft“, kann nie fertig werden.

## 2026-12 – Zabbix-WLAN erweitert (0.121.0)

- **Bestehende Folie erweitern, ruhig** (abgestimmt nach zwei Mockups): eine Tabelle statt zweier Spalten und Listen; je Standort nur das Wichtigste als „Auffällig“, weitere als Zahl. „Am meisten Geräte“ und „neu verbunden“ entfallen bewusst.
- **Last aus der Vorlage, eigene Grenzen 80/90 %** wie bei den Firewalls; nur für APs online, sonst wäre ein ausgefallener AP doppelt auffällig.
- **Nicht möglich:** Geräte je Frequenzband (die Vorlage zählt je AP), Höchststand des Tages und „unten seit …“ (bräuchten Verlauf).
- **Live-Daten tolerant:** Das Schema der Live-Daten (Stand, Quellen) verwirft unbekannte Felder statt die Antwort abzulehnen. Bis 0.120 brach jedes neue Feld die Zahlen auf älteren Playern; das signierte Manifest bleibt strikt (neue Folienarten brauchen weiter erst neue Player). Grenzen und Typen bekannter Felder gelten unverändert.

## 2026-12 – Zabbix-Standorte (0.120.0)

- **Liste statt Karte** (abgestimmt): je Paar von Standorten eine Zeile mit Zustand; Positionen von Standorten zu pflegen lohnt nicht, für Netzpläne gibt es die Zabbix-Karte.
- **Ziel am Namen, sonst von Hand** (abgestimmt): Die SNMP-Vorlage der Firewalls liefert keine Gegenstelle eines Tunnels. Erkannt wird der längste bekannte Standort im Tunnelnamen; was nicht passt, ordnet die Redaktion im Editor zu oder blendet es aus (z. B. Einwahl-Tunnel). Die Zuordnung gehört zur Folie, der Player rechnet die Paare selbst – so wirkt eine Änderung ohne neuen Abruf.
- **Beide Enden ein Paar:** Ein Tunnel von A nach B und einer von B nach A ergeben eine Verbindung; „Unten“ nur, wenn kein bekannter Tunnel oben ist, sonst „Eingeschränkt“.

## 2026-12 – Zabbix-Host-Gruppen und -Engpässe (0.119.0)

- **Auswahl von Gruppen statt Hosts:** Beide Folien zeigen ohne Auswahl alles; wer weniger will, hakt Host-Gruppen an – die Gruppen pflegt die IT ohnehin in Zabbix. Der Katalog liegt wie Hosts und Werte in der Datenbank, damit die Auswahl ohne Token und ohne laufendes Zabbix geht.
- **Engpässe je Auswahl vorberechnet:** Die Top 5 hängen von der Auswahl ab; der Worker rechnet sie je verschiedener Auswahl der Folien einer Quelle (höchstens 20). So bleibt der Stand klein, und der Player muss nichts filtern, was er nicht sieht.
- **Feste Schlüssel der Standard-Vorlagen:** Linux und Windows by Zabbix agent; andere Vorlagen (z. B. SNMP-Server) erscheinen nicht. Folgt nur bei Bedarf.
- **Ohne „Keine Daten seit“ je Gruppe:** Das Mockup zeigte es; es bräuchte die Erreichbarkeit jedes Hosts und bleibt vorerst weg.

## 2026-12 – Zabbix-WLAN (0.118.0)

- **Verdichtet speichern:** Statt aller Access Points stehen je Standort die Summen und nur die ausgefallenen APs im Stand – das hält die Live-Daten klein, auch bei Hunderten APs. Die Zahl der ausgefallenen kommt aus den Summen, die Namen sind auf 30 begrenzt.
- **Bester Zustand gewinnt:** Meldet ein AP an zwei Firewalls (HA, zwei Controller), zählt er einmal; verliert nur einer den AP, ist das kein Ausfall.
- **Ohne Daten ist nicht unten:** Ist eine Firewall nicht erreichbar, zählen ihre APs als „ohne Daten“ – sonst sähe ein Monitoring-Ausfall wie ein WLAN-Ausfall aus.
- **Ohne Höchststand und „seit“:** Aus dem Mockup entfallen der Höchststand des Tages und die Dauer je AP; beides bräuchte Verlauf bzw. den Zeitpunkt der Änderung. Folgt nur bei Bedarf.

## 2026-12 – Zabbix-Firewalls (0.117.0)

- **Ohne Firmware-Version:** Die SNMP-Vorlage liefert sie nicht; statt einer zweiten Vorlage (HTTP/REST) bleibt die Folie bei SNMP.
- **Zustand aus den Problemen, nicht aus eigenen Grenzen:** Das Urteil oben auf der Karte ist das schwerste offene Problem in Zabbix – dort sind die Grenzwerte gepflegt. Die Wörter „hoch“ ab 80 % und „kritisch“ ab 90 % an den Balken sind nur Lesehilfe.
- **Ohne Daten vor den unauffälligen:** Eine Firewall ohne Werte kann ausgefallen sein; sie soll nicht hinter „+n weitere“ verschwinden.

## 2026-12 – Netz-Folien aus der SNMP-Vorlage der Firewalls, zuerst WAN (0.116.0)

- **Abgestimmte Auswahl:** Nach Mockups die Folien Internet/WAN, Firewalls, Standort-Verbindungen, WLAN, Engpässe und Host-Gruppen, je eine Etappe. Die Werte kommen fest aus den Schlüsseln der Standard-SNMP-Vorlage der Firewalls – niemand wählt einzelne Werte aus.
- **Suche am Schlüssel statt Katalog:** `item.get` mit Suche am Anfang des Schlüssels holt genau die Werte der Vorlage, für alle Firewalls einer Quelle in einem Aufruf. Nur Quellen mit einer passenden Folie werden so abgefragt.
- **Leitungen aus den SD-WAN-Prüfungen:** Welche Schnittstellen Leitungen ins Internet sind, ergibt sich aus den Health Checks (Tag `interface`) – keine Auswahl von Uplinks nötig.
- **Urteil der Prüfung nach der besten Leitung:** Das SD-WAN leitet über die beste Leitung; deren Werte bestimmen das Urteil, ausgefallene Leitungen stehen als „n von m Leitungen antworten“ daneben. Grenzen fest (40 ms, 10 ms, 1 %), bis jemand andere braucht.
- **Standort über das Host-Tag `standort`:** gilt auch für die folgenden Netz-Folien; die Vorlage liefert keine Gegenstelle der VPN-Tunnel.
- **Alte Werte als „Keine Daten“:** Nach 15 Minuten ohne neuen Wert (Firewall nicht erreichbar, Discovery entfernt) zeigt die Folie keinen alten Zustand.

## 2026-12 – Zabbix-Karte mit eigenem Editor (0.115.0)

- **Karte gehört zur Folie:** Keine eigene Liste von Karten mit Rechten und Navigation; die Karte steht in den Einstellungen der Folie und kommt fertig ins Manifest (Namen aufgelöst, Hintergrund als Datei). Wiederverwenden heißt: Folie kopieren.
- **Hintergrund aus den Medien:** Bilder des Bereichs in der Fassung des Formats – so gelten die Positionen im Editor und auf dem Bildschirm für dasselbe Bild, und Hochladen, Prüfen und Verteilen gibt es schon.
- **Tastatur zuerst:** Hosts sind Knöpfe; Pfeiltasten und Zahlenfelder statt nur Ziehen, Verbindungen aus einer Liste statt Linien zeichnen (WCAG 2.5.7 Ziehbewegungen).
- **Zustand nur bei Bedarf:** Den Zustand aller Hosts holt der Worker nur für Quellen mit Karten; ohne Karte bleibt es bei der Übersicht.

## 2026-12 – Zabbix-Statistik (0.114.0)

- **Katalog statt Suche in Zabbix:** Die Auswahl der Werte liest einen Katalog in der Datenbank, den der Worker alle 15 Minuten lädt. So braucht die App das Token nie, und die Auswahl hängt nicht davon ab, ob Zabbix gerade antwortet. Obergrenze 5.000 Werte je Quelle; wer mehr braucht, schränkt die Host-Gruppen des API-Benutzers ein.
- **Ein Feld je Wert:** Werte mit verschiedenen Einheiten nie in einem Diagramm mit zwei Achsen; jedes Feld hat seine eigene Skala, Name und Host stehen im Feld (keine Legende). Zahlen (letzter Wert, Minimum, Maximum) als Text, die Linie zeigt nur den Verlauf.
- **Gemittelt auf 96 Punkte:** reicht für eine Linie auf dem Bildschirm und hält die Live-Daten klein; 7 Tage aus den Trends von Zabbix (Stundenmittel).

## 2026-12 – Zabbix-Übersicht mit Live-Daten (0.113.0)

- **Zahlen nicht ins Manifest:** Das Manifest ist signiert und ändert sich nur mit dem Inhalt; jede Minute ein neues Manifest hieße jede Minute Signatur, Versand und Umschalten auf allen Bildschirmen. Stattdessen ein eigener, kleiner Abruf (`/v1/live`) über dieselbe mTLS-Verbindung. Die Folie selbst steht im Manifest und läuft damit offline wie jede andere.
- **Nur, was das Manifest nennt:** Das Gateway liefert die Quellen, die das (vom Server gebaute) Manifest des Bildschirms nennt – so gilt Mitnutzung über Bereichsgrenzen ohne eigene Rechteprüfung, und ein Player kann keine fremde Quelle erfragen.
- **Nie übersprungen, Alter in Worten:** Eine leere oder alte Übersicht sagt, was los ist, statt zu verschwinden – für das Monitoring ist „keine Zahlen“ selbst eine Information.
- **Eigene Seite statt der Vorlagen-Seite:** Die Seite der Spielplan-Vorlagen ist ganz auf Spielstätten und Produktionen ausgelegt; die Zabbix-Folie hat nur Quelle und Titel. Keine eigene Bereichsfunktion: die Datenquelle des Bereichs ist der Schalter.
- **Löschen gesperrt statt stiller Lücke:** Eine genutzte Quelle lässt sich nicht löschen (Fremdschlüssel); die Seite nennt die Playlists.

## 2026-12 – Weitere Datenquellen, zuerst Zabbix (0.112.0)

- **Eigene Liste, Spielplan bleibt:** Zabbix kommt als erste Art in eine neue Liste der Datenquellen. Der Spielplan zieht erst um, wenn es mehrere Arten gibt (Intranet vorerst nicht); so bleibt der riskante Umbau außen vor.
- **Token nur als Datei in eigenem Verzeichnis:** In der Verwaltung steht nur der Name. Ein eigenes Verzeichnis statt `/run/secrets`, weil der Worker dort seine eigenen Passwörter und den CA-Schlüssel hat – sonst könnte jemand mit Verwaltungsrecht über den Namen eines Secrets dessen Inhalt an eine Adresse seiner Wahl schicken lassen.
- **Jede Minute:** Für das Monitoring reicht eine Minute (abgestimmt); Fehler behalten den letzten guten Stand.
- **Karten mit eigenem Editor (Variante b):** Es gibt noch keine Maps in Zabbix; die Karten entstehen in der App und folgen den Design-Bausteinen. Hosts, die es in Zabbix nicht mehr gibt, werden auf der Karte gemeldet.

## 2026-12 – Player-Updates zurückziehen und erneut versuchen (0.122.0)

- **Anlass:** Ein Update ließ sich nicht anhalten, und ein Bildschirm mit „Fehler“ blieb dauerhaft auf der alten Version – auch wenn die Ursache (z. B. Speicher, Netz) längst behoben war.
- **Zurückziehen bricht den Download ab:** Nach jeder Synchronisation teilt der Agent dem Updater das Ziel aus dem Manifest mit. Lädt er gerade eine andere Version (oder ist keine mehr freigegeben), bricht er den Download ab und löscht Paket und Teildateien. Ein laufendes Einspielen wird nie unterbrochen (die freie Partition würde sonst halb beschrieben zurückbleiben – unkritisch, aber ohne Nutzen).
- **Erneut versuchen statt neue Version bauen:** Befehl `update_erneut` je Bildschirm, nur wenn das Gerät für eine neuere Version „fehler“ oder „zurückgesetzt“ meldet und der Agent ab 0.122.0 läuft. Der Agent löscht den Vermerk und das Paket; Laden, Prüfen, Gesundheitsprüfung und Zurücksetzen laufen wie immer. Keine Sammelaktion: Ein Fehler soll je Gerät angesehen werden, bevor es wieder versucht.
- **Verworfen:** automatische Wiederholung nach Zeit – ein Image, das nicht startet, würde jede Nacht drei Neustarts auslösen.

## 2026-12 – Datenpartition verschlüsseln, Stufe 3b (0.123.0)

- **Bindung nur an Secure Boot (PCR 7)**, nicht an die Firmware-Version: Ein BIOS-Update soll kein Neukoppeln erzwingen. Wer ein anderes System startet oder Secure Boot ausschaltet, bekommt den Schlüssel trotzdem nicht.
- **Bestehende Geräte nur mit Hinweis:** Verschlüsselt wird nur, was mit 0.123.0 oder neuer installiert wurde (Merker im Image). Ein Image-Update verschlüsselt kein altes Gerät – sonst könnte ein Zurücksetzen auf eine ältere Version `/var` nicht mehr öffnen. Die Flotte zeigt „Daten nicht verschlüsselt“; Abhilfe ist die Neuinstallation mit „Gerät behalten“.
- **Ohne TPM 2.0 mit Warnung weiter** statt die Installation abzulehnen.
- **An Ort und Stelle verschlüsseln** (`cryptsetup reencrypt`) statt im Installer: Beim Installieren ist Secure Boot meist noch nicht an (Schlüssel trägt erst das installierte System ein), PCR 7 wäre danach anders. Reencrypt übersteht einen Stromausfall und behält alle Daten.
- **Fehlschlag:** Secure Boot an, TPM gibt nichts frei → neu anlegen (Vorlage aus dem Image für Paketstatus und Ordner), Gerät koppelt neu. Secure Boot aus → nichts löschen, Meldung im Startbild; Einschalten genügt.
- **/var immer über `/dev/mapper`:** Eine fstab für verschlüsselt und unverschlüsselt; unverschlüsselt als einfache Abbildung (`dmsetup`).
- **Kein Wiederherstellungsschlüssel**, keine Anzeige in der Geräte-Info (Sicherheitsstand nur in Diagnose und Notfall-Konsole).
- **DHCP mit MAC** (`ClientIdentifier=mac`): Die Vorgabe von systemd-networkd (DUID aus der Maschinen-ID) wechselt je Start, weil die Wurzel schreibgeschützt ist und keine feste Maschinen-ID hat – der DHCP-Server vergab je Start eine neue Adresse.

## 2026-12 – Zabbix: Access Points über die Seriennummer, Probleme wie in der Oberfläche (0.123.1)

- **Access Points:** Ein Access Point ist derselbe, wenn der SNMP-Index gleich ist (die Seriennummer als OID-Zeichenkette), nicht der Name. Standorte benennen ihre Access Points oft gleich; das Zusammenlegen über den Namen setzte alle gleich benannten an einen Standort.
- **Probleme:** Zahl und Liste aus `problem.get` (ohne unterdrückte), gefiltert auf Trigger, die `trigger.get` mit `monitored` liefert – so zählt die Folie, was die Zabbix-Oberfläche zeigt. Vorher Zahl aus `problem.get` und Liste aus `trigger.get`; ein Problem eines deaktivierten Triggers blieb in der Zahl.

## 2026-12 – Feste Maschinen-ID aus der Firmware (0.124.0)

- **Problem:** Ohne `/etc/machine-id` auf der schreibgeschützten Wurzel vergab systemd die ID je Start neu: ein Journal-Ordner je Start (räumt das Journal nicht selbst auf), neue DHCP-Kennung (seit 0.123.0 mit MAC umgangen).
- **Lösung:** `systemd.machine_id=firmware` in der Kernel-Kommandozeile – die UUID des Mainboards, je Gerät verschieden (an den Pilotgeräten geprüft), ohne Datei und ohne Eingriff ins Einspielen von Updates. Debian 13 (systemd 257) kennt die Option.
- **Verworfen:** ID beim Installieren erzeugen und bei jedem Update in die neue Systempartition kopieren – eindeutig auch bei Platzhalter-UUIDs, aber mehr Teile im Update. Bleibt der Rückfall, falls Hardware mit doppelten UUIDs kommt (Prüfliste im Image-README).
- Alte Journal-Ordner löscht `infobildschirme-journal-aufraeumen.service` beim Start (nur Ordner mit 32 Hex-Zeichen, nicht der aktuelle).

## 2026-12 – WLAN-Verlauf und Standort-Verbindungen mit 24 Stunden (0.125.0)

- **WLAN-Verlauf selbst sammeln:** Die Zahl der Geräte je AP hat in der Vorlage keine Trends (trends 0), ein Verlauf aus Zabbix ginge nur über die History aller APs. Der Server schreibt stattdessen die Summe bei jedem Abruf in den Stand – ein Punkt je 5 Minuten, klein und ohne Zusatzabfrage. Nachteil: der Verlauf beginnt erst mit der Folie.
- **Unterbrechungen aus den Trends:** `vpn.tunnel.status` hat stündliche Trends; aus dem Schnitt (1 = unten, 2 = oben) folgen die Minuten unten. Die laufende Stunde kommt aus der History. „Unten“ in einer Stunde heißt: alle Tunnel des Paars mit Werten waren unten, sonst „eingeschränkt“.
- **Verkehr über die Schnittstelle des Tunnels** (abgestimmt): Die Vorlage misst keinen Verkehr je Tunnel. Bei IPsec heißt die Schnittstelle wie Phase 1, also passt der Name oder sein Anfang. Gezählt wird nur eine Seite, weil beide Enden denselben Verkehr sehen.
- **Karten nur bei wenigen Verbindungen:** Bis 4 passen Karten mit beiden Verläufen auf die Folie; ab 5 wäre es zu klein, dann die Liste. Verfügbarkeit in Prozent entfällt bewusst (abgestimmt): die Kästchen zeigen, wann etwas war.
- **Fehler im Verlauf sind kein Fehler der Folie:** Fehlt das Recht auf Trends oder schlägt die Abfrage fehl, bleibt der Zustand der Tunnel und die Folie zeigt die Liste.

## 2026-12 – Erinnerung an das Secure-Boot-Zertifikat (0.126.0)

- **Erinnern statt verlängern** (abgestimmt): Die Firmware prüft beim Start nur die Signatur, nicht das Ablaufdatum. Ein neues Zertifikat hieße, jedes Gerät vor Ort neu einzutragen – das lässt sich nicht automatisieren, ohne Secure Boot aufzuweichen. Deshalb nur Ablaufdatum und Hinweis ab 12 Monaten, im Bau und in der Verwaltung.
- **Zertifikat neben dem signierten Inhalt:** Der Agent liest `inhalt.json` mit `DisallowUnknownFields`; ein neues Feld dort würde Updates auf Playern bis 0.125 scheitern lassen. `secure-boot.pem` liegt deshalb als eigene, optionale Datei im Paket und dient nur der Anzeige.
- **Fingerabdruck je Version:** Ein Update, das mit einem anderen Schlüssel signiert ist, startet auf Geräten mit dem alten Eintrag nicht. Die Seite meldet den Wechsel gegenüber der Version davor; eine Sperre gibt es nicht, weil ein geplanter Wechsel (alle Geräte neu eingetragen) möglich bleiben muss.

## 2026-12 – Zabbix-Netzwerk (0.127.0)

- **Uplink über die Portbeschreibung** (abgestimmt): Ports, deren Beschreibung (ifAlias) mit „Uplink“ beginnt. Die Standard-Vorlagen geben sie als Tag `description` mit; die IT pflegt sie am Switch ohnehin. Die höchste Geschwindigkeit als Merkmal wäre ungenau (Server- und Stack-Ports).
- **Geräte über Host-Gruppen:** wie bei „Engpässe“ wählt die Folie Gruppen; je Auswahl ein Stand. Eine eigene Gerätesuche nach Vorlage entfällt, die Gruppen hat die IT schon.
- **Fehler beim letzten Abruf:** Die Fehler-Items sind Raten je Sekunde; eine Stunde zurück bräuchte die History jedes Ports bei jedem Abruf. Die Folie nennt deshalb Ports, deren letzter Wert über 0 liegt.
- **Grenzen 80/90 % wie Firewalls und Engpässe** statt 70/90 % aus dem Entwurf: dieselbe Bedeutung von „hoch“ und „kritisch“ auf allen Folien.

## 2026-12 – Navigation „Inhalte“ als gruppierte Seitenleiste (0.128.0)

- **Variante A** (abgestimmt) statt Reiter mit Trennern (B): Auf dem Handy blieben bei B drei Zeilen Reiter. A nutzt die Seitenleiste der Verwaltung, also ein Muster für alle Bereiche mit mehr als 6 Unterpunkten.
- **Gruppen nach Aufgabe:** Planen (was wann läuft), Bausteine (woraus es besteht), Dauerhaft (Wegweiser). „Inhalte“ öffnet die Playlists.

## 2026-12 – Begriffe und Zustandsfarben (0.129.0)

- **Bildschirmgruppen, Textvorlagen** (abgestimmt): Nur Menü, Titel, Pfad und Hinweise heißen so; Knöpfe wie „Gruppe anlegen“ bleiben kurz, weil die Seite den Zusammenhang gibt. Im Fließtext des Handbuchs bleibt „Gruppe“, wo klar ist, was gemeint ist.
- **Zustandsfarben der Zabbix-Folien:** ok grün, leicht `--warning`, Hinweis `--screen-important`, Problem `--danger`, unbekannt grau. Die WLAN-Folie wich ab (Problem orange, Hinweis gelb) und folgt jetzt der Regel: ein Access Point unten ist rot.

## 2026-12 – Seitenleiste in allen Bereichen mit Unterpunkten (0.130.0)

- Auf Wunsch einheitlich statt erst ab 6 Unterpunkten: Bildschirme (IT) hat jetzt auch die Seitenleiste, ohne Gruppenüberschrift (`gruppe: ''`). Ein einzelner Unterpunkt bekommt keine Leiste.

## 2026-12 – Einrichtung als Checkliste statt Assistent (0.131.0)

- Kein Assistent mit eigenen Formularen: die Seiten der Verwaltung bleiben der Ort zum Einrichten, sonst gäbe es jede Eingabe doppelt. Die Übersicht zeigt der IT eine Checkliste, deren Haken die App aus den Daten setzt.
- Schritte lassen sich überspringen (z. B. ohne Spielplan-API oder ohne Ring 0) und die Karte ausblenden – auf Wunsch, weil nicht jede Installation alle Schritte braucht. Die Wahl gilt für die ganze IT, nicht je Person, und steht im Protokoll. Ein übersprungener Schritt zählt als erledigt; was die App als erledigt erkennt, zeigt sie nie als übersprungen.

## 2026-12 – Lighthouse ruht, axe-core bleibt die Prüfung

- Lighthouse braucht `puppeteer-core`, und jede Version, die älter als 14 Tage ist, zieht `chromium-bidi` in einer Version ohne Herkunftsnachweis, obwohl frühere Versionen einen hatten. `trustPolicy: no-downgrade` verhindert die Installation; die Regel wird dafür nicht aufgeweicht.
- Die Barrierefreiheits-Bewertung von Lighthouse beruht auf axe-core. Die E2E-Tests prüfen jede Seite in drei Profilen mit axe-core und scheitern an jedem schweren Verstoß – das ist strenger als eine Punktzahl ab 95.
- Wieder aufnehmen, wenn `puppeteer-core` eine Version mit Herkunftsnachweis zieht.

## 2026-12 – Elemente unterscheidbar statt flach (0.132.0)

- Bisher lagen Karten flach auf der Seite (Kontrast 1,10:1, Rand fast unsichtbar), sekundäre Knöpfe hatten einen Rand unter 3:1, Textknöpfe sahen aus wie Links, Filter wie Knöpfe. Bedienbar war alles nur über die Beschriftung.
- Jetzt: dunklere Seite, Karten mit Rand und leichtem Schatten; Rand sekundärer Knöpfe 3,7:1; Textknöpfe gerahmt; Filter grau gefüllt; Status immer als Chip mit Rand; Hinweise mit Symbol und Rand; Seitenleiste ohne Karte.
- „Speichern“ und „Übernehmen“ sind grün (`sg-btn--confirm`), wie es die Design-Bausteine für Bestätigen-Knöpfe vorsahen; Blau bleibt für Neues und die Hauptaktion. Ersetzt die Regeln „Karten liegen flach, Schatten nur für Schwebendes“ und „Rand der sekundären Knöpfe bewusst unter 3:1“.

## 2026-12 – Standort-Verbindungen über 7 Tage (0.133.0)

- Die Karten der Folie „Standort-Verbindungen“ zeigen 7 Tage statt 24 Stunden: Unterbrechungen und Verkehr einer Woche sagen mehr über eine Verbindung als ein Tag. Auflösung bleibt die Stunde (168 Werte, Zabbix-Trends); das Band hat keine Lücken je Stunde mehr, nur an Mitternacht.
- Fest 7 Tage, keine Auswahl auf der Folie. Die WLAN-Folie bleibt bei 24 Stunden (eigener Verlauf des Servers alle 5 Minuten).
- Server und Player dürfen in beliebiger Reihenfolge aktualisiert werden: der Stand trägt die Woche zusätzlich, die 24-Stunden-Felder bleiben.

## 0.133.1 – Bildschirmfoto als PNG, cryptsetup im Arbeitsordner

- **Bildschirmfoto:** `grim` aus Debian 13 ist ohne JPEG gebaut („jpeg support disabled“); jedes Foto und damit die Bildprüfung scheiterten. Der Dienst schreibt PNG mit schwacher Kompression (`-l 1`, wenig Rechenzeit auf dem Player), der Agent wandelt es mit der Go-Standardbibliothek in JPEG (Qualität 80) um. Gespeichert und hochgeladen wird weiter JPEG; Server, Datenbank und Bildprüfung bleiben unverändert. Ein JPEG nimmt der Agent weiter unverändert an. Verworfen: ImageMagick oder ein eigenes grim im Image (mehr Pakete, mehr Angriffsfläche).
- **Verschlüsselung der Datenpartition:** `cryptsetup reencrypt --encrypt` legt eine temporäre Kopfdatei im aktuellen Ordner an. Beim Start ist das `/` (schreibgeschützt), daher scheiterte das Verschlüsseln bei jedem Start und hielt den Start rund zwei Minuten auf. `infobildschirme-daten` wechselt vor allem anderen in seinen Arbeitsordner unter `/run` (tmpfs, nur root). Der Test in `os-image/test.sh` ruft das Skript aus einem anderen Ordner auf und schlägt fehl, wenn cryptsetup nicht im Arbeitsordner läuft.

## 0.133.2 – WLAN im Dauerbetrieb

- **Anlass:** Ein Player im Dauerbetrieb über WLAN wechselte innerhalb einer Stunde mehrfach den Access Point und verlor dabei jedes Mal seine Adresse („DHCP lease lost“); dazu kamen Abbrüche mit Grund 4 (`from_ap: false`, also vom Gerät selbst, auch bei gutem Signal).
- **Adresse beim Wechsel behalten:** `IgnoreCarrierLoss=3s` in `30-wlan.network`. Ohne die Zeile folgt networkd `ConfigureWithoutCarrier=no` und verwirft Adresse und Routen beim kurzen Trägerverlust während des Wechsels. 3 s decken den Wechsel ab; ist das WLAN länger weg, wird wie bisher neu konfiguriert.
- **Kein Stromsparen:** `[DriverQuirks] PowerSaveDisable=*` in iwd, für alle Treiber. Player hängen am Netzteil; im Stromsparbetrieb verpassen manche Karten und USB-Sticks Beacons und trennen. Für alle statt für einen Treiber, weil verschiedene Karten im Einsatz sind.
- **Nicht geändert:** die Schwellen für den Wechsel (Vorgabe −70 bzw. −76 dBm). Die beobachteten Wechsel gingen zum stärkeren Access Point; das Hin und Her war Folge der Abbrüche.
- **Spec:** WLAN ist nicht mehr nur Notlösung, sondern wo kein Kabel liegt auch im Dauerbetrieb zulässig; Kabel bleibt erste Wahl und hat Vorrang.

## 0.133.3 – Download des Sticks ohne `download`-Attribut

- Der Link „Stick herunterladen“ hatte `download`. Lehnte der Server ab (Anmeldung älter als 15 Minuten → Weiterleitung, Stick gelöscht → 404), speicherte der Browser die Antwort als Datei (`updates.htm`) statt sie zu zeigen. Ohne das Attribut lädt der Browser den Stick trotzdem herunter (`Content-Disposition: attachment`), eine Ablehnung erscheint als Seite.
- Die Seite bekommt das Ende der 15 Minuten als feste Zeit (`frischBis`) und tauscht den Knopf 10 s vorher gegen „Neu anmelden zum Herunterladen“. Feste Zeit statt Restdauer, damit ein Neuladen der Seitendaten die Frist nicht neu startet; die 10 s fangen eine etwas abweichende Uhr am Rechner ab. Maßgeblich bleibt die Prüfung beim Download.

## 0.133.4 – Wartezeit auf /var beim Verschlüsseln, Stick öffnet halb verschlüsselte Partitionen

- **Notfallmodus nach 90 s:** Ab 0.133.1 lief das Verschlüsseln an Ort und Stelle zum ersten Mal wirklich. `/var` hängt am Gerät `/dev/mapper/infobildschirme-daten`, das erst danach entsteht. systemd wartet auf Geräte aus `/etc/fstab` aber nur 90 s – unabhängig von `TimeoutStartSec` des Dienstes. Danach gab es `/var` auf, ging in den Notfallmodus und beendete dabei auch das Verschlüsseln; jeder Neustart kam wieder nur 90 s weit. Lösung: `x-systemd.device-timeout=3h` am Eintrag für `/var`, gleich `TimeoutStartSec`; `os-image/test.sh` prüft die Gleichheit.
- **Startbild:** Der Fortschritt geht nur noch bei neuer Prozentzahl an plymouth (höchstens rund 100 Meldungen). Das Startbild war beim Verschlüsseln abgestürzt; die Ursache ist nicht sicher geklärt, die Zahl der Meldungen ist ein Verdacht.
- **Stick, „Gerät behalten“:** Nach unterbrochenem Verschlüsseln muss cryptsetup beim Öffnen den letzten Abschnitt reparieren, was nur schreibend geht. Der Stick öffnet erst lesend, sonst schreibend – der Datenträger wird danach ohnehin neu geschrieben. Die Meldung beim Scheitern nennt den Fehler von cryptsetup.

## 0.133.5 – Live-Daten: kleiner, höhere Grenze, Hinweis nach Ursache

- **Anlass:** Zabbix-Folien zeigten oft „Zahlen von … Uhr – Zabbix ist gerade nicht erreichbar.“, obwohl der Server Zabbix erreichte. Seit 0.133.0 tragen die Live-Daten je Tunnel und Schnittstelle 7 Tage (168 Werte), die Verkehrswerte als ungerundete Mittelwerte aus Zabbix. Agents bis 0.133.4 nehmen höchstens 256 KiB und verwerfen größere Antworten still.
- **Kleiner:** Verkehrswerte in bit/s auf drei signifikante Stellen und ganze Zahlen (`bitRunden`). Die 24-Stunden-Felder bleiben für Player vor 0.133.0.
- **Grenze:** Agent 2 MiB. Das Gateway schreibt ab 192 KiB eine Warnung ins Log (je Player höchstens einmal je Stunde), mit der Grenze, die gerade überschritten wird.
- **Hinweis nach Ursache:** Die Player-Oberfläche vergleicht `abgerufen_am` der Live-Daten mit der Uhr. Sind die Live-Daten selbst älter als 5 Minuten, heißt es „keine neuen Daten vom Server“ (offline, zu groß), sonst wie bisher „Zabbix ist gerade nicht erreichbar“.
- **Abruf-Protokoll:** zeigt die Dauer jedes Abrufs; ab einer Minute mit Hinweis, weil dann Abrufe ausfallen.

## 0.133.6 – Fortschritt beim Verschlüsseln mit Restzeit

- Das Startbild zeigte beim Verschlüsseln nie eine Prozentzahl: Das Skript las aus `--progress-json` die Felder `bytes` und `device_bytes`; laut cryptsetup-reencrypt(8) heißen sie `device_bytes` (bisher) und `device_size` (gesamt). Der Test hatte dasselbe falsche Format nachgebaut. Jetzt prüft er das Beispiel aus der Hilfe.
- Ausgewertet werden stdout und stderr zusammen, weil die Hilfe nicht sagt, wohin cryptsetup schreibt; was kein Fortschritt ist, landet in der Fehlerdatei.
- Dazu die Restzeit aus `eta_ms` („noch etwa 4 Min.“, unter einer Minute „noch unter 1 Min.“). An plymouth geht nur ein geänderter Text.
- Verworfen: Fortschritt aus der Ferne. Während des Verschlüsselns ist `/var` nicht eingehängt, Agent und VPN laufen nicht.

## 0.133.7 – Layout-Prüfung im E2E, Abstände nur aus Tokens

- **Anlass:** Achsentexte im Diagnose-Verlauf liefen aus der Karte, und eine Fehlermeldung an der Dauer drückte den Namen einer Folie auf einen Buchstaben Breite. axe-core prüft so etwas nicht.
- **Layout-Prüfung** (`e2e/tests/layout.ts`) hängt an `expectNoSeriousA11yViolations` und läuft damit auf jedem geprüften Screen in drei Profilen: Überlauf aus gerahmten Elementen, Buchstaben-Umbruch, abgeschnittener Text ohne Auslassungszeichen, gerahmte Elemente mit weniger als 4 px Abstand. Ausgenommen: Text nur für Screenreader, Inhalt geschlossener `details`, fest positionierte Elemente (Toasts), was ein Vorfahr selbst abschneidet. Absichtlich verbundene Gruppen tragen `data-verbunden` – die Ausnahme steht im Code, nicht im Test.
- Gemessen werden Ränder, nicht der optische Eindruck (gleiche Farben nebeneinander fallen nicht auf); Rahmen nur aus Schatten zählen nicht.
- **Abstände:** `lib/abstaende.test.ts` lässt für padding, margin und gap nur Tokens (auch über eigene Variablen und calc), 0 und auto zu; dazu Haarlinien von 1–2 px und Prozent für die Bildschirm-Vorschauen. Übrige Werte stehen mit Grund in einer Liste – vor allem aus den Design-Bausteinen übernommene Werte (Chip, Anmeldeseite), die dort zuerst geändert werden müssten.
- **Erste Funde behoben:** Achse im Verlauf (Breite nach dem längsten Text, Werte ab 0 nicht mehr darunter), Playlist-Zeile (Fehlertext bricht um, Name mit Mindestbreite, Speicherleiste nennt ungültige Dauern), Tabellen mit Abstand zur folgenden Karte, Knöpfe in Update-Zeilen, Hinweis und Knopf in Bereiche, Laufband der Darstellungs-Vorschau mit Auslassungszeichen.

## 0.133.8 – Kreis bis zur nächsten Folie auf Zabbix-Folien

- **Abgestimmt:** Wie der Seitenkreis des Monatsspielplans bekommen Zabbix-Folien unten rechts einen Kreis, der sich bis zur nächsten Folie füllt – zweite bewusste Ausnahme von „keine Bewegung außer Folienwechsel“. Auf Monitoring-Wänden will man sehen, wie lange eine Ansicht noch steht.
- Ein Baustein für beide (`FolienUhr.svelte`), gleiche Farben (Akzent auf heller Spur); auf Zabbix-Folien allein in der Ecke etwas größer (44 Design-Pixel).
- Der Kreis zeigt die tatsächliche Zeit bis zum Wechsel: bei Bildschirmen im gemeinsamen Takt die Restzeit des Takts (er beginnt dann schon teilweise gefüllt). Läuft nur eine Folie (kein Wechsel), gibt es keinen Kreis.
- Er steht innerhalb des Sicherheitsrands. Übersicht und Statistik haben unten keine Zusammenfassungszeile; sie halten unten Platz frei, solange der Kreis steht. Die übrigen Zabbix-Ansichten haben links unten ihre Zusammenfassung, rechts ist frei.

## 0.134.0 – Geräte-Info: direkt oder über Relay; Netztests im Image

- **Anlass:** Player im WLAN verloren immer wieder die Verbindung. Dass sie den Server nur über das Relay des VPN erreichten, war ohne den Statusbefehl des Clients nicht zu sehen; `ping` und `tracepath` fehlten für die weitere Suche.
- **Anzeige:** Die Zeile „VPN-Verbindung“ bekommt den Zusatz „direkt zum Server“ oder „über Relay zum Server“. Ein Relay ist kein Fehler: Der Schritt bleibt ✓.
- **Weiter ohne Produkt im Repository:** Die frühere Entscheidung gegen Statusbefehle des Clients wird eingegrenzt, nicht aufgehoben. Der Befehl steht nur lokal in `bau.conf` (`VPN_STATUS`); der Agent kennt nur das Feld `connectionType` je Gerät und vergleicht Adressen, Netze und Namen mit dem Gateway. Rohtexte werden weder gezeigt noch protokolliert.
- **Eigener Dienst als root** (`infobildschirme-vpn-weg`), weil Clients Einzelheiten nur root bzw. dem Besitzer der Verbindung nennen. Der Agent bleibt ohne zusätzliche Rechte und liest ein Wort aus `/run`; älter als 3 Minuten gilt es als unbekannt.
- **`iputils-ping` und `iputils-tracepath`** im Image: klein, aus Debian, ohne Dienst. Nur für die IT per SSH oder in der Notfall-Konsole.

## 0.134.1 – Mitbestimmung nicht Teil des Projekts

- Die Mitbestimmung regelt der Betreiber außerhalb dieses Projekts. Der Hinweis bei der Aufbewahrungsdauer des Protokolls und die offenen Punkte dazu in Spec und Datenschutz entfallen; damit gilt auch die frühere Vorgabe nicht mehr, Screenshots und Logs erst nach einer Vereinbarung zu nutzen.
- Unverändert: keine Auswertung von Personen über Protokoll, Screenshots oder Logs. Ältere Einträge hier und im CHANGELOG bleiben als Verlauf stehen.

## 2026-12 – Wartezeit für neue Versionen: 7 statt 14 Tage

- Dependabot schlug Versionen nach 7 Tagen vor, `minimumReleaseAge` und `CLAUDE.md` verlangten 14: Vorschläge lagen eine Woche, bevor sie erlaubt waren. Jetzt gilt überall 7 Tage (abgestimmt).
- Die Wartezeit schützt vor manipulierten Paketen, die meist innerhalb weniger Tage auffallen. Unverändert: feste Versionen, Prüfung des Herkunftsnachweises (`trustPolicy: no-downgrade`), Actions auf Commit-SHA.

## 0.134.2 – Hängendes Bild: Selbstheilung, ruhiger Kreis, Start ohne Netz

- **Anlass:** Auf einem Player blieb eine Folie stehen, während die Oberfläche weiter wechselte. Der Grafiktreiber hatte Bilder abgelehnt („Atomic commit failed: Device or resource busy“); cage prüft das Ergebnis der Ausgabe nicht und blieb auf dem alten Bild. Der Watchdog half nicht, weil die Oberfläche sich weiter meldete.
- **Selbstheilung** (abgestimmt): Bildprüfung alle 2 Minuten (abwechselnd 17 Sekunden später, damit sie nicht im Gleichlauf mit der Playlist immer dieselbe Folie trifft). Neustart der Anzeige nur bei klarem Befund: zweimal hintereinander kein Bildschirmfoto, oder dreimal genau dasselbe Bild bei jeweils anderer Folie. Höchstens dreimal je Stunde; hilft es dreimal nicht, bleibt es bei der Meldung, bis wieder ein gutes Bild kommt.
- **Kein Neustart**, wenn nur die Oberfläche lange dieselbe Folie zeigt: Das kann richtig sein (sonst ist gerade nichts zu zeigen). Es bleibt ein Hinweis. Auch bei schwarzem Bild bleibt es beim Hinweis.
- **Der Kreis** rückt je Sekunde weiter. Als laufende Animation ließ er rund 60-mal je Sekunde ein neues Bild ausgeben; damit häuften sich die abgelehnten Bilder deutlich.
- **Start:** Der Agent wartet nicht mehr auf das Netz („offline zuerst“); der Kiosk hängt am Agent und wartete mit. Wer das Netz braucht (VPN-Anmeldung), dem reicht eine verbundene Schnittstelle, höchstens 30 Sekunden.
- **Offen:** Die Ausgabe über die ältere Schnittstelle des Treibers (`WLR_DRM_NO_ATOMIC=1`) könnte die Ursache beheben. Sie wird erst auf einem Gerät erprobt.

## 0.135.0 – Agent-Updates ohne Betriebssystem, Etappe 1 (Player)

- **Anlass:** Die meisten Änderungen betreffen nur Agent und Oberfläche, brauchten aber jedes Mal ein ganzes Image samt Neustart; im WLAN dauert der Download lange. Vor 1.0 (abgestimmt), weil in der Zeit des Rollouts die meisten Korrekturen anfallen.
- **Ein Paket für Agent und Oberfläche**, weil beide zusammenpassen müssen. Image-Updates bleiben: Kernel, Dienste und Rechte kommen nur damit.
- **Root nur aus dem Image:** Ein fehlerhaftes Paket kann den Weg für Image-Updates nicht beschädigen. Das Paket läuft nur mit dem Konto und der Härtung des Agents.
- **Prüfen bei jedem Start, aber ohne Uhr:** Die Datenpartition ist beschreibbar und nicht auf jedem Gerät verschlüsselt. Beim Übernehmen muss das Signatur-Zertifikat gültig sein; danach zählt nur noch die Signatur, sonst fiele der Player nach Ablauf des Zertifikats (397 Tage) oder mit falscher Uhr auf das Image zurück.
- **Entpackt nach `/run`** statt auf die Datenpartition: Was läuft, ist genau das eben Geprüfte. Kosten: einige MB Arbeitsspeicher.
- **Oberfläche nie aus dem Zwischenspeicher** (`no-store` für `index.html`): Nach dem Zurücksetzen sind die Dateien älter als die gemerkten; „nicht geändert“ hätte die Seite der gescheiterten Version stehen lassen.
- **Zwei Versionen:** Das Image-Update vergleicht mit der Version des Images, nicht mehr mit der des laufenden Agents. Sonst würde ein Player nach einem Agent-Update das Image derselben Version überspringen.
- **Nicht gewählt:** `systemd-sysext` (legt sich schreibgeschützt über `/usr`, stört die nächtlichen apt-Updates), Debian-Paket per apt (keine Ringe, kein Zurücksetzen).
- **Reihenfolge:** Ältere Oberflächen lehnen ein Manifest mit `agent_update` ganz ab. Etappe 2 darf das Feld nur Playern schicken, deren Image es kennt. Den Stand eines Agent-Updates meldet der Player bis dahin nur im Journal.

## 0.135.1 – Schneller wieder verbunden

- **Anlass:** Nach WLAN-Ausfällen stand das VPN wieder, der Player blieb aber noch mehrere Minuten offline: Die Pause zwischen zwei Versuchen verdoppelte sich bis auf 5 Minuten (mit Zufall 7,5), und der Agent merkt nicht, dass das Netz zurück ist.
- **Pause höchstens 30 Sekunden**, dazu bis zu 50 % Zufall (abgestimmt). Der Zufall bleibt, damit nach einem Neustart des Servers nicht alle Player gleichzeitig kommen; ein Versuch alle 30 bis 45 Sekunden belastet das Gateway kaum.
- **Nicht geändert:** 90 Sekunden bis zum Abbruch einer stillen Verbindung. Kürzer würde im schwachen WLAN mehr Abbrüche auslösen.
- **Nicht gewählt:** auf das Betriebssystem hören (Netz wieder da). Das WLAN steht oft schon, bevor das VPN den Server erreicht; die kurze Pause deckt beides ab.

## 0.135.2 – Startbild bleibt bis zum Start der Anzeige

- **Anlass:** Nach dem Logo blieb der Bildschirm rund 20 Sekunden schwarz.
- **Ursache:** `plymouth-quit.service` wartete nicht auf den Kiosk und beendete das Startbild gleich nach den Grunddiensten. `--retain-splash` hält das Bild danach vermutlich nicht, weil beim Schließen der Grafikausgabe die leere Konsole zurückkommt (aus dem Quelltext abgeleitet, nicht am Gerät gemessen).
- **Gewählt:** `plymouth-quit` läuft erst nach dem Kiosk (`After=`). **Nicht abgeschaltet**, wie zuerst vorgeschlagen: `getty@tty9` (Notfall-Konsole) wartet auf `plymouth-quit-wait`. Käme der Kiosk nie so weit, das Startbild zu beenden, fehlte ohne diesen Dienst auch die Konsole.
- **Geprüft:** `systemd-analyze verify` findet mit den Diensten aus dem Image und den Plymouth-Diensten keinen Zyklus. Die Dauer am Gerät ist noch zu messen.
- **Offen gelassen:** die wenigen Sekunden, bis Chromium zeichnet. Sie zu überbrücken bräuchte ein eigenes Fenster in `cage`; erst, wenn es noch stört.

## 0.135.3 – Startbild-Änderung aus 0.135.2 zurückgenommen

- **Anlass:** Nach dem Update auf 0.135.2 blieben Player schwarz.
- **Ursache (aus dem Quelltext, am Gerät noch zu bestätigen):** Der Kiosk sollte das Startbild selbst beenden. Sein `ExecStartPre` läuft aber als Konto `kiosk`, und plymouthd lehnt Anfragen ohne root ab; wegen des `-` davor fiel das nicht auf. Vor 0.135.2 hatte `plymouth-quit` das Startbild schon vorher beendet. Danach hielt es den Bildschirm noch, als `cage` ihn übernahm.
- **Zurückgenommen statt nachgebessert:** Ein bekannter Stand ist hier mehr wert als ein paar Sekunden Logo. Ein neuer Versuch (Beenden als root, `ExecStartPre=-+…`) kommt erst nach einem Test auf einem echten Gerät.
- **Warum kein Zurücksetzen:** Die Gesundheitsprüfung verlangt nur, dass die Oberfläche lebt und Gateway oder Manifest da sind. Ob ein Bild auf dem Display ankommt, prüft sie nicht. Offen, mit der Person zu klären.

## 0.136.0 – Agent-Updates ohne Betriebssystem, Etappe 2 (Verwaltung)

- **Dieselben Ringe, eigene Freigabe:** Ein Bildschirm hat nur einen Ring. Image und Agent-Paket derselben Version stehen als zwei Zeilen unter „Versionen“ und werden getrennt freigegeben.
- **Nur an passende Player:** Das Manifest nennt ein Agent-Paket erst, wenn das Gerät ein Image ab 0.135.0 meldet, weil ältere Oberflächen das ganze Manifest ablehnen. Meldet ein Gerät ein anderes Image (Update, Gerätetausch), baut der Worker die Manifeste neu.
- **Das Image geht vor:** Ist für den Ring ein Image mit gleich neuem oder neuerem Agent freigegeben, bekommt der Player kein Agent-Paket. Sonst lüde er beides, und der Agent startete zweimal neu.
- **Version des Images statt des Agents:** Verteilung, Anzeige und Löschen von Images richten sich nach dem gemeldeten Image. Der Agent kann neuer sein; bisher galten beide als gleich.
- **Der Server prüft das Archiv wie der Player** (Namen, keine Verweise, Größe), bevor er signiert: Ein Paket, das jeder Player ablehnt, soll nicht erst in Ring 0 auffallen.
- **Agent 0.135.x meldet Agent-Updates noch nicht.** Bis ein neuerer Agent läuft, zeigt die Verwaltung „Wartet – Noch keine Meldung vom Gerät“ und erkennt den Erfolg an der gemeldeten Version. Ein Fehlschlag beim allerersten Paket ist deshalb nur im Journal des Geräts zu sehen.
- **Agent-Paket allein ohne mkosi:** `build.sh --agent` baut nur Agent und Oberfläche, das dauert wenige Minuten statt 10 bis 20. Das Paket enthält nichts aus `lokal/`, also keine Schlüssel.

## 0.137.0 – Updates übersichtlicher (nach Mockup abgestimmt)

- **Anlass:** In „Stand je Bildschirm“ wiederholte jede Zeile die ganze Schrittfolge, der Status stand doppelt, und mit Image und Agent untereinander wurden die Zeilen noch länger. Zwischen Rollout und Bildschirmen lag die Versionstabelle.
- **Der nächste Schritt steht oben:** Geprüfte Pakete warten in der Karte „Rollout“ auf ihre erste Freigabe. Nicht angeboten wird, was schon einmal zurückgezogen wurde (aus dem Protokoll gelesen) oder auf einem Bildschirm war: Eine wegen eines Fehlers zurückgezogene Version soll nicht als Empfehlung wiederkommen.
- **Warnen statt sperren:** Vor dem nächsten Ring nennt der Dialog Bildschirme früherer Ringe, die Probleme melden oder die Version noch nicht haben. Sperren würde ein ausgeschaltetes Gerät zum Hindernis für alle machen. Bildschirme ohne Gerät und solche, für die eine andere Version vorgesehen ist, zählen nicht.
- **Reihenfolge nur beim Laden:** Probleme zuerst, aber Live-Ereignisse sortieren nicht um. Sonst spränge die Zeile unter der Maus weg, und ein offener Dialog ginge zu.
- **Preis:** Prüfsumme und Secure Boot liegen einen Klick tiefer unter „Details“. Ein anderes Zertifikat steht weiter sichtbar an der Version und zusätzlich als Warnung vor der ersten Freigabe.

## 0.138.0 – Bildprüfung nach Updates

- **Anlass:** 0.135.2 galt als gesund, obwohl die Player schwarz blieben. Die Oberfläche lebte, nur kam kein Bild an. Im Log scheiterten zwei Bildschirmfotos, danach startete die Selbstheilung die Anzeige neu.
- **Gewählt:** Der Agent meldet sich nach einem neuen Image oder Agent-Paket erst gesund, wenn ein Bildschirmfoto ein Bild zeigt. Weil die Prüfung vor der Gesundmeldung sitzt, gilt sie für beide Arten von Updates.
- **Neu ist, was zuletzt nicht gesund lief:** Der Agent merkt sich Agent- und Image-Version des letzten gesunden Starts. Gewöhnliche Neustarts prüft er deshalb nicht, und nachts erscheint dann keine helle Seite.
- **Schutz vor falschem Zurücksetzen:** Die 2 Minuten zählen erst ab dem Lebenszeichen; bei dunklem Inhalt gibt es eine helle Prüfseite; ohne Display genügt das Gateway; ein Foto zählt nur, wenn auf dem Gerät schon eines gelungen ist (bis 0.133.1 war die Funktion selbst defekt).
- **Selbstheilung pausiert** während der Prüfung. Bei einem Image startet die Anzeige nicht neu, weil der Fehler beim nächsten Start wiederkäme. Bei einem Agent-Paket einmal, weil `cage` weiterläuft und schon vorher gehangen haben kann.
- **Sofort zurück:** Eine Datei `ungesund` beendet das Warten, statt die 10 Minuten abzuwarten. Eine ältere Aufsicht im Image kennt sie nicht und wartet die Frist ab.
- **Keine neuen Felder im Protokoll:** Der Grund steht in der vorhandenen Meldung, „Bild noch nicht geprüft“ folgt aus dem fehlenden Ergebnis.
- **Grenzen:** Kabel, Eingang und defekte Displays fallen nicht auf. Das erste Update auf 0.138.0 ist noch nicht abgesichert, weil der Vermerk über ein gelungenes Foto fehlt.
- **DNS-Fehlalarm:** Die erste Namensauflösung lief vor dem VPN, die nächste erst nach 5 Minuten. Jetzt wiederholt der Agent sie nach jedem Verbinden.
- **Noch zu prüfen:** Zurücksetzen mit einem absichtlich kaputten Image auf einem echten Gerät in Ring 0.

## 0.139.0 – Eine Versionsnummer, Angabe je Teil

- **Anlass:** Server, Image und Agent haben nach den Agent-Paketen verschiedene Nummern. Ohne weitere Angabe sieht eine ältere Nummer wie ein Rückstand aus.
- **Eine gemeinsame Nummer statt drei Zähler** (abgestimmt): Alles kommt aus einem Repo und wird zusammen getestet. Mit drei Zählern müsste man nachschlagen, was zusammenpasst. Preis: Die Nummern je Teil haben Lücken.
- **„Betrifft“ im CHANGELOG und als Liste im Code** (`lib/versionen.ts`), ein Test vergleicht beide und die laufende Version. Verworfen: das CHANGELOG zur Laufzeit lesen (gehört nicht ins Server-Image) oder die Teile aus geänderten Dateien ableiten (Versionsnummern und Tests ändern sich immer mit).
- **Der Server kennt nur Versionen bis zu seiner eigenen.** Ob es einen neueren Server gibt, zeigt er nicht; dafür müsste er nach außen fragen.
- **Baudatum nicht signiert:** Player lesen den signierten Inhalt strikt und würden ein neues Feld ablehnen. Es dient nur der Anzeige. Images vor 0.139.0 haben keines. Es gilt für das hochgeladene Paket; ein Stick derselben Version kann an einem anderen Tag gebaut sein, deshalb steht es nicht am Bildschirm.
- **Monatliches Image nur als Empfehlung:** Debian-Pakete kommen nachts auf die Player, Kernel und Bootloader nicht. Nur dafür altert ein Image. Grenze: Der Bau nimmt die Nummer des Servers, dieselbe Version lässt sich nicht zweimal hochladen.

## 0.140.0 – „Wird geprüft“ und nur Versionen aus drei Zahlen

- **Anlass:** Im Test mit absichtlich kaputten Agent-Paketen stand während der Prüfzeit schon „Aktuell“ da. Man hätte den nächsten Ring zu früh freigeben können.
- **Kein neuer Zustand im Protokoll:** Bis zur Gesundmeldung meldet der Agent weiter `einspielen`. Läuft auf dem Gerät schon genau diese Version, zeigt der Server „Wird geprüft“. So brauchen Datenbank und ältere Server keine Änderung; ein älterer Server zeigt „Spielt ein“.
- **Image und Agent getrennt:** Grundlage ist der Vermerk über den letzten gesunden Start (0.138.0). Nach einem Agent-Paket wird nur der Agent geprüft, das Image bleibt „Aktuell“. Gewöhnliche Neustarts zeigen nichts an.
- **Zurückgezogen während der Prüfung:** Der Agent meldet das Ende trotzdem, sonst bliebe „Wird geprüft“ stehen.
- **Warnt, sperrt nicht:** wie die übrigen Warnungen vor dem nächsten Ring.
- **Nur drei Zahlen beim Hochladen:** Versionen mit Zusatz ließen sich nicht sicher vergleichen und bekamen kein „Jetzt einspielen“. Verworfen: Zusätze überall richtig vergleichen; dafür gibt es keinen Bedarf. Der Player nimmt sie weiter an, und schon hochgeladene lassen sich zurückziehen und löschen.

## Touch-Terminals, Teil Verwaltung (12/2026)

- **Anlass:** Terminals mit Touch-Display sollen das Intranet zeigen, später auch zum Surfen mit Lesezeichen dienen. Bisher schloss die Spec Touch aus (Entscheidung der Person).
- **Geräteart am Bildschirm statt eigener Geräte:** Koppeln, Gruppe, Updates und Diagnose bleiben gleich.
- **Verwaltung zuerst:** Sie hängt nicht vom Test am Touch-Gerät ab. Bis der Player es kann, sagt die Seite, dass die Einstellung am Gerät noch nicht wirkt.
- **Nicht im Manifest:** Ältere Player prüfen es strikt und würden ein neues Feld ablehnen, also gar keine neuen Inhalte mehr übernehmen. Das Feld kommt mit dem Player-Teil.
- **Profil nur „Intranet“:** In der Datenbank angelegt, in der Oberfläche ohne Auswahl, solange es nur eines gibt.
- **Adresse ohne Teil ab „?“ oder „#“:** Dort könnten Zugangsschlüssel stehen, und die Adresse erscheint in Verwaltung und Protokoll.
