-- Up Migration

-- Geräteangaben (ab 0.107.0): Hersteller, Modell, Board, BIOS, CPU, RAM, SSD aus der
-- hello-Nachricht des Agents, je Player gespeichert. Ein anderes Modell oder eine neue
-- BIOS-Version steht einmal im Protokoll (nicht beim ersten Melden).
ALTER TABLE player ADD COLUMN geraet jsonb;

DROP FUNCTION gateway_hallo(uuid, text, text);
CREATE FUNCTION gateway_hallo(p_player uuid, p_version text, p_image text, p_geraet jsonb)
  RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
DECLARE
  b_id uuid;
  b_bereich uuid;
  vorher jsonb;
BEGIN
  SELECT p.bildschirm_id, b.bereich_id, p.geraet INTO b_id, b_bereich, vorher
    FROM player p JOIN bildschirme b ON b.id = p.bildschirm_id
   WHERE p.id = p_player AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL
   FOR UPDATE OF p;
  IF b_id IS NULL THEN
    RETURN NULL;
  END IF;
  UPDATE player SET version = left(p_version, 40), image = left(p_image, 80),
         geraet = coalesce(p_geraet, geraet)
   WHERE id = p_player;
  UPDATE bildschirme SET letzter_heartbeat = now() WHERE id = b_id;
  IF p_geraet IS NOT NULL AND vorher IS NOT NULL
     AND (p_geraet->>'modell' IS DISTINCT FROM vorher->>'modell'
          OR p_geraet->>'hersteller' IS DISTINCT FROM vorher->>'hersteller'
          OR p_geraet->>'bios' IS DISTINCT FROM vorher->>'bios') THEN
    INSERT INTO audit_log (bereich_id, modul, aktion, objekt, ergebnis, details)
    VALUES (b_bereich, 'bildschirme', 'geraet_geaendert', b_id::text, 'ok',
            jsonb_build_object(
              'modell_vorher', concat_ws(' ', vorher->>'hersteller', vorher->>'modell'),
              'modell', concat_ws(' ', p_geraet->>'hersteller', p_geraet->>'modell'),
              'bios_vorher', vorher->>'bios', 'bios', p_geraet->>'bios'));
  END IF;
  RETURN true;
END
$$;
REVOKE ALL ON FUNCTION gateway_hallo(uuid, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION gateway_hallo(uuid, text, text, jsonb) TO signage_gateway;

-- Down Migration

DROP FUNCTION gateway_hallo(uuid, text, text, jsonb);
CREATE FUNCTION gateway_hallo(p_player uuid, p_version text, p_image text) RETURNS boolean
  LANGUAGE sql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    WITH p AS (
      UPDATE player SET version = left(p_version, 40), image = left(p_image, 80)
       WHERE id = p_player AND gesperrt_am IS NULL AND ersetzt_am IS NULL
      RETURNING bildschirm_id
    )
    UPDATE bildschirme b SET letzter_heartbeat = now() FROM p WHERE b.id = p.bildschirm_id
    RETURNING true
  $$;
REVOKE ALL ON FUNCTION gateway_hallo(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION gateway_hallo(uuid, text, text) TO signage_gateway;
ALTER TABLE player DROP COLUMN geraet;
