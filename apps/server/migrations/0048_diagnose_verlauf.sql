-- Up Migration

-- Diagnose geordnet (ab 0.79.0): Arbeitsspeicher und CPU-Last auch im Verlauf (die Agenten
-- melden beides seit 0.68.0, bisher nur im letzten Stand).
ALTER TABLE player_messwerte ADD COLUMN ram_belegt_prozent real, ADD COLUMN cpu_last_prozent real;

CREATE OR REPLACE FUNCTION gateway_heartbeat(p_player uuid, p_messwerte jsonb) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
DECLARE
  b_id uuid;
  b_bereich uuid;
  m jsonb := coalesce(p_messwerte, '{}');
  vorher jsonb;
  neuer_start boolean;
BEGIN
  SELECT b.id, b.bereich_id, b.messwerte INTO b_id, b_bereich, vorher
    FROM bildschirme b JOIN player p ON b.id = p.bildschirm_id
   WHERE p.id = p_player AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL
   FOR UPDATE OF b;
  IF b_id IS NULL THEN
    RETURN NULL;
  END IF;
  UPDATE bildschirme SET letzter_heartbeat = now(), messwerte = m WHERE id = b_id;
  neuer_start := m ? 'start' AND m->'start'->>'zeit' IS DISTINCT FROM vorher->'start'->>'zeit';
  -- Neuer Start des Agents: einmal ins Protokoll (nicht beim allerersten Start).
  IF neuer_start AND m->'start'->>'grund' IN ('befehl', 'sauber', 'unerwartet', 'update', 'watchdog') THEN
    INSERT INTO audit_log (bereich_id, modul, aktion, objekt, ergebnis, details)
    VALUES (b_bereich, 'bildschirme', 'neu_gestartet', b_id::text,
            CASE WHEN m->'start'->>'grund' IN ('unerwartet', 'watchdog') THEN 'fehler' ELSE 'ok' END,
            jsonb_build_object('grund', m->'start'->>'grund', 'zeit', m->'start'->>'zeit'));
  END IF;
  -- Gesundheit (ab 0.70.0): Neustart der Oberfläche durch den Watchdog (Zähler seit dem Start
  -- des Agents gestiegen) und Wechsel der Bildprüfung stehen als Ereignis im Protokoll.
  IF NOT neuer_start
     AND coalesce((m->'gesundheit'->>'ui_neustarts')::int, 0)
         > coalesce((vorher->'gesundheit'->>'ui_neustarts')::int, 0) THEN
    INSERT INTO audit_log (bereich_id, modul, aktion, objekt, ergebnis, details)
    VALUES (b_bereich, 'bildschirme', 'oberflaeche_neu_gestartet', b_id::text, 'fehler',
            jsonb_build_object('anzahl', (m->'gesundheit'->>'ui_neustarts')::int
                               - coalesce((vorher->'gesundheit'->>'ui_neustarts')::int, 0)));
  END IF;
  IF m->'gesundheit'->'bild' ? 'zustand'
     AND m->'gesundheit'->'bild'->>'zustand'
         IS DISTINCT FROM coalesce(vorher->'gesundheit'->'bild'->>'zustand', 'ok') THEN
    INSERT INTO audit_log (bereich_id, modul, aktion, objekt, ergebnis, details)
    VALUES (b_bereich, 'bildschirme', 'bild_geprueft', b_id::text,
            CASE WHEN m->'gesundheit'->'bild'->>'zustand' = 'ok' THEN 'ok' ELSE 'fehler' END,
            jsonb_build_object('zustand', m->'gesundheit'->'bild'->>'zustand'));
  END IF;
  -- Hardware und Sync (ab 0.71.0): Drosselung durch Hitze (höchstens ein Eintrag je Stunde)
  -- und verworfene Dateien (Prüfsumme) stehen als Ereignis im Protokoll.
  IF NOT neuer_start
     AND coalesce((m->'hardware'->>'drosselungen')::bigint, 0)
         > coalesce((vorher->'hardware'->>'drosselungen')::bigint, 0)
     AND NOT EXISTS (SELECT 1 FROM audit_log
                      WHERE objekt = b_id::text AND aktion = 'gedrosselt'
                        AND zeit > now() - interval '1 hour') THEN
    INSERT INTO audit_log (bereich_id, modul, aktion, objekt, ergebnis, details)
    VALUES (b_bereich, 'bildschirme', 'gedrosselt', b_id::text, 'fehler',
            jsonb_build_object('takt_prozent', m->'hardware'->'takt_prozent'));
  END IF;
  IF NOT neuer_start
     AND coalesce((m->'sync'->>'pruefsummenfehler')::int, 0)
         > coalesce((vorher->'sync'->>'pruefsummenfehler')::int, 0) THEN
    INSERT INTO audit_log (bereich_id, modul, aktion, objekt, ergebnis, details)
    VALUES (b_bereich, 'bildschirme', 'pruefsumme_falsch', b_id::text, 'fehler',
            jsonb_build_object('datei', m->'sync'->>'letzter_fehler'));
  END IF;
  -- Stichprobe für den Verlauf: höchstens eine alle 5 Minuten (mit etwas Spielraum, damit der
  -- 30-s-Takt nicht jede zweite Stichprobe verpasst).
  IF NOT EXISTS (SELECT 1 FROM player_messwerte
                  WHERE bildschirm_id = b_id AND zeit > now() - interval '290 seconds') THEN
    INSERT INTO player_messwerte (bildschirm_id, temperatur_c, speicher_belegt_prozent, signal_dbm, laufzeit_s, latenz_ms,
                                  ram_belegt_prozent, cpu_last_prozent)
    VALUES (b_id, messwert_zahl(m, 'temperatur_c'), messwert_zahl(m, 'speicher_belegt_prozent'),
            messwert_zahl(m, 'signal_dbm'), messwert_zahl(m, 'laufzeit_s')::bigint,
            messwert_zahl(m, 'latenz_ms'), messwert_zahl(m, 'ram_belegt_prozent'),
            messwert_zahl(m, 'cpu_last_prozent'));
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
  b_bereich uuid;
  m jsonb := coalesce(p_messwerte, '{}');
  vorher jsonb;
  neuer_start boolean;
