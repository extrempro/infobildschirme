-- Up Migration

-- Reihe und Störer der Fokus-Vorlage (Spec 7.4): je Termin aus der API.
-- reihe: erster Eintrag der Reihen des Termins; werbezeile: Werbezeile des Termins (Störer).
ALTER TABLE spielplan_termine
  ADD COLUMN reihe text CHECK (length(reihe) <= 200),
  ADD COLUMN werbezeile text CHECK (length(werbezeile) <= 300);

-- Down Migration

ALTER TABLE spielplan_termine DROP COLUMN IF EXISTS werbezeile, DROP COLUMN IF EXISTS reihe;
