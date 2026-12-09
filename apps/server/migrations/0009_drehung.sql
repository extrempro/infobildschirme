-- Up Migration

-- Drehung der Anzeige (Montage des Displays): Der Player dreht das Bild im Kiosk. Hochformat
-- heißt 90° oder 270° – je nachdem, wie das Display aufgehängt ist –, Querformat 0° oder 180°.
ALTER TABLE bildschirme
  ADD COLUMN drehung smallint NOT NULL DEFAULT 0 CHECK (drehung IN (0, 90, 180, 270));
UPDATE bildschirme SET drehung = 90 WHERE ausrichtung = 'hoch';
ALTER TABLE bildschirme ADD CONSTRAINT bildschirme_montage_check
  CHECK ((ausrichtung = 'hoch') = (drehung IN (90, 270)));

-- Eine geänderte Drehung betrifft das Manifest.
DROP TRIGGER bildschirme_geaendert ON bildschirme;
CREATE TRIGGER bildschirme_geaendert AFTER INSERT OR UPDATE OF gruppe_id, name, ausrichtung, drehung, aufloesung, ausgemustert_am
  ON bildschirme FOR EACH STATEMENT EXECUTE FUNCTION inhalte_melden();

-- Down Migration

DROP TRIGGER bildschirme_geaendert ON bildschirme;
CREATE TRIGGER bildschirme_geaendert AFTER INSERT OR UPDATE OF gruppe_id, name, ausrichtung, aufloesung, ausgemustert_am
  ON bildschirme FOR EACH STATEMENT EXECUTE FUNCTION inhalte_melden();
ALTER TABLE bildschirme DROP CONSTRAINT IF EXISTS bildschirme_montage_check;
ALTER TABLE bildschirme DROP COLUMN IF EXISTS drehung;