BEGIN
  SELECT b.id, b.bereich_id, b.messwerte INTO b_id, b_bereich, vorher
    FROM bildschirme b JOIN player p ON b.id = p.bildschirm_id
   WHERE p.id = p_player AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL
   FOR UPDATE OF b;
  IF b_id IS NULL THEN
    RETURN NULL;
  END IF;
  UPDATE bildschirme SET letzter_heartbeat = now(), messwerte = m WHERE id = b_id;
  neuer_start := m ? 'start' AND m->'start'->>'zeit' IS DISTINCT FROM vorher->'start'->>'zeit';
  -- Neuer Start des Agents: einmal ins Protokoll (nicht beim allerersten Start).
  IF neuer_start AND m->'start'->>'grund' IN ('befehl', 'sauber', 'unerwartet', 'update', 'watchdog') THEN
    INSERT INTO audit_log (bereich_id, modul, aktion, objekt, ergebnis, details)
    VALUES (b_bereich, 'bildschirme', 'neu_gestartet', b_id::text,
            CASE WHEN m->'start'->>'grund' IN ('unerwartet', 'watchdog') THEN 'fehler' ELSE 'ok' END,
            jsonb_build_object('grund', m->'start'->>'grund', 'zeit', m->'start'->>'zeit'));
  END IF;
  -- Gesundheit (ab 0.70.0): Neustart der Oberfläche durch den Watchdog (Zähler seit dem Start
  -- des Agents gestiegen) und Wechsel der Bildprüfung stehen als Ereignis im Protokoll.
  IF NOT neuer_start
     AND coalesce((m->'gesundheit'->>'ui_neustarts')::int, 0)
         > coalesce((vorher->'gesundheit'->>'ui_neustarts')::int, 0) THEN
    INSERT INTO audit_log (bereich_id, modul, aktion, objekt, ergebnis, details)
    VALUES (b_bereich, 'bildschirme', 'oberflaeche_neu_gestartet', b_id::text, 'fehler',
            jsonb_build_object('anzahl', (m->'gesundheit'->>'ui_neustarts')::int
                               - coalesce((vorher->'gesundheit'->>'ui_neustarts')::int, 0)));
  END IF;
  IF m->'gesundheit'->'bild' ? 'zustand'
     AND m->'gesundheit'->'bild'->>'zustand'
         IS DISTINCT FROM coalesce(vorher->'gesundheit'->'bild'->>'zustand', 'ok') THEN
    INSERT INTO audit_log (bereich_id, modul, aktion, objekt, ergebnis, details)
    VALUES (b_bereich, 'bildschirme', 'bild_geprueft', b_id::text,
            CASE WHEN m->'gesundheit'->'bild'->>'zustand' = 'ok' THEN 'ok' ELSE 'fehler' END,
            jsonb_build_object('zustand', m->'gesundheit'->'bild'->>'zustand'));
  END IF;
  -- Hardware und Sync (ab 0.71.0): Drosselung durch Hitze (höchstens ein Eintrag je Stunde)
  -- und verworfene Dateien (Prüfsumme) stehen als Ereignis im Protokoll.
  IF NOT neuer_start
     AND coalesce((m->'hardware'->>'drosselungen')::bigint, 0)
         > coalesce((vorher->'hardware'->>'drosselungen')::bigint, 0)
     AND NOT EXISTS (SELECT 1 FROM audit_log
                      WHERE objekt = b_id::text AND aktion = 'gedrosselt'
                        AND zeit > now() - interval '1 hour') THEN
    INSERT INTO audit_log (bereich_id, modul, aktion, objekt, ergebnis, details)
    VALUES (b_bereich, 'bildschirme', 'gedrosselt', b_id::text, 'fehler',
            jsonb_build_object('takt_prozent', m->'hardware'->'takt_prozent'));
  END IF;
  IF NOT neuer_start
     AND coalesce((m->'sync'->>'pruefsummenfehler')::int, 0)
         > coalesce((vorher->'sync'->>'pruefsummenfehler')::int, 0) THEN
    INSERT INTO audit_log (bereich_id, modul, aktion, objekt, ergebnis, details)
    VALUES (b_bereich, 'bildschirme', 'pruefsumme_falsch', b_id::text, 'fehler',
            jsonb_build_object('datei', m->'sync'->>'letzter_fehler'));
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

ALTER TABLE player_messwerte DROP COLUMN ram_belegt_prozent, DROP COLUMN cpu_last_prozent;
