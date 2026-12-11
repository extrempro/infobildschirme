-- Up Migration

-- Logo aus der Verwaltung (Darstellung, ab 0.51.0): Die Verwaltung legt das hochgeladene
-- Original unter „darstellung.logo“ ab, der Worker rechnet es in ein WebP (verlustfrei) um. Der Worker darf
-- die Einstellungen sonst nicht ändern; diese Funktion setzt nur das Ergebnis am Logo – und
-- nur, solange noch dasselbe Original wartet (sonst wurde inzwischen ein neues hochgeladen).
CREATE FUNCTION darstellung_logo_fertig(p_original text, p_datei text, p_fehler text)
  RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, pg_temp
AS $$
DECLARE
  n integer;
BEGIN
  IF p_original !~ '^[0-9a-f]{64}$' OR (p_datei IS NOT NULL AND p_datei !~ '^[0-9a-f]{64}$')
     OR (p_datei IS NULL) = (p_fehler IS NULL) THEN
    RAISE EXCEPTION 'ungültiges Ergebnis';
  END IF;
  UPDATE einstellungen
     SET wert = jsonb_set(jsonb_set(wert, '{logo,datei}', COALESCE(to_jsonb(p_datei), 'null')),
                          '{logo,fehler}', COALESCE(to_jsonb(left(p_fehler, 300)), 'null')),
         geaendert_am = now()
   WHERE schluessel = 'darstellung'
     AND wert -> 'logo' ->> 'original' = p_original
     AND wert -> 'logo' ->> 'datei' IS NULL
     AND wert -> 'logo' ->> 'fehler' IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n > 0;
END;
$$;
REVOKE ALL ON FUNCTION darstellung_logo_fertig(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION darstellung_logo_fertig(text, text, text) TO signage_jobs;

-- Down Migration

DROP FUNCTION IF EXISTS darstellung_logo_fertig(text, text, text);
UPDATE einstellungen SET wert = wert - 'logo' WHERE schluessel = 'darstellung';
