-- Up Migration

-- Gateway: Datei für den verbundenen Player (Spec 6.5). Nur Dateien, die im aktuellen
-- Manifest seines Bildschirms stehen.
CREATE FUNCTION gateway_datei(p_player uuid, p_sha256 text)
  RETURNS TABLE (sha256 text, mime text, groesse bigint)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    SELECT d.sha256, d.mime, d.groesse
      FROM player p
      JOIN manifeste m ON m.bildschirm_id = p.bildschirm_id
      JOIN dateien d ON d.sha256 = p_sha256
     WHERE p.id = p_player AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL
       AND (m.inhalt::jsonb -> 'dateien') @> jsonb_build_array(jsonb_build_object('sha256', p_sha256))
  $$;

REVOKE ALL ON FUNCTION gateway_datei(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION gateway_datei(uuid, text) TO signage_gateway;

-- Down Migration

DROP FUNCTION IF EXISTS gateway_datei(uuid, text);
