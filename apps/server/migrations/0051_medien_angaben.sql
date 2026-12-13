-- Up Migration

-- Medien überarbeitet (ab 0.85.0): Bildnachweis und „Nutzbar bis“ je Medium (Spec 17). Nach
-- dem Tag lassen die Manifeste das Medium weg (Playlists, Seiten, Kampagnen); die Manifeste
-- entstehen jede Nacht neu und sofort, wenn sich das Datum ändert.
ALTER TABLE medien
  ADD COLUMN nachweis    text CHECK (length(nachweis) BETWEEN 1 AND 200),
  ADD COLUMN nutzbar_bis date;

CREATE TRIGGER medien_nutzbar_geaendert AFTER UPDATE OF nutzbar_bis, original ON medien
  FOR EACH STATEMENT EXECUTE FUNCTION inhalte_melden();

-- Der Worker trägt beim Umrechnen Größe und Dauer des Originals nach (Angaben „Datei“ und
-- Hinweise auf der Detailseite); bisher standen sie nur bei den Fassungen.
GRANT UPDATE (breite, hoehe, dauer_ms) ON dateien TO signage_jobs;

-- Down Migration

REVOKE UPDATE (breite, hoehe, dauer_ms) ON dateien FROM signage_jobs;

DROP TRIGGER IF EXISTS medien_nutzbar_geaendert ON medien;
ALTER TABLE medien DROP COLUMN IF EXISTS nutzbar_bis, DROP COLUMN IF EXISTS nachweis;
