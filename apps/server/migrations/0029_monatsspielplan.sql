-- Up Migration

-- Monatsspielplan (Spec 7.4): Preis und Einführung je Termin aus der Spielplan-API.
ALTER TABLE spielplan_termine
  ADD COLUMN preis_min numeric(8, 2) CHECK (preis_min > 0),
  ADD COLUMN preis_max numeric(8, 2) CHECK (preis_max > 0),
  ADD COLUMN einfuehrung timestamptz,
  ADD COLUMN einfuehrung_art text CHECK (einfuehrung_art IN ('Einführung', 'Familieneinführung')),
  ADD CONSTRAINT spielplan_termine_preis_check CHECK (preis_max IS NULL OR preis_min IS NULL OR preis_max >= preis_min);

-- Neue Vorlage „Monatsspielplan“
ALTER TABLE folien DROP CONSTRAINT IF EXISTS folien_vorlage_check;
ALTER TABLE folien ADD CONSTRAINT folien_vorlage_check
  CHECK (vorlage IN ('fokus', 'heute', 'auswahl', 'monat'));

-- Down Migration

DELETE FROM folien WHERE vorlage = 'monat';
ALTER TABLE folien DROP CONSTRAINT IF EXISTS folien_vorlage_check;
ALTER TABLE folien ADD CONSTRAINT folien_vorlage_check CHECK (vorlage IN ('fokus', 'heute', 'auswahl'));
ALTER TABLE spielplan_termine DROP CONSTRAINT IF EXISTS spielplan_termine_preis_check,
  DROP COLUMN IF EXISTS einfuehrung_art, DROP COLUMN IF EXISTS einfuehrung,
  DROP COLUMN IF EXISTS preis_max, DROP COLUMN IF EXISTS preis_min;
