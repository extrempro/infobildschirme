-- Up Migration

-- Updates in (fast) Echtzeit (Spec 6.6): Fortschritt beim Laden je Player und eine
-- Benachrichtigung bei jeder Änderung, die die Seite „Verwaltung › Updates“ live zeigt.
ALTER TABLE player_update_stand
  ADD COLUMN bytes bigint CHECK (bytes >= 0),
  ADD COLUMN gesamt bigint CHECK (gesamt > 0),
  ADD CONSTRAINT player_update_stand_fortschritt_check CHECK (bytes IS NULL OR gesamt IS NULL OR bytes <= gesamt);

DROP FUNCTION gateway_update_stand(uuid, text, text, text);
CREATE FUNCTION gateway_update_stand(p_player uuid, p_version text, p_zustand text, p_meldung text,
                                     p_bytes bigint, p_gesamt bigint)
  RETURNS boolean
  LANGUAGE sql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    INSERT INTO player_update_stand (player_id, version, zustand, meldung, bytes, gesamt)
    SELECT p.id, p_version, p_zustand, left(p_meldung, 300),
           CASE WHEN p_gesamt > 0 AND p_bytes BETWEEN 0 AND p_gesamt THEN p_bytes END,
           CASE WHEN p_gesamt > 0 AND p_bytes BETWEEN 0 AND p_gesamt THEN p_gesamt END
      FROM player p
     WHERE p.id = p_player AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL
    ON CONFLICT (player_id) DO UPDATE
      SET version = EXCLUDED.version, zustand = EXCLUDED.zustand, meldung = EXCLUDED.meldung,
          bytes = EXCLUDED.bytes, gesamt = EXCLUDED.gesamt, aktualisiert_am = now()
    RETURNING true
  $$;
REVOKE ALL ON FUNCTION gateway_update_stand(uuid, text, text, text, bigint, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION gateway_update_stand(uuid, text, text, text, bigint, bigint) TO signage_gateway;

-- Jede Änderung an Paketen, Freigaben, Ringen, Player-Versionen und Update-Ständen meldet
-- der Kanal signage_updates_live (ohne Inhalt; die Seite liest mit ihren Rechten nach).
CREATE FUNCTION updates_live_melden() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('signage_updates_live', '');
  RETURN NULL;
END;
$$;
CREATE TRIGGER updates_live_stand AFTER INSERT OR UPDATE OR DELETE ON player_update_stand
  FOR EACH STATEMENT EXECUTE FUNCTION updates_live_melden();
CREATE TRIGGER updates_live_pruefung AFTER INSERT OR UPDATE OR DELETE ON update_pruefungen
  FOR EACH STATEMENT EXECUTE FUNCTION updates_live_melden();
CREATE TRIGGER updates_live_freigabe AFTER INSERT OR UPDATE OR DELETE ON image_updates
  FOR EACH STATEMENT EXECUTE FUNCTION updates_live_melden();
CREATE TRIGGER updates_live_player AFTER INSERT OR UPDATE OF version, gesperrt_am, ersetzt_am ON player
  FOR EACH STATEMENT EXECUTE FUNCTION updates_live_melden();
CREATE TRIGGER updates_live_ring AFTER UPDATE OF update_ring, ausgemustert_am ON bildschirme
  FOR EACH STATEMENT EXECUTE FUNCTION updates_live_melden();

-- Down Migration

DROP TRIGGER IF EXISTS updates_live_ring ON bildschirme;
DROP TRIGGER IF EXISTS updates_live_player ON player;
DROP TRIGGER IF EXISTS updates_live_freigabe ON image_updates;
DROP TRIGGER IF EXISTS updates_live_pruefung ON update_pruefungen;
DROP TRIGGER IF EXISTS updates_live_stand ON player_update_stand;
DROP FUNCTION IF EXISTS updates_live_melden();
DROP FUNCTION IF EXISTS gateway_update_stand(uuid, text, text, text, bigint, bigint);
CREATE FUNCTION gateway_update_stand(p_player uuid, p_version text, p_zustand text, p_meldung text)
  RETURNS boolean
  LANGUAGE sql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    INSERT INTO player_update_stand (player_id, version, zustand, meldung)
    SELECT p.id, p_version, p_zustand, left(p_meldung, 300)
      FROM player p
     WHERE p.id = p_player AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL
    ON CONFLICT (player_id) DO UPDATE
      SET version = EXCLUDED.version, zustand = EXCLUDED.zustand, meldung = EXCLUDED.meldung,
          aktualisiert_am = now()
    RETURNING true
  $$;
REVOKE ALL ON FUNCTION gateway_update_stand(uuid, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION gateway_update_stand(uuid, text, text, text) TO signage_gateway;
ALTER TABLE player_update_stand DROP CONSTRAINT IF EXISTS player_update_stand_fortschritt_check,
  DROP COLUMN IF EXISTS gesamt, DROP COLUMN IF EXISTS bytes;
