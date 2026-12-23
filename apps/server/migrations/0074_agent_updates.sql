-- Up Migration

-- Agent-Updates ohne Betriebssystem, Etappe 2 (Spec 6.6): Agent-Pakete liegen neben den
-- Image-Updates, mit eigener Freigabe und eigener Rückmeldung je Player. Dieselbe Version kann
-- es als Image und als Agent-Paket geben.
ALTER TABLE image_updates
  ADD COLUMN art text NOT NULL DEFAULT 'image' CHECK (art IN ('image', 'agent'));
ALTER TABLE image_updates DROP CONSTRAINT image_updates_version_key;
ALTER TABLE image_updates ADD CONSTRAINT image_updates_art_version_key UNIQUE (art, version);

-- Art des geprüften Pakets; NULL = noch nicht geprüft oder nicht erkannt.
ALTER TABLE update_pruefungen ADD COLUMN art text CHECK (art IN ('image', 'agent'));
UPDATE update_pruefungen SET art = 'image' WHERE status = 'ok';
GRANT UPDATE (art) ON update_pruefungen TO signage_jobs;

ALTER TABLE player_update_stand
  ADD COLUMN art text NOT NULL DEFAULT 'image' CHECK (art IN ('image', 'agent'));
ALTER TABLE player_update_stand DROP CONSTRAINT player_update_stand_pkey;
ALTER TABLE player_update_stand ADD PRIMARY KEY (player_id, art);

DROP FUNCTION gateway_update_stand(uuid, text, text, text, bigint, bigint);
CREATE FUNCTION gateway_update_stand(p_player uuid, p_version text, p_zustand text, p_meldung text,
                                     p_bytes bigint, p_gesamt bigint, p_art text DEFAULT 'image')
  RETURNS boolean
  LANGUAGE sql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    INSERT INTO player_update_stand (player_id, art, version, zustand, meldung, bytes, gesamt)
    SELECT p.id, p_art, p_version, p_zustand, left(p_meldung, 300),
           CASE WHEN p_gesamt > 0 AND p_bytes BETWEEN 0 AND p_gesamt THEN p_bytes END,
           CASE WHEN p_gesamt > 0 AND p_bytes BETWEEN 0 AND p_gesamt THEN p_gesamt END
      FROM player p
     WHERE p.id = p_player AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL
    ON CONFLICT (player_id, art) DO UPDATE
      SET version = EXCLUDED.version, zustand = EXCLUDED.zustand, meldung = EXCLUDED.meldung,
          bytes = EXCLUDED.bytes, gesamt = EXCLUDED.gesamt, aktualisiert_am = now()
    RETURNING true
  $$;
REVOKE ALL ON FUNCTION gateway_update_stand(uuid, text, text, text, bigint, bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION gateway_update_stand(uuid, text, text, text, bigint, bigint, text)
  TO signage_gateway;

-- Eine Datei des Image- oder Agent-Updates, das das aktuelle Manifest des Players nennt (Größe
-- aus dem signierten Inhalt); sonst nichts.
CREATE OR REPLACE FUNCTION gateway_update_datei(p_player uuid, p_sha256 text)
  RETURNS TABLE (groesse bigint)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    SELECT (d.datei ->> 'groesse')::bigint
      FROM player p
      JOIN manifeste m ON m.bildschirm_id = p.bildschirm_id
      CROSS JOIN LATERAL (
        SELECT (m.inhalt::jsonb -> 'update' ->> 'inhalt')::jsonb AS image,
               (m.inhalt::jsonb -> 'agent_update' ->> 'inhalt')::jsonb AS agent
      ) u
      CROSS JOIN LATERAL (
        VALUES (u.image -> 'system'), (u.image -> 'kernel'), (u.agent -> 'paket')
      ) d (datei)
     WHERE p.id = p_player AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL
       AND p_sha256 ~ '^[0-9a-f]{64}$'
       AND d.datei ->> 'sha256' = p_sha256
     LIMIT 1
  $$;

-- Agent-Pakete stehen nur im Manifest von Playern, deren Image sie kennt: Meldet ein Gerät ein
-- anderes Image (Update, Gerätetausch), wird das Manifest neu gebaut.
CREATE TRIGGER player_image_neu AFTER INSERT ON player
  FOR EACH ROW EXECUTE FUNCTION inhalte_melden();
CREATE TRIGGER player_image_geaendert AFTER UPDATE OF image ON player
  FOR EACH ROW WHEN (OLD.image IS DISTINCT FROM NEW.image) EXECUTE FUNCTION inhalte_melden();

-- Bau aus der Verwaltung: Agent-Paket als eigene Wahl.
ALTER TABLE bau_auftraege ADD COLUMN mit_agent boolean NOT NULL DEFAULT false;
ALTER TABLE bau_auftraege DROP CONSTRAINT bau_auftraege_check;
ALTER TABLE bau_auftraege ADD CONSTRAINT bau_auftraege_check
  CHECK (mit_update OR mit_installer OR mit_agent);

-- Down Migration

DELETE FROM bau_auftraege WHERE mit_agent AND NOT (mit_update OR mit_installer);
ALTER TABLE bau_auftraege DROP CONSTRAINT bau_auftraege_check;
ALTER TABLE bau_auftraege ADD CONSTRAINT bau_auftraege_check CHECK (mit_update OR mit_installer);
ALTER TABLE bau_auftraege DROP COLUMN mit_agent;

DROP TRIGGER IF EXISTS player_image_geaendert ON player;
DROP TRIGGER IF EXISTS player_image_neu ON player;

CREATE OR REPLACE FUNCTION gateway_update_datei(p_player uuid, p_sha256 text)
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

DELETE FROM player_update_stand WHERE art <> 'image';
DROP FUNCTION gateway_update_stand(uuid, text, text, text, bigint, bigint, text);
ALTER TABLE player_update_stand DROP CONSTRAINT player_update_stand_pkey;
ALTER TABLE player_update_stand DROP COLUMN art;
ALTER TABLE player_update_stand ADD PRIMARY KEY (player_id);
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

ALTER TABLE update_pruefungen DROP COLUMN art;
DELETE FROM image_updates WHERE art <> 'image';
ALTER TABLE image_updates DROP CONSTRAINT image_updates_art_version_key;
ALTER TABLE image_updates DROP COLUMN art;
ALTER TABLE image_updates ADD CONSTRAINT image_updates_version_key UNIQUE (version);
