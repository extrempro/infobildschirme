-- Up Migration

-- Vorlagen „Produktion im Fokus“ und „Heute im Spielplan“ (Spec 7.4, Etappe 2b).
-- Eine Vorlagen-Folie hat kein Medium, sondern eine Vorlage und ihre Einstellungen; Daten
-- und Bild kommen aus dem Spielplan und gehen als Schnappschuss ins Manifest.

ALTER TABLE folien DROP CONSTRAINT folien_art_check;
ALTER TABLE folien ADD CONSTRAINT folien_art_check CHECK (art IN ('bild', 'video', 'vorlage'));
ALTER TABLE folien ALTER COLUMN medium_id DROP NOT NULL;
ALTER TABLE folien
  ADD COLUMN vorlage text CHECK (vorlage IN ('fokus', 'heute')),
  -- Einstellungen der Vorlage; geprüft im Programm (Schema je Vorlage)
  ADD COLUMN einstellungen jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(einstellungen) = 'object'),
  ADD CONSTRAINT folien_vorlage_medium_check CHECK (
    (art = 'vorlage' AND vorlage IS NOT NULL AND medium_id IS NULL)
    OR (art <> 'vorlage' AND vorlage IS NULL AND medium_id IS NOT NULL)
  );

-- Produktionsbilder aus der API (Spec 8.1): einmal geladen, in die Ausschnitte der Vorlage
-- „Fokus“ umgerechnet. Schreiben darf nur der Worker.
CREATE TABLE spielplan_bilder (
  produktion_id  uuid PRIMARY KEY REFERENCES spielplan_produktionen (id) ON DELETE CASCADE,
  -- Adresse, von der das Bild geladen wurde; ändert sie sich in der API, wird neu geladen
  url            text NOT NULL CHECK (length(url) <= 1000),
  status         text NOT NULL CHECK (status IN ('ok', 'fehler')),
  -- Ausschnitt quer (Bildspalte links) und hoch (Bildzeile oben)
  quer           text REFERENCES dateien (sha256),
  hoch           text REFERENCES dateien (sha256),
  breite         integer CHECK (breite > 0),
  hoehe          integer CHECK (hoehe > 0),
  -- Meldung für die Oberfläche (kein Rohtext von Ausnahmen)
  fehler         text CHECK (length(fehler) <= 300),
  geholt_am      timestamptz NOT NULL DEFAULT now(),
  CHECK (status = 'fehler' OR (quer IS NOT NULL AND hoch IS NOT NULL))
);
CREATE INDEX spielplan_bilder_quer_idx ON spielplan_bilder (quer);
CREATE INDEX spielplan_bilder_hoch_idx ON spielplan_bilder (hoch);

-- Neue oder geänderte Bilder betreffen Manifeste.
CREATE TRIGGER spielplan_bilder_geaendert AFTER INSERT OR UPDATE OR DELETE ON spielplan_bilder
  FOR EACH STATEMENT EXECUTE FUNCTION inhalte_melden();
-- Vorlagen-Folien werden mit dem Hinzufügen zur Playlist gemeldet (playlist_folien); das
-- Ändern ihrer Einstellungen meldet folien_geaendert (UPDATE).

GRANT SELECT ON spielplan_bilder TO signage_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON spielplan_bilder TO signage_jobs;

-- Down Migration

DROP TABLE IF EXISTS spielplan_bilder;
DELETE FROM folien WHERE art = 'vorlage';
ALTER TABLE folien DROP CONSTRAINT IF EXISTS folien_vorlage_medium_check;
ALTER TABLE folien DROP COLUMN IF EXISTS einstellungen, DROP COLUMN IF EXISTS vorlage;
ALTER TABLE folien ALTER COLUMN medium_id SET NOT NULL;
ALTER TABLE folien DROP CONSTRAINT folien_art_check;
ALTER TABLE folien ADD CONSTRAINT folien_art_check CHECK (art IN ('bild', 'video'));
