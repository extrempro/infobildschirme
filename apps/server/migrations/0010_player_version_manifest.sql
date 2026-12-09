-- Up Migration

-- Manifest je Player-Version (Spec 6.6): Der Server lässt Felder und Folienarten weg, die
-- die gemeldete Version des Players nicht kennt. Meldet ein Player eine neue Version (nach
-- einem Update), werden die Manifeste neu gebaut.
CREATE TRIGGER player_version_geaendert AFTER UPDATE OF version ON player
  FOR EACH ROW WHEN (OLD.version IS DISTINCT FROM NEW.version)
  EXECUTE FUNCTION inhalte_melden();

-- Down Migration

DROP TRIGGER IF EXISTS player_version_geaendert ON player;
