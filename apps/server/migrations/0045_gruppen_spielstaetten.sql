-- Up Migration

-- Gruppen ohne Anzeigegruppen (ab 0.73.0, Entscheidung 12/2026): Die Anzeigegruppen der API
-- stammen aus einem Altsystem und steuern nichts mehr. Welche Termine eine Folie zeigt, steht
-- an der Folie (Spielstätten, Sparten; leer = alle); welche Vorstellungen einen Eintrag „Bei
-- Vorstellung“ oder die verlängerte Abschaltzeit auslösen, steht am Eintrag bzw. an der Gruppe
-- (Spielstätten; leer = keine). Terminarten lassen sich ganz ausblenden.

ALTER TABLE gruppen
  ADD COLUMN beschreibung text CHECK (length(beschreibung) <= 200),
  ADD COLUMN abschalt_spielstaetten text[] NOT NULL DEFAULT '{}'
    CHECK (cardinality(abschalt_spielstaetten) <= 50);
ALTER TABLE zeitplan_eintraege
  ADD COLUMN spielstaetten text[] NOT NULL DEFAULT '{}' CHECK (cardinality(spielstaetten) <= 50);
-- Eigene Abschaltzeit eines Wegweisers: „Bei Vorstellungen an“ nennt ebenfalls Spielstätten.
ALTER TABLE wegweiser
  ADD COLUMN abschalt_spielstaetten text[] NOT NULL DEFAULT '{}'
    CHECK (cardinality(abschalt_spielstaetten) <= 50);

-- Terminarten aus dem letzten Abruf; ausgeblendete übernimmt der Abruf nicht mehr.
CREATE TABLE terminarten (
  terminart   text PRIMARY KEY CHECK (length(terminart) BETWEEN 1 AND 120),
  ausblenden  boolean NOT NULL DEFAULT false,
  termine     integer NOT NULL DEFAULT 0 CHECK (termine >= 0),
  gesehen_am  timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON terminarten TO signage_rw;
GRANT UPDATE (ausblenden) ON terminarten TO signage_rw;
GRANT SELECT, INSERT, UPDATE ON terminarten TO signage_jobs;
ALTER TABLE terminarten ENABLE ROW LEVEL SECURITY;
CREATE POLICY terminarten_sicht ON terminarten FOR SELECT TO signage_rw USING (true);
CREATE POLICY terminarten_it ON terminarten FOR UPDATE TO signage_rw
  USING (app_voll()) WITH CHECK (app_voll());
CREATE POLICY terminarten_worker ON terminarten FOR ALL TO signage_jobs USING (true) WITH CHECK (true);
INSERT INTO terminarten (terminart, termine)
  SELECT terminart, count(*) FROM spielplan_termine
   WHERE terminart IS NOT NULL AND length(terminart) BETWEEN 1 AND 120 GROUP BY terminart;

-- Übernahme: Spielstätten, die eine Gruppe bisher über ihre Anzeigegruppen gezeigt hat.
CREATE TEMP TABLE gruppen_orte ON COMMIT DROP AS
  SELECT g.id,
         coalesce(array_agg(DISTINCT t.spielstaette ORDER BY t.spielstaette)
                    FILTER (WHERE t.spielstaette IS NOT NULL), '{}') AS orte
    FROM gruppen g
    LEFT JOIN spielplan_termine t ON t.anzeigegruppen && g.anzeigegruppen
   GROUP BY g.id;

UPDATE gruppen g SET abschalt_spielstaetten = o.orte
  FROM gruppen_orte o WHERE o.id = g.id AND g.abschalt_verlaengern;
UPDATE zeitplan_eintraege e SET spielstaetten = o.orte
  FROM gruppen_orte o WHERE o.id = e.gruppe_id AND e.modus = 'spielplan';
-- Wegweiser mit eigener Zeit: die Spielstätten der Gruppen seiner Bildschirme.
UPDATE wegweiser w
   SET abschalt_spielstaetten = coalesce(
         (SELECT array_agg(DISTINCT o ORDER BY o)
            FROM bildschirme b JOIN gruppen_orte go ON go.id = b.gruppe_id, unnest(go.orte) AS o
           WHERE b.wegweiser_id = w.id AND b.ausgemustert_am IS NULL), '{}')
 WHERE w.abschalt_modus = 'eigen' AND w.abschalt_verlaengern;

-- Spielplan-Folien ohne eigene Auswahl: Spielstätten aller Gruppen, in denen ihre Playlist
-- im Zeitplan steht; „pruefen“ zeigt „Bitte prüfen“, bis jemand die Folie speichert.
UPDATE folien f
   SET einstellungen = f.einstellungen
         || jsonb_build_object('spielstaetten', to_jsonb(x.orte), 'pruefen', true)
  FROM (SELECT f2.id,
               coalesce((SELECT array_agg(DISTINCT o ORDER BY o)
                           FROM playlist_folien pf
                           JOIN zeitplan_eintraege e ON e.playlist_id = pf.playlist_id
                           JOIN gruppen_orte go ON go.id = e.gruppe_id, unnest(go.orte) AS o
                          WHERE pf.folie_id = f2.id), '{}') AS orte
          FROM folien f2
         WHERE f2.art = 'vorlage' AND f2.vorlage IN ('fokus', 'auswahl', 'monat')) x
 WHERE x.id = f.id
   AND coalesce(jsonb_array_length(f.einstellungen->'spielstaetten'), 0) = 0;

-- Down Migration

UPDATE folien SET einstellungen = einstellungen - 'pruefen'
 WHERE art = 'vorlage' AND einstellungen ? 'pruefen';
DROP TABLE terminarten;
ALTER TABLE wegweiser DROP COLUMN abschalt_spielstaetten;
ALTER TABLE zeitplan_eintraege DROP COLUMN spielstaetten;
ALTER TABLE gruppen DROP COLUMN abschalt_spielstaetten, DROP COLUMN beschreibung;
