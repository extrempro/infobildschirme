-- Up Migration

-- Diagnose Teil 1 (ab 0.69.0): Befehl „selbsttest“; ein neuer Start des Agents (anderer Wert
-- in messwerte.start) steht mit Grund im Protokoll des Bildschirms (Ereignisse der Diagnose).
ALTER TABLE befehle DROP CONSTRAINT befehle_art_check;
ALTER TABLE befehle ADD CONSTRAINT befehle_art_check
  CHECK (art IN ('neu_laden', 'neu_starten', 'identifizieren', 'screenshot', 'logs',
                 'testbild', 'display_aus', 'display_an', 'update_jetzt', 'selbsttest'));

CREATE OR REPLACE FUNCTION gateway_heartbeat(p_player uuid, p_messwerte jsonb) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
DECLARE
  b_id uuid;
  b_bereich uuid;
  m jsonb := coalesce(p_messwerte, '{}');
  vorher jsonb;
BEGIN
  SELECT b.id, b.bereich_id, b.messwerte INTO b_id, b_bereich, vorher
    FROM bildschirme b JOIN player p ON b.id = p.bildschirm_id
   WHERE p.id = p_player AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL
   FOR UPDATE OF b;
  IF b_id IS NULL THEN
    RETURN NULL;
  END IF;
  UPDATE bildschirme SET letzter_heartbeat = now(), messwerte = m WHERE id = b_id;
  -- Neuer Start des Agents: einmal ins Protokoll (nicht beim allerersten Start).
  IF m ? 'start' AND m->'start'->>'zeit' IS DISTINCT FROM vorher->'start'->>'zeit'
     AND m->'start'->>'grund' IN ('befehl', 'sauber', 'unerwartet') THEN
    INSERT INTO audit_log (bereich_id, modul, aktion, objekt, ergebnis, details)
    VALUES (b_bereich, 'bildschirme', 'neu_gestartet', b_id::text,
            CASE WHEN m->'start'->>'grund' = 'unerwartet' THEN 'fehler' ELSE 'ok' END,
            jsonb_build_object('grund', m->'start'->>'grund', 'zeit', m->'start'->>'zeit'));
  END IF;
  -- Stichprobe für den Verlauf: höchstens eine alle 5 Minuten (mit etwas Spielraum, damit der
  -- 30-s-Takt nicht jede zweite Stichprobe verpasst).
  IF NOT EXISTS (SELECT 1 FROM player_messwerte
                  WHERE bildschirm_id = b_id AND zeit > now() - interval '290 seconds') THEN
    INSERT INTO player_messwerte (bildschirm_id, temperatur_c, speicher_belegt_prozent, signal_dbm, laufzeit_s, latenz_ms)
    VALUES (b_id, messwert_zahl(m, 'temperatur_c'), messwert_zahl(m, 'speicher_belegt_prozent'),
            messwert_zahl(m, 'signal_dbm'), messwert_zahl(m, 'laufzeit_s')::bigint,
            messwert_zahl(m, 'latenz_ms'));
  END IF;
  RETURN true;
END
$$;

-- Down Migration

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
  IF NOT EXISTS (SELECT 1 FROM player_messwerte
                  WHERE bildschirm_id = b_id AND zeit > now() - interval '290 seconds') THEN
    INSERT INTO player_messwerte (bildschirm_id, temperatur_c, speicher_belegt_prozent, signal_dbm, laufzeit_s, latenz_ms)
    VALUES (b_id, messwert_zahl(m, 'temperatur_c'), messwert_zahl(m, 'speicher_belegt_prozent'),
            messwert_zahl(m, 'signal_dbm'), messwert_zahl(m, 'laufzeit_s')::bigint,
            messwert_zahl(m, 'latenz_ms'));
  END IF;
  RETURN true;
END
$$;

DELETE FROM befehle WHERE art = 'selbsttest';
ALTER TABLE befehle DROP CONSTRAINT befehle_art_check;
ALTER TABLE befehle ADD CONSTRAINT befehle_art_check
  CHECK (art IN ('neu_laden', 'neu_starten', 'identifizieren', 'screenshot', 'logs',
                 'testbild', 'display_aus', 'display_an', 'update_jetzt'));
