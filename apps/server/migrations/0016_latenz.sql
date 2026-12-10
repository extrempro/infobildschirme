-- Up Migration

-- Diagnose (Spec 6.4, Schritt 2): Latenz zwischen Gateway und Player (Ping/Pong, misst das
-- Gateway selbst) im Verlauf. Netz und Wiedergabe stehen nur im letzten Stand
-- (bildschirme.messwerte), nicht im Verlauf.
ALTER TABLE player_messwerte ADD COLUMN latenz_ms real;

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


ALTER TABLE player_messwerte DROP COLUMN IF EXISTS latenz_ms;
