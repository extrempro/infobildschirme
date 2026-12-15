-- Up Migration

-- Notfall je Bereich ein- und ausschaltbar (ab 0.111.0): neue Funktion „notfall“. Bestehende
-- Bereiche behalten den Notfall; neue Bereiche wählen ihn wie jede Funktion.
ALTER TABLE bereiche DROP CONSTRAINT bereiche_funktionen_check;
ALTER TABLE bereiche ADD CONSTRAINT bereiche_funktionen_check
  CHECK (funktionen <@ ARRAY['seiten', 'wegweiser', 'kampagnen', 'fokus', 'auswahl', 'monat', 'hinweise', 'notfall']);
UPDATE bereiche SET funktionen = array_append(funktionen, 'notfall')
 WHERE NOT 'notfall' = ANY (funktionen);

-- Auslösen nur in Bereichen mit der Funktion (auch für direkte SQL-Versuche).
CREATE FUNCTION notfall_funktion_pruefen() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM bereiche WHERE id = NEW.bereich_id AND 'notfall' = ANY (funktionen)) THEN
    RAISE EXCEPTION 'Notfall ist in diesem Bereich ausgeschaltet' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER notfaelle_funktion BEFORE INSERT ON notfaelle
  FOR EACH ROW EXECUTE FUNCTION notfall_funktion_pruefen();

-- Down Migration

DROP TRIGGER IF EXISTS notfaelle_funktion ON notfaelle;
DROP FUNCTION IF EXISTS notfall_funktion_pruefen();
UPDATE bereiche SET funktionen = array_remove(funktionen, 'notfall');
ALTER TABLE bereiche DROP CONSTRAINT bereiche_funktionen_check;
ALTER TABLE bereiche ADD CONSTRAINT bereiche_funktionen_check
  CHECK (funktionen <@ ARRAY['seiten', 'wegweiser', 'kampagnen', 'fokus', 'auswahl', 'monat', 'hinweise']);
