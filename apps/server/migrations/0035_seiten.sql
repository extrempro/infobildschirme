-- Up Migration

-- Seiten (Folienart mit Zonen, ab 0.54.0, Entscheidung 12/2026): eine eigene Sammlung je
-- Bereich, in Playlists wie ein Medium nutzbar. Raster und Zonen geprüft im Programm
-- (Schema), hier nur die Grundform. Medien in Zonen stehen als ID im JSON; das Löschen eines
-- Mediums prüft die Seiten im Programm.
CREATE TABLE seiten (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nummer        integer GENERATED ALWAYS AS IDENTITY UNIQUE,
  bereich_id    uuid NOT NULL REFERENCES bereiche (id),
  name          text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  raster        text NOT NULL CHECK (raster IN ('vollbild', 'fuss', 'seite', 'halb', 'seite_fuss')),
  zonen         jsonb NOT NULL CHECK (jsonb_typeof(zonen) = 'array' AND jsonb_array_length(zonen) BETWEEN 1 AND 3),
  dauer_ms      integer NOT NULL DEFAULT 12000 CHECK (dauer_ms BETWEEN 1000 AND 3600000),
  erstellt_von  uuid,
  erstellt_am   timestamptz NOT NULL DEFAULT now(),
  geaendert_am  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, bereich_id)
);
CREATE INDEX seiten_bereich_idx ON seiten (bereich_id, name);

ALTER TABLE seiten ENABLE ROW LEVEL SECURITY;
CREATE POLICY seiten_bereich ON seiten FOR ALL TO signage_rw
  USING (bereich_id = ANY (app_bereiche()))
  WITH CHECK (bereich_id = ANY (app_bereiche()));
CREATE POLICY seiten_worker ON seiten FOR SELECT TO signage_jobs USING (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON seiten TO signage_rw;
GRANT SELECT ON seiten TO signage_jobs;

-- Geänderte Seiten betreffen die Manifeste aller Playlists, in denen sie stehen.
CREATE TRIGGER seiten_geaendert AFTER UPDATE OR DELETE ON seiten
  FOR EACH STATEMENT EXECUTE FUNCTION inhalte_melden();

-- Folie „Seite“: verweist auf eine Seite desselben Bereichs; die Dauer steht an der Seite.
ALTER TABLE folien ADD COLUMN seite_id uuid;
ALTER TABLE folien ADD CONSTRAINT folien_seite_fk
  FOREIGN KEY (seite_id, bereich_id) REFERENCES seiten (id, bereich_id);
CREATE INDEX folien_seite_idx ON folien (seite_id);
ALTER TABLE folien DROP CONSTRAINT folien_art_check;
ALTER TABLE folien ADD CONSTRAINT folien_art_check
  CHECK (art IN ('bild', 'video', 'vorlage', 'seite'));
ALTER TABLE folien DROP CONSTRAINT folien_vorlage_medium_check;
ALTER TABLE folien ADD CONSTRAINT folien_vorlage_medium_check CHECK (
  (art = 'vorlage' AND vorlage IS NOT NULL AND medium_id IS NULL AND seite_id IS NULL)
  OR (art = 'seite' AND seite_id IS NOT NULL AND vorlage IS NULL AND medium_id IS NULL)
  OR (art IN ('bild', 'video') AND medium_id IS NOT NULL AND vorlage IS NULL AND seite_id IS NULL)
);
DO $$
DECLARE c text;
BEGIN
  SELECT conname INTO c FROM pg_constraint
   WHERE conrelid = 'folien'::regclass AND contype = 'c'
     AND pg_get_constraintdef(oid) LIKE '%dauer_ms IS NOT NULL%';
  IF c IS NOT NULL THEN
    EXECUTE format('ALTER TABLE folien DROP CONSTRAINT %I', c);
  END IF;
END
$$;
ALTER TABLE folien ADD CONSTRAINT folien_dauer_check
  CHECK (art IN ('video', 'seite') OR dauer_ms IS NOT NULL);

-- Vorlage „Heute“ entfällt: Jede Heute-Folie wird eine Seite (Vollbild, Baustein „Heute“)
-- an derselben Stelle der Playlist.
DO $$
DECLARE f record;
DECLARE s uuid;
BEGIN
  FOR f IN SELECT id, bereich_id, dauer_ms, einstellungen FROM folien WHERE vorlage = 'heute' LOOP
    INSERT INTO seiten (bereich_id, name, raster, zonen, dauer_ms)
    VALUES (
      f.bereich_id,
      left('Heute im Spielplan' || coalesce(' – ' || nullif(f.einstellungen ->> 'spielstaette', ''), ''), 80),
      'vollbild',
      jsonb_build_array(jsonb_build_object(
        'art', 'baustein', 'baustein', 'heute',
        'spielstaette', nullif(f.einstellungen ->> 'spielstaette', ''),
        'leer', CASE WHEN f.einstellungen ->> 'leer' = 'ueberspringen' THEN 'ueberspringen' ELSE 'hinweis' END)),
      coalesce(f.dauer_ms, 12000))
    RETURNING id INTO s;
    UPDATE folien SET art = 'seite', seite_id = s, vorlage = NULL, einstellungen = '{}', dauer_ms = NULL
     WHERE id = f.id;
  END LOOP;
END
$$;
ALTER TABLE folien DROP CONSTRAINT IF EXISTS folien_vorlage_check;
ALTER TABLE folien ADD CONSTRAINT folien_vorlage_check CHECK (vorlage IN ('fokus', 'auswahl', 'monat'));

-- Down Migration

ALTER TABLE folien DROP CONSTRAINT IF EXISTS folien_vorlage_check;
ALTER TABLE folien ADD CONSTRAINT folien_vorlage_check
  CHECK (vorlage IN ('fokus', 'heute', 'auswahl', 'monat'));
DELETE FROM playlist_folien WHERE folie_id IN (SELECT id FROM folien WHERE art = 'seite');
DELETE FROM folien WHERE art = 'seite';
ALTER TABLE folien DROP CONSTRAINT IF EXISTS folien_dauer_check;
ALTER TABLE folien ADD CONSTRAINT folien_check CHECK (art = 'video' OR dauer_ms IS NOT NULL);
ALTER TABLE folien DROP CONSTRAINT folien_vorlage_medium_check;
ALTER TABLE folien ADD CONSTRAINT folien_vorlage_medium_check CHECK (
  (art = 'vorlage' AND vorlage IS NOT NULL AND medium_id IS NULL)
  OR (art <> 'vorlage' AND vorlage IS NULL AND medium_id IS NOT NULL)
);
ALTER TABLE folien DROP CONSTRAINT folien_art_check;
ALTER TABLE folien ADD CONSTRAINT folien_art_check CHECK (art IN ('bild', 'video', 'vorlage'));
DROP INDEX IF EXISTS folien_seite_idx;
ALTER TABLE folien DROP CONSTRAINT IF EXISTS folien_seite_fk;
ALTER TABLE folien DROP COLUMN IF EXISTS seite_id;
DROP TABLE IF EXISTS seiten;
