-- Up Migration

-- Einzelne Fokus-Folien ohne Termine (0.56.0): Der Auftrag merkt sich, seit wann die
-- Produktion keine kommenden Vorstellungen mehr hat (oder nicht mehr in der API steht), und
-- entfernt die Folie nach der Frist. Kommen wieder Termine, wird die Markierung gelöscht.
ALTER TABLE folien ADD COLUMN ohne_termine_seit timestamptz;

-- Ohne Termine heißt: die Produktion ist nicht mehr in der API, oder sie hat keine kommenden
-- Vorstellungen und die Folie soll dann nicht trotzdem erscheinen („ohne Termine zeigen“
-- bleibt, z. B. für eine Ankündigung, bevor Termine feststehen).
CREATE FUNCTION fokus_ohne_termine(p_einstellungen jsonb) RETURNS boolean
  LANGUAGE sql STABLE
  SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN NOT EXISTS (SELECT 1 FROM spielplan_produktionen p
                      WHERE p.id::text = p_einstellungen ->> 'produktion' AND p.aktiv) THEN true
    WHEN coalesce(p_einstellungen ->> 'leer', '') = 'zeigen' THEN false
    ELSE NOT EXISTS (SELECT 1 FROM spielplan_termine t
                      WHERE t.produktion_id::text = p_einstellungen ->> 'produktion'
                        AND t.beginn >= now())
  END
$$;

CREATE FUNCTION fokus_aufraeumen(p_tage integer) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, pg_temp
AS $$
DECLARE
  r record;
  n integer := 0;
BEGIN
  -- Fokus-Folien mit kommenden Terminen: Markierung zurücknehmen
  UPDATE folien f SET ohne_termine_seit = NULL
   WHERE f.vorlage = 'fokus' AND f.ohne_termine_seit IS NOT NULL
     AND NOT fokus_ohne_termine(f.einstellungen);
  -- ohne kommende Termine: ab jetzt markieren
  UPDATE folien f SET ohne_termine_seit = now()
   WHERE f.vorlage = 'fokus' AND f.ohne_termine_seit IS NULL
     AND fokus_ohne_termine(f.einstellungen);
  -- nach der Frist entfernen, Lücken in der Playlist schließen, ins Protokoll schreiben
  SET CONSTRAINTS playlist_folien_position_key DEFERRED;
  FOR r IN
    SELECT f.id, f.bereich_id, pf.playlist_id, pl.nummer,
           (SELECT p.titel FROM spielplan_produktionen p
             WHERE p.id::text = f.einstellungen ->> 'produktion') AS titel
      FROM folien f
      JOIN playlist_folien pf ON pf.folie_id = f.id
      JOIN playlists pl ON pl.id = pf.playlist_id
     WHERE f.vorlage = 'fokus'
       AND f.ohne_termine_seit < now() - make_interval(days => p_tage)
  LOOP
    DELETE FROM folien WHERE id = r.id;
    UPDATE playlist_folien pf SET position = x.neu
      FROM (SELECT folie_id, row_number() OVER (ORDER BY position) - 1 AS neu
              FROM playlist_folien WHERE playlist_id = r.playlist_id) x
     WHERE pf.playlist_id = r.playlist_id AND pf.folie_id = x.folie_id AND pf.position <> x.neu;
    UPDATE playlists SET geaendert_am = now() WHERE id = r.playlist_id;
    INSERT INTO audit_log (bereich_id, modul, aktion, objekt, ergebnis, details)
    VALUES (r.bereich_id, 'inhalte', 'fokus_folie_aufgeraeumt',
            'P-' || lpad(r.nummer::text, 2, '0'), 'ok',
            jsonb_build_object('produktion', r.titel, 'tage', p_tage));
    n := n + 1;
  END LOOP;
  RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION fokus_aufraeumen(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fokus_aufraeumen(integer) TO signage_jobs;

-- Down Migration

DROP FUNCTION IF EXISTS fokus_aufraeumen(integer);
DROP FUNCTION IF EXISTS fokus_ohne_termine(jsonb);
ALTER TABLE folien DROP COLUMN IF EXISTS ohne_termine_seit;
