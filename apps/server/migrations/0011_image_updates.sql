-- Up Migration

-- Image-Updates A/B (Spec 6.6, Schritt 4): signierte Update-Pakete, Freigabe in Ringen und die
-- Rückmeldung der Player. Die Dateien liegen im Medienspeicher unter ihrer SHA-256.
CREATE TABLE image_updates (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version         text NOT NULL UNIQUE CHECK (version ~ '^[A-Za-z0-9._][A-Za-z0-9._-]{0,12}$'),
  -- Signierter Umschlag wie beim Manifest (version, erstellt_am, inhalt, signatur, zertifikat);
  -- der Worker signiert ihn neu, wenn sich das Manifest-Zertifikat ändert.
  umschlag        jsonb NOT NULL CHECK (jsonb_typeof(umschlag) = 'object'),
  -- Freigegeben bis einschließlich Ring (0 Staging, 1 Pilot, 2 alle); NULL = nicht freigegeben.
  ring            smallint CHECK (ring BETWEEN 0 AND 2),
  freigegeben_am  timestamptz,
  erstellt_am     timestamptz NOT NULL DEFAULT now()
);

-- Ring je Bildschirm (nicht je Gerät: bleibt beim Gerätetausch); Vorgabe: alle.
ALTER TABLE bildschirme ADD COLUMN update_ring smallint NOT NULL DEFAULT 2
  CHECK (update_ring BETWEEN 0 AND 2);

-- Letzte Rückmeldung je Player zum Update (Verwaltung, Schritt 5).
CREATE TABLE player_update_stand (
  player_id        uuid PRIMARY KEY REFERENCES player (id) ON DELETE CASCADE,
  version          text NOT NULL CHECK (version ~ '^[A-Za-z0-9._][A-Za-z0-9._-]{0,12}$'),
  zustand          text NOT NULL CHECK (zustand IN
                     ('wartet', 'laedt', 'bereit', 'einspielen', 'aktuell', 'fehler', 'zurueckgesetzt')),
  meldung          text CHECK (length(meldung) <= 300),
  aktualisiert_am  timestamptz NOT NULL DEFAULT now()
);

-- Freigaben und Ringe ändern die Manifeste.
CREATE TRIGGER image_updates_geaendert AFTER INSERT OR UPDATE OF ring OR DELETE ON image_updates
  FOR EACH STATEMENT EXECUTE FUNCTION inhalte_melden();
DROP TRIGGER bildschirme_geaendert ON bildschirme;
CREATE TRIGGER bildschirme_geaendert AFTER INSERT OR UPDATE OF gruppe_id, name, ausrichtung, drehung, aufloesung, ausgemustert_am, update_ring
  ON bildschirme FOR EACH STATEMENT EXECUTE FUNCTION inhalte_melden();

-- Eine Datei des Updates, das das aktuelle Manifest des Players nennt (Größe aus dem
-- signierten Inhalt); sonst nichts.
CREATE FUNCTION gateway_update_datei(p_player uuid, p_sha256 text)
  RETURNS TABLE (groesse bigint)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    SELECT CASE WHEN u.inhalt -> 'system' ->> 'sha256' = p_sha256
                THEN (u.inhalt -> 'system' ->> 'groesse')::bigint
                ELSE (u.inhalt -> 'kernel' ->> 'groesse')::bigint END
      FROM player p
      JOIN manifeste m ON m.bildschirm_id = p.bildschirm_id
      CROSS JOIN LATERAL (
        SELECT ((m.inhalt::jsonb -> 'update' ->> 'inhalt'))::jsonb AS inhalt
      ) u
     WHERE p.id = p_player AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL
       AND p_sha256 ~ '^[0-9a-f]{64}$'
       AND u.inhalt IS NOT NULL
       AND p_sha256 IN (u.inhalt -> 'system' ->> 'sha256', u.inhalt -> 'kernel' ->> 'sha256')
  $$;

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

REVOKE ALL ON FUNCTION gateway_update_datei(uuid, text), gateway_update_stand(uuid, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION gateway_update_datei(uuid, text), gateway_update_stand(uuid, text, text, text)
  TO signage_gateway;

-- Worker: liest Freigaben für die Manifeste und signiert Umschläge neu.
GRANT SELECT, UPDATE (umschlag) ON image_updates TO signage_jobs;
-- Verwaltung (Schritt 5): lesen.
GRANT SELECT ON image_updates, player_update_stand TO signage_rw;

-- Down Migration

DROP FUNCTION IF EXISTS gateway_update_stand(uuid, text, text, text);
DROP FUNCTION IF EXISTS gateway_update_datei(uuid, text);
DROP TRIGGER IF EXISTS image_updates_geaendert ON image_updates;
DROP TRIGGER bildschirme_geaendert ON bildschirme;
CREATE TRIGGER bildschirme_geaendert AFTER INSERT OR UPDATE OF gruppe_id, name, ausrichtung, drehung, aufloesung, ausgemustert_am
  ON bildschirme FOR EACH STATEMENT EXECUTE FUNCTION inhalte_melden();
DROP TABLE IF EXISTS player_update_stand, image_updates;
ALTER TABLE bildschirme DROP COLUMN IF EXISTS update_ring;
