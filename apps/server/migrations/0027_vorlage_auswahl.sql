-- Up Migration

-- Vorlage „Produktionen im Fokus (automatisch)“ (Spec 7.4): wählt beim Bau des Manifests je
-- Bildschirm die nächsten Produktionen nach Spielstätte, Sparte und Zeitraum.
ALTER TABLE folien DROP CONSTRAINT IF EXISTS folien_vorlage_check;
ALTER TABLE folien ADD CONSTRAINT folien_vorlage_check
  CHECK (vorlage IN ('fokus', 'heute', 'auswahl'));

-- Down Migration

DELETE FROM folien WHERE vorlage = 'auswahl';
ALTER TABLE folien DROP CONSTRAINT IF EXISTS folien_vorlage_check;
ALTER TABLE folien ADD CONSTRAINT folien_vorlage_check CHECK (vorlage IN ('fokus', 'heute'));
