-- Up Migration

-- Eingang des Displays (ab 0.110.0): Der Player hält Samsung-Displays über RS232 auf diesem
-- Eingang. NULL = noch nicht gelernt (die nächste Display-Prüfung mit RS232 übernimmt den
-- Eingang, den das Display gerade zeigt), 'nicht' = nicht korrigieren, sonst der Name.
ALTER TABLE bildschirme ADD COLUMN display_eingang text
  CHECK (display_eingang ~ '^[A-Za-z0-9 ]{1,20}$');

-- Das Manifest trägt den Eingang: Änderungen bauen es neu.
DROP TRIGGER bildschirme_geaendert ON bildschirme;
CREATE TRIGGER bildschirme_geaendert AFTER INSERT OR UPDATE OF gruppe_id, name, ausrichtung, drehung, aufloesung, ausgemustert_am, update_ring, wegweiser_id, display_eingang
  ON bildschirme FOR EACH STATEMENT EXECUTE FUNCTION inhalte_melden();

-- Lernen aus dem Heartbeat: nur solange noch kein Eingang gesetzt ist, einmal ins Protokoll.
CREATE FUNCTION gateway_display_eingang(p_player uuid, p_eingang text) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
DECLARE
  b_id uuid;
  b_bereich uuid;
BEGIN
  IF p_eingang IS NULL OR p_eingang !~ '^[A-Za-z0-9 ]{1,20}$' OR p_eingang = 'nicht' THEN
    RETURN false;
  END IF;
  UPDATE bildschirme b SET display_eingang = p_eingang
    FROM player p
   WHERE p.id = p_player AND p.bildschirm_id = b.id AND p.gesperrt_am IS NULL
     AND p.ersetzt_am IS NULL AND b.display_eingang IS NULL
  RETURNING b.id, b.bereich_id INTO b_id, b_bereich;
  IF b_id IS NULL THEN
    RETURN false;
  END IF;
  INSERT INTO audit_log (bereich_id, modul, aktion, objekt, ergebnis, details)
  VALUES (b_bereich, 'bildschirme', 'display_eingang_gelernt', b_id::text, 'ok',
          jsonb_build_object('eingang', p_eingang));
  RETURN true;
END
$$;
REVOKE ALL ON FUNCTION gateway_display_eingang(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION gateway_display_eingang(uuid, text) TO signage_gateway;

-- Down Migration

DROP FUNCTION IF EXISTS gateway_display_eingang(uuid, text);
DROP TRIGGER bildschirme_geaendert ON bildschirme;
CREATE TRIGGER bildschirme_geaendert AFTER INSERT OR UPDATE OF gruppe_id, name, ausrichtung, drehung, aufloesung, ausgemustert_am, update_ring, wegweiser_id
  ON bildschirme FOR EACH STATEMENT EXECUTE FUNCTION inhalte_melden();
ALTER TABLE bildschirme DROP COLUMN display_eingang;
