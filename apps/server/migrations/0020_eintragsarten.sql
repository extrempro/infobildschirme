-- Up Migration

-- Zeitpläne (Spec 9.1, Etappe 2 Paket 2): Standard „aus dem Spielplan“ (ab Einlass bis
-- Vorstellungsende), Sonder-Zeitplan an einem Datum (auch in der Abschaltzeit) und die
-- Verlängerung der Abschaltzeit bei Vorstellungen.
ALTER TABLE zeitplan_eintraege DROP CONSTRAINT zeitplan_eintraege_art_check;
ALTER TABLE zeitplan_eintraege DROP CONSTRAINT zeitplan_eintraege_modus_check;
ALTER TABLE zeitplan_eintraege
  ADD CONSTRAINT zeitplan_eintraege_art_check CHECK (art IN ('standard', 'sonder')),
  ADD CONSTRAINT zeitplan_eintraege_modus_check CHECK (modus IN ('fest', 'spielplan')),
  ADD COLUMN datum date,
  ALTER COLUMN tage DROP NOT NULL,
  ALTER COLUMN von DROP NOT NULL,
  ALTER COLUMN bis DROP NOT NULL,
  -- Welche Felder je Art gelten
  ADD CONSTRAINT zeitplan_eintraege_felder_check CHECK (
    (art = 'standard' AND modus = 'fest' AND tage IS NOT NULL AND von IS NOT NULL
       AND bis IS NOT NULL AND datum IS NULL)
    OR (art = 'standard' AND modus = 'spielplan' AND tage IS NOT NULL AND von IS NULL
       AND bis IS NULL AND datum IS NULL)
    OR (art = 'sonder' AND modus = 'fest' AND tage IS NULL AND von IS NOT NULL
       AND bis IS NOT NULL AND datum IS NOT NULL AND (bis > von OR bis = '24:00'))
  );

-- Einlass vor Vorstellungsbeginn je Bereich (die API liefert keinen; Vorgabe 60 Minuten).
ALTER TABLE bereiche ADD COLUMN einlass_minuten smallint NOT NULL DEFAULT 60
  CHECK (einlass_minuten BETWEEN 0 AND 240);
GRANT UPDATE (einlass_minuten) ON bereiche TO signage_rw;
CREATE POLICY bereiche_einlass ON bereiche FOR UPDATE
  USING (app_voll()) WITH CHECK (app_voll());

-- Änderungen am Einlass ändern die Manifeste.
CREATE TRIGGER bereiche_geaendert AFTER UPDATE OF einlass_minuten ON bereiche
  FOR EACH STATEMENT EXECUTE FUNCTION inhalte_melden();

-- Down Migration

DROP TRIGGER IF EXISTS bereiche_geaendert ON bereiche;
DROP POLICY IF EXISTS bereiche_einlass ON bereiche;
REVOKE UPDATE (einlass_minuten) ON bereiche FROM signage_rw;
ALTER TABLE bereiche DROP COLUMN IF EXISTS einlass_minuten;
DELETE FROM zeitplan_eintraege WHERE art = 'sonder' OR modus = 'spielplan';
ALTER TABLE zeitplan_eintraege DROP CONSTRAINT zeitplan_eintraege_felder_check,
  DROP COLUMN datum,
  ALTER COLUMN tage SET NOT NULL,
  ALTER COLUMN von SET NOT NULL,
  ALTER COLUMN bis SET NOT NULL,
  DROP CONSTRAINT zeitplan_eintraege_art_check,
  DROP CONSTRAINT zeitplan_eintraege_modus_check,
  ADD CONSTRAINT zeitplan_eintraege_art_check CHECK (art IN ('standard')),
  ADD CONSTRAINT zeitplan_eintraege_modus_check CHECK (modus IN ('fest'));
