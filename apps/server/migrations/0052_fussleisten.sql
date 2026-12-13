-- Up Migration

-- Fußleisten als eigene Inhalte (ab 0.88.0, Entscheidung 12/2026, Variante B): eine Sammlung
-- je Bereich; eine Playlist wählt eine Fußleiste, die unter allen ihren Folien steht. Seiten
-- haben keine eigene Fußleiste mehr. Plätze: drei Inhalte von links nach rechts, je einer von
-- logo, uhr, vorstellung, adresse, leer (geprüft im Programm).
CREATE TABLE fussleisten (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nummer        integer GENERATED ALWAYS AS IDENTITY UNIQUE,
  bereich_id    uuid NOT NULL REFERENCES bereiche (id),
  name          text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  plaetze       jsonb NOT NULL CHECK (jsonb_typeof(plaetze) = 'array' AND jsonb_array_length(plaetze) = 3),
  erstellt_von  uuid,
  erstellt_am   timestamptz NOT NULL DEFAULT now(),
  geaendert_am  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (bereich_id, name),
  UNIQUE (id, bereich_id)
);

ALTER TABLE fussleisten ENABLE ROW LEVEL SECURITY;
CREATE POLICY fussleisten_bereich ON fussleisten FOR ALL TO signage_rw
  USING (bereich_id = ANY (app_bereiche()))
  WITH CHECK (bereich_id = ANY (app_bereiche()));
CREATE POLICY fussleisten_worker ON fussleisten FOR SELECT TO signage_jobs USING (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON fussleisten TO signage_rw;
GRANT SELECT ON fussleisten TO signage_jobs;

-- Eine geänderte Fußleiste betrifft die Manifeste aller Playlists, die sie nutzen.
CREATE TRIGGER fussleisten_geaendert AFTER UPDATE OR DELETE ON fussleisten
  FOR EACH STATEMENT EXECUTE FUNCTION inhalte_melden();

-- Playlist: höchstens eine Fußleiste desselben Bereichs; „pruefen“ markiert eine beim Update
-- übernommene Wahl, die nicht eindeutig war.
ALTER TABLE playlists
  ADD COLUMN fussleiste_id uuid,
  ADD COLUMN fussleiste_pruefen boolean NOT NULL DEFAULT false;
ALTER TABLE playlists ADD CONSTRAINT playlists_fussleiste_fk
  FOREIGN KEY (fussleiste_id, bereich_id) REFERENCES fussleisten (id, bereich_id);
CREATE INDEX playlists_fussleiste_idx ON playlists (fussleiste_id);

-- Umstellung: Jede Fußleiste einer Seite wird eine benannte Fußleiste (gleiche je Bereich
-- zusammengelegt), die Seite verliert die Zone, Playlists ohne Fußleiste übernehmen sie.
CREATE TEMP TABLE fuss_alt (seite_id uuid, bereich_id uuid, plaetze jsonb, fussleiste_id uuid) ON COMMIT DROP;
DO $$
DECLARE s record;
DECLARE z jsonb;
DECLARE teile text[];
DECLARE p jsonb;
BEGIN
  FOR s IN SELECT id, bereich_id, raster, zonen FROM seiten WHERE raster IN ('fuss', 'seite_fuss') LOOP
    z := s.zonen -> (CASE WHEN s.raster = 'fuss' THEN 1 ELSE 2 END);
    teile := ARRAY[]::text[];
    IF coalesce((z ->> 'logo')::boolean, false) THEN teile := array_append(teile, 'logo'::text); END IF;
    IF coalesce((z ->> 'uhr')::boolean, false) THEN teile := array_append(teile, 'uhr'::text); END IF;
    IF coalesce((z ->> 'vorstellung')::boolean, false) THEN teile := array_append(teile, 'vorstellung'::text); END IF;
    IF coalesce((z ->> 'adresse')::boolean, false) THEN teile := array_append(teile, 'adresse'::text); END IF;
    p := CASE cardinality(teile)
      WHEN 0 THEN '["leer", "uhr", "leer"]'::jsonb
      WHEN 1 THEN jsonb_build_array('leer', teile[1], 'leer')
      WHEN 2 THEN jsonb_build_array(teile[1], 'leer', teile[2])
      ELSE jsonb_build_array(teile[1], teile[2], teile[3])
    END;
    INSERT INTO fuss_alt VALUES (s.id, s.bereich_id, p, NULL);
    UPDATE seiten
       SET raster = CASE WHEN s.raster = 'fuss' THEN 'vollbild' ELSE 'seite' END,
           zonen = CASE WHEN s.raster = 'fuss' THEN jsonb_build_array(s.zonen -> 0)
                        ELSE jsonb_build_array(s.zonen -> 0, s.zonen -> 1) END
     WHERE id = s.id;
  END LOOP;
END
$$;
DO $$
DECLARE g record;
DECLARE n integer := 0;
DECLARE neu uuid;
DECLARE titel text;
BEGIN
  FOR g IN
    SELECT f.bereich_id, f.plaetze, min(s.name) AS erste
      FROM fuss_alt f JOIN seiten s ON s.id = f.seite_id
     GROUP BY f.bereich_id, f.plaetze
  LOOP
    n := n + 1;
    titel := left('Fußleiste von ' || g.erste, 70);
    IF EXISTS (SELECT 1 FROM fussleisten f WHERE f.bereich_id = g.bereich_id AND f.name = titel) THEN
      titel := left(titel, 66) || ' (' || n || ')';
    END IF;
    INSERT INTO fussleisten (bereich_id, name, plaetze) VALUES (g.bereich_id, titel, g.plaetze)
      RETURNING id INTO neu;
    UPDATE fuss_alt SET fussleiste_id = neu WHERE bereich_id = g.bereich_id AND plaetze = g.plaetze;
  END LOOP;
END
$$;
WITH je AS (
  SELECT pf.playlist_id, fa.fussleiste_id, count(*) AS n
    FROM playlist_folien pf
    JOIN folien f ON f.id = pf.folie_id
    JOIN fuss_alt fa ON fa.seite_id = f.seite_id
    JOIN playlists p ON p.id = pf.playlist_id AND p.bereich_id = fa.bereich_id
   GROUP BY pf.playlist_id, fa.fussleiste_id
), wahl AS (
  SELECT DISTINCT ON (playlist_id) playlist_id, fussleiste_id,
         count(*) OVER (PARTITION BY playlist_id) AS arten
    FROM je
   ORDER BY playlist_id, n DESC, fussleiste_id
)
UPDATE playlists p SET fussleiste_id = w.fussleiste_id, fussleiste_pruefen = w.arten > 1
  FROM wahl w WHERE p.id = w.playlist_id AND p.fussleiste_id IS NULL;

ALTER TABLE seiten DROP CONSTRAINT seiten_raster_check;
ALTER TABLE seiten ADD CONSTRAINT seiten_raster_check CHECK (raster IN ('vollbild', 'seite', 'halb'));

-- Down Migration

ALTER TABLE seiten DROP CONSTRAINT seiten_raster_check;
ALTER TABLE seiten ADD CONSTRAINT seiten_raster_check
  CHECK (raster IN ('vollbild', 'fuss', 'seite', 'halb', 'seite_fuss'));
DROP INDEX IF EXISTS playlists_fussleiste_idx;
ALTER TABLE playlists DROP CONSTRAINT IF EXISTS playlists_fussleiste_fk;
ALTER TABLE playlists DROP COLUMN IF EXISTS fussleiste_pruefen, DROP COLUMN IF EXISTS fussleiste_id;
DROP TABLE IF EXISTS fussleisten;
