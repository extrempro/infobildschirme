-- Up Migration

-- Nächtliches Aufräumen (Worker, Rolle signage_jobs): Firmenkonten ohne Rolle, die sich
-- seit der eingestellten Zahl von Tagen nicht angemeldet haben, werden gelöscht – nur wenn
-- unter Verwaltung › Benutzer eingeschaltet (Einstellung benutzer.aufraeumen). Lokale Konten
-- und Konten mit Rolle bleiben. Jeder gelöschte Eintrag steht im Protokoll.
CREATE FUNCTION benutzer_aufraeumen() RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
DECLARE
  w jsonb;
  t integer;
  r record;
  n integer := 0;
BEGIN
  SELECT wert INTO w FROM einstellungen WHERE schluessel = 'benutzer.aufraeumen';
  IF w IS NULL OR coalesce((w ->> 'an')::boolean, false) IS NOT TRUE THEN
    RETURN 0;
  END IF;
  t := (w ->> 'tage')::integer;
  IF t IS NULL OR t < 30 OR t > 730 THEN
    RETURN 0;
  END IF;
  FOR r IN
    DELETE FROM benutzer b
     WHERE b.art = 'sso'
       AND coalesce(b.letzte_anmeldung, b.erstellt_am) < now() - make_interval(days => t)
       AND NOT EXISTS (SELECT 1 FROM rollen_zuweisungen z WHERE z.benutzer_id = b.id)
    RETURNING b.id, b.anzeigename
  LOOP
    INSERT INTO audit_log (modul, aktion, objekt, ergebnis, details)
    VALUES ('benutzer', 'aufgeraeumt', r.id::text, 'ok',
            jsonb_build_object('name', r.anzeigename, 'tage', t));
    n := n + 1;
  END LOOP;
  RETURN n;
END
$$;

REVOKE ALL ON FUNCTION benutzer_aufraeumen() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION benutzer_aufraeumen() TO signage_jobs;

-- Down Migration

DROP FUNCTION IF EXISTS benutzer_aufraeumen();
