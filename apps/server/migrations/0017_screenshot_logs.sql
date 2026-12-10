-- Up Migration

-- Diagnose (Spec 6.3/6.4, Schritt 3): Screenshot und Logs auf Anforderung der IT. Der Player
-- lädt sie über das Gateway (mTLS) zum Befehl hoch. Gespeichert in der Datenbank (klein,
-- Löschfristen per Auftrag), nicht im Medienspeicher: Das Gateway hat dort nur Leserechte.
ALTER TABLE befehle DROP CONSTRAINT befehle_art_check;
ALTER TABLE befehle ADD CONSTRAINT befehle_art_check
  CHECK (art IN ('neu_laden', 'neu_starten', 'identifizieren', 'screenshot', 'logs'));

CREATE TABLE screenshots (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bildschirm_id  uuid NOT NULL REFERENCES bildschirme (id) ON DELETE CASCADE,
  befehl_id      uuid UNIQUE REFERENCES befehle (id) ON DELETE SET NULL,
  zeit           timestamptz NOT NULL DEFAULT now(),
  mime           text NOT NULL CHECK (mime = 'image/jpeg'),
  groesse        integer NOT NULL CHECK (groesse BETWEEN 1 AND 5242880),
  daten          bytea NOT NULL
);
CREATE INDEX screenshots_bildschirm_zeit_idx ON screenshots (bildschirm_id, zeit DESC);
CREATE INDEX screenshots_zeit_idx ON screenshots (zeit);

CREATE TABLE player_logs (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bildschirm_id  uuid NOT NULL REFERENCES bildschirme (id) ON DELETE CASCADE,
  befehl_id      uuid UNIQUE REFERENCES befehle (id) ON DELETE SET NULL,
  zeit           timestamptz NOT NULL DEFAULT now(),
  -- [{t, p, q, m}]: Zeit, Priorität (0–7), Quelle (Dienst oder kernel), Meldung
  zeilen         jsonb NOT NULL CHECK (jsonb_typeof(zeilen) = 'array')
);
CREATE INDEX player_logs_bildschirm_zeit_idx ON player_logs (bildschirm_id, zeit DESC);
CREATE INDEX player_logs_zeit_idx ON player_logs (zeit);

-- Nur die IT (volle Sicht) und nur für sichtbare Bildschirme; die Anwendung liest nur.
ALTER TABLE screenshots ENABLE ROW LEVEL SECURITY;
CREATE POLICY screenshots_sicht ON screenshots FOR SELECT
  USING (app_voll() AND EXISTS (SELECT 1 FROM bildschirme b WHERE b.id = screenshots.bildschirm_id));
CREATE POLICY screenshots_worker ON screenshots FOR ALL TO signage_jobs USING (true) WITH CHECK (true);
ALTER TABLE player_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY logs_sicht ON player_logs FOR SELECT
  USING (app_voll() AND EXISTS (SELECT 1 FROM bildschirme b WHERE b.id = player_logs.bildschirm_id));
CREATE POLICY logs_worker ON player_logs FOR ALL TO signage_jobs USING (true) WITH CHECK (true);
GRANT SELECT ON screenshots, player_logs TO signage_rw;

-- Gateway: nur zum gesendeten Befehl dieser Art an den Bildschirm dieses Players, einmal.
CREATE FUNCTION gateway_befehl_fuer(p_player uuid, p_befehl uuid, p_art text) RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    SELECT c.bildschirm_id FROM befehle c JOIN player p ON p.bildschirm_id = c.bildschirm_id
     WHERE c.id = p_befehl AND c.art = p_art AND c.status = 'gesendet'
       AND c.gesendet_am > now() - interval '10 minutes'
       AND p.id = p_player AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL
  $$;

CREATE FUNCTION gateway_screenshot_speichern(p_player uuid, p_befehl uuid, p_daten bytea)
  RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
DECLARE
  b_id uuid := gateway_befehl_fuer(p_player, p_befehl, 'screenshot');
BEGIN
  IF b_id IS NULL THEN
    RETURN false;
  END IF;
  INSERT INTO screenshots (bildschirm_id, befehl_id, mime, groesse, daten)
  VALUES (b_id, p_befehl, 'image/jpeg', length(p_daten), p_daten)
  ON CONFLICT (befehl_id) DO NOTHING;
  RETURN FOUND;
END
$$;

CREATE FUNCTION gateway_logs_speichern(p_player uuid, p_befehl uuid, p_zeilen jsonb)
  RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
DECLARE
  b_id uuid := gateway_befehl_fuer(p_player, p_befehl, 'logs');
BEGIN
  IF b_id IS NULL OR jsonb_typeof(p_zeilen) <> 'array' THEN
    RETURN false;
  END IF;
  INSERT INTO player_logs (bildschirm_id, befehl_id, zeilen)
  VALUES (b_id, p_befehl, p_zeilen)
  ON CONFLICT (befehl_id) DO NOTHING;
  RETURN FOUND;
END
$$;

REVOKE ALL ON FUNCTION gateway_befehl_fuer(uuid, uuid, text),
  gateway_screenshot_speichern(uuid, uuid, bytea), gateway_logs_speichern(uuid, uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION gateway_screenshot_speichern(uuid, uuid, bytea),
  gateway_logs_speichern(uuid, uuid, jsonb) TO signage_gateway;

-- Aufräumen (Spec 16): Screenshots nach 30 Tagen, Logs nach 14 Tagen.
CREATE FUNCTION diagnose_bereinigen(p_screenshot_tage integer, p_log_tage integer) RETURNS bigint
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
DECLARE
  a bigint;
  b bigint;
BEGIN
  IF p_screenshot_tage < 1 OR p_log_tage < 1 THEN
    RAISE EXCEPTION 'Ungültige Aufbewahrung' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  DELETE FROM screenshots WHERE zeit < now() - make_interval(days => p_screenshot_tage);
  GET DIAGNOSTICS a = ROW_COUNT;
  DELETE FROM player_logs WHERE zeit < now() - make_interval(days => p_log_tage);
  GET DIAGNOSTICS b = ROW_COUNT;
  RETURN a + b;
END
$$;
REVOKE ALL ON FUNCTION diagnose_bereinigen(integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION diagnose_bereinigen(integer, integer) TO signage_jobs;

-- Down Migration

DROP FUNCTION IF EXISTS diagnose_bereinigen(integer, integer);
DROP FUNCTION IF EXISTS gateway_logs_speichern(uuid, uuid, jsonb);
DROP FUNCTION IF EXISTS gateway_screenshot_speichern(uuid, uuid, bytea);
DROP FUNCTION IF EXISTS gateway_befehl_fuer(uuid, uuid, text);
DROP TABLE IF EXISTS player_logs, screenshots;
DELETE FROM befehle WHERE art IN ('screenshot', 'logs');
ALTER TABLE befehle DROP CONSTRAINT befehle_art_check;
ALTER TABLE befehle ADD CONSTRAINT befehle_art_check
  CHECK (art IN ('neu_laden', 'neu_starten', 'identifizieren'));
