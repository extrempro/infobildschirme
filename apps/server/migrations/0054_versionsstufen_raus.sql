-- Up Migration

-- Alle Player laufen auf dem aktuellen Stand (0.92.0): Das Manifest wird nicht mehr je
-- Player-Version gekürzt. Damit entfallen der Hinweis „Ältere Player“ (Spalte
-- version_hinweis) und das Neubauen der Manifeste, wenn ein Player eine neue Version meldet.
DROP TRIGGER IF EXISTS player_version_geaendert ON player;
ALTER TABLE manifeste DROP COLUMN IF EXISTS version_hinweis;

-- Down Migration

ALTER TABLE manifeste ADD COLUMN IF NOT EXISTS version_hinweis jsonb
  CHECK (version_hinweis IS NULL OR jsonb_typeof(version_hinweis) = 'object');
CREATE TRIGGER player_version_geaendert AFTER UPDATE OF version ON player
  FOR EACH ROW WHEN (OLD.version IS DISTINCT FROM NEW.version)
  EXECUTE FUNCTION inhalte_melden();
