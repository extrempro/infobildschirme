-- Up Migration

-- Flotte & Diagnose (Spec 6.4): Verlauf der Messwerte je Bildschirm für die Diagramme der
-- Diagnose. Der Heartbeat kommt alle 30 s; gespeichert wird höchstens eine Stichprobe alle
-- 5 Minuten. Technische Daten ohne Personenbezug, Löschung nach 14 Tagen (Aufräumauftrag).
CREATE TABLE player_messwerte (
  id                       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  bildschirm_id            uuid NOT NULL REFERENCES bildschirme (id) ON DELETE CASCADE,
  zeit                     timestamptz NOT NULL DEFAULT now(),
  temperatur_c             real,
  speicher_belegt_prozent  real,
  signal_dbm               real,
  laufzeit_s               bigint
);
CREATE INDEX player_messwerte_bildschirm_zeit_idx ON player_messwerte (bildschirm_id, zeit DESC);
CREATE INDEX player_messwerte_zeit_idx ON player_messwerte (zeit);

ALTER TABLE player_messwerte ENABLE ROW LEVEL SECURITY;
-- Sichtbar wie der Bildschirm (Bereich oder Standort).
CREATE POLICY messwerte_sicht ON player_messwerte FOR SELECT
  USING (EXISTS (SELECT 1 FROM bildschirme b WHERE b.id = player_messwerte.bildschirm_id));
CREATE POLICY messwerte_worker ON player_messwerte FOR ALL TO signage_jobs USING (true) WITH CHECK (true);

GRANT SELECT ON player_messwerte TO signage_rw;
GRANT SELECT, DELETE ON player_messwerte TO signage_jobs;

-- Ereignisse je Bildschirm in der Diagnose (Protokoll nach Objekt).
CREATE INDEX audit_log_objekt_zeit_idx ON audit_log (objekt, zeit) WHERE objekt IS NOT NULL;

-- Zahl aus dem Heartbeat oder NULL (der Agent lässt fehlende Werte weg).
CREATE FUNCTION messwert_zahl(p jsonb, p_schluessel text) RETURNS double precision
  LANGUAGE sql IMMUTABLE PARALLEL SAFE
  AS $$ SELECT CASE WHEN jsonb_typeof(p -> p_schluessel) = 'number'
                    THEN (p ->> p_schluessel)::double precision END $$;

CREATE OR REPLACE FUNCTION gateway_heartbeat(p_player uuid, p_messwerte jsonb) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
DECLARE
  b_id uuid;
  m jsonb := coalesce(p_messwerte, '{}');
BEGIN
  UPDATE bildschirme b SET letzter_heartbeat = now(), messwerte = m
    FROM player p
   WHERE p.id = p_player AND b.id = p.bildschirm_id
     AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL
  RETURNING b.id INTO b_id;
  IF b_id IS NULL THEN
    RETURN NULL;
  END IF;
  -- Stichprobe für den Verlauf: höchstens eine alle 5 Minuten (mit etwas Spielraum, damit der
  -- 30-s-Takt nicht jede zweite Stichprobe verpasst).
  IF NOT EXISTS (SELECT 1 FROM player_messwerte
                  WHERE bildschirm_id = b_id AND zeit > now() - interval '290 seconds') THEN
    INSERT INTO player_messwerte (bildschirm_id, temperatur_c, speicher_belegt_prozent, signal_dbm, laufzeit_s)
    VALUES (b_id, messwert_zahl(m, 'temperatur_c'), messwert_zahl(m, 'speicher_belegt_prozent'),
            messwert_zahl(m, 'signal_dbm'), messwert_zahl(m, 'laufzeit_s')::bigint);
  END IF;
  RETURN true;
END
$$;

-- Aufräumauftrag (Spec 12.1: technische Daten 14 Tage).
CREATE FUNCTION messwerte_bereinigen(p_tage integer) RETURNS bigint
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
DECLARE
  n bigint;
BEGIN
  IF p_tage < 1 THEN
    RAISE EXCEPTION 'Ungültige Aufbewahrung' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  DELETE FROM player_messwerte WHERE zeit < now() - make_interval(days => p_tage);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END
$$;
REVOKE ALL ON FUNCTION messwerte_bereinigen(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION messwerte_bereinigen(integer) TO signage_jobs;

-- Down Migration

DROP FUNCTION IF EXISTS messwerte_bereinigen(integer);
DROP INDEX IF EXISTS audit_log_objekt_zeit_idx;
CREATE OR REPLACE FUNCTION gateway_heartbeat(p_player uuid, p_messwerte jsonb) RETURNS boolean
  LANGUAGE sql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    UPDATE bildschirme b SET letzter_heartbeat = now(), messwerte = coalesce(p_messwerte, '{}')
      FROM player p
     WHERE p.id = p_player AND b.id = p.bildschirm_id
       AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL
    RETURNING true
  $$;
DROP FUNCTION IF EXISTS messwert_zahl(jsonb, text);
DROP TABLE IF EXISTS player_messwerte;
