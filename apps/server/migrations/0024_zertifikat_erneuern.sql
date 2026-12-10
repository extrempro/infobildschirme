-- Up Migration

-- Erneuerung der Gerätezertifikate (Spec 6.1): Der Agent erneuert ab 30 Tagen vor Ablauf mit
-- einem neuen Schlüssel; das bisherige Zertifikat bleibt bis zu seinem Ablauf gültig, damit
-- der Agent erst umschaltet, wenn das neue funktioniert.
ALTER TABLE player
  ADD COLUMN alt_fingerabdruck bytea CHECK (length(alt_fingerabdruck) = 32),
  ADD COLUMN alt_gueltig_bis timestamptz;

CREATE OR REPLACE FUNCTION gateway_verbinden(p_fingerabdruck bytea)
  RETURNS TABLE (player_id uuid, bildschirm_id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    SELECT p.id, p.bildschirm_id
      FROM player p JOIN bildschirme b ON b.id = p.bildschirm_id
     WHERE ((p.zertifikat_fingerabdruck = p_fingerabdruck AND p.zertifikat_gueltig_bis > now())
            OR (p.alt_fingerabdruck = p_fingerabdruck AND p.alt_gueltig_bis > now()))
       AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL
       AND b.ausgemustert_am IS NULL
       AND NOT EXISTS (SELECT 1 FROM zertifikat_sperren s WHERE s.fingerabdruck = p_fingerabdruck)
  $$;

-- Für den Erneuerungs-Endpunkt (ohne Anmeldung, der Agent beweist den Besitz des Schlüssels):
-- nur das aktuelle, noch gültige Zertifikat eines aktiven Players – keine Nachfrist.
CREATE FUNCTION zertifikat_erneuerung_player(p_fingerabdruck bytea)
  RETURNS TABLE (player_id uuid, geraetekennung text, gueltig_bis timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    SELECT p.id, p.geraetekennung, p.zertifikat_gueltig_bis
      FROM player p JOIN bildschirme b ON b.id = p.bildschirm_id
     WHERE p.zertifikat_fingerabdruck = p_fingerabdruck
       AND p.zertifikat_gueltig_bis > now()
       AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL
       AND b.ausgemustert_am IS NULL
       AND NOT EXISTS (SELECT 1 FROM zertifikat_sperren s WHERE s.fingerabdruck = p_fingerabdruck)
  $$;

CREATE FUNCTION zertifikat_erneuern(
  p_player uuid, p_alt bytea, p_seriennummer text, p_fingerabdruck bytea,
  p_gueltig_bis timestamptz, p_netz text
) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
DECLARE
  z record;
BEGIN
  UPDATE player p
     SET alt_fingerabdruck = p.zertifikat_fingerabdruck,
         alt_gueltig_bis = p.zertifikat_gueltig_bis,
         zertifikat_seriennummer = p_seriennummer,
         zertifikat_fingerabdruck = p_fingerabdruck,
         zertifikat_gueltig_bis = p_gueltig_bis,
         zertifikat_erneuert_am = now()
    FROM bildschirme b
   WHERE p.id = p_player AND b.id = p.bildschirm_id
     AND p.zertifikat_fingerabdruck = p_alt AND p.zertifikat_gueltig_bis > now()
     AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL
  RETURNING p.bildschirm_id, b.bereich_id INTO z;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  INSERT INTO audit_log (bereich_id, modul, aktion, objekt, ergebnis, details, ip_gekuerzt)
  VALUES (z.bereich_id, 'bildschirme', 'zertifikat_erneuert', z.bildschirm_id::text, 'ok',
          jsonb_build_object('zertifikat_seriennummer', p_seriennummer,
                             'gueltig_bis', p_gueltig_bis), p_netz);
  RETURN true;
END
$$;

REVOKE ALL ON FUNCTION zertifikat_erneuerung_player(bytea),
  zertifikat_erneuern(uuid, bytea, text, bytea, timestamptz, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION zertifikat_erneuerung_player(bytea),
  zertifikat_erneuern(uuid, bytea, text, bytea, timestamptz, text) TO signage_rw;

-- Neu koppeln (Spec 6.1): Ein gesperrtes Gerät kann nicht neu gekoppelt werden, solange die
-- Sperre gilt. Ausgemusterte Bildschirme zählen nicht (ihr Gerät darf neu anfangen).
CREATE OR REPLACE FUNCTION kopplung_anfragen(
  p_code_hash bytea, p_abhol_hash bytea, p_csr text, p_geraetekennung text, p_netz text, p_ttl_sek integer
) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
DECLARE
  neu uuid;
BEGIN
  IF p_ttl_sek NOT BETWEEN 60 AND 3600 THEN
    RAISE EXCEPTION 'Ungültige Gültigkeit' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF EXISTS (SELECT 1 FROM player p JOIN bildschirme b ON b.id = p.bildschirm_id
              WHERE p.geraetekennung = p_geraetekennung AND p.gesperrt_am IS NOT NULL
                AND b.ausgemustert_am IS NULL)
     AND NOT EXISTS (SELECT 1 FROM player p
                      WHERE p.geraetekennung = p_geraetekennung
                        AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL) THEN
    RAISE EXCEPTION 'Gerät gesperrt' USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- Abgelaufene wartende Anfragen geben ihren Code frei.
  UPDATE kopplungen SET status = 'abgelehnt' WHERE status = 'wartend' AND laeuft_ab <= now();
  -- Ein Gerät wartet höchstens mit einer Anfrage.
  UPDATE kopplungen SET status = 'abgelehnt'
   WHERE status = 'wartend' AND geraetekennung = p_geraetekennung;
  INSERT INTO kopplungen (code_hash, abhol_hash, csr, geraetekennung, netz, laeuft_ab)
  VALUES (p_code_hash, p_abhol_hash, p_csr, p_geraetekennung, p_netz,
          now() + make_interval(secs => p_ttl_sek))
  RETURNING id INTO neu;
  INSERT INTO audit_log (modul, aktion, objekt, ergebnis, details, ip_gekuerzt)
  VALUES ('bildschirme', 'kopplung_angefragt', neu::text, 'ok',
          jsonb_build_object('geraetekennung', left(p_geraetekennung, 12)), p_netz);
  RETURN neu;
END
$$;

-- Down Migration

CREATE OR REPLACE FUNCTION kopplung_anfragen(
  p_code_hash bytea, p_abhol_hash bytea, p_csr text, p_geraetekennung text, p_netz text, p_ttl_sek integer
) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
DECLARE
  neu uuid;
BEGIN
  IF p_ttl_sek NOT BETWEEN 60 AND 3600 THEN
    RAISE EXCEPTION 'Ungültige Gültigkeit' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  UPDATE kopplungen SET status = 'abgelehnt' WHERE status = 'wartend' AND laeuft_ab <= now();
  UPDATE kopplungen SET status = 'abgelehnt'
   WHERE status = 'wartend' AND geraetekennung = p_geraetekennung;
  INSERT INTO kopplungen (code_hash, abhol_hash, csr, geraetekennung, netz, laeuft_ab)
  VALUES (p_code_hash, p_abhol_hash, p_csr, p_geraetekennung, p_netz,
          now() + make_interval(secs => p_ttl_sek))
  RETURNING id INTO neu;
  INSERT INTO audit_log (modul, aktion, objekt, ergebnis, details, ip_gekuerzt)
  VALUES ('bildschirme', 'kopplung_angefragt', neu::text, 'ok',
          jsonb_build_object('geraetekennung', left(p_geraetekennung, 12)), p_netz);
  RETURN neu;
END
$$;
DROP FUNCTION IF EXISTS zertifikat_erneuern(uuid, bytea, text, bytea, timestamptz, text);
DROP FUNCTION IF EXISTS zertifikat_erneuerung_player(bytea);
CREATE OR REPLACE FUNCTION gateway_verbinden(p_fingerabdruck bytea)
  RETURNS TABLE (player_id uuid, bildschirm_id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    SELECT p.id, p.bildschirm_id
      FROM player p JOIN bildschirme b ON b.id = p.bildschirm_id
     WHERE p.zertifikat_fingerabdruck = p_fingerabdruck
       AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL
       AND p.zertifikat_gueltig_bis > now()
       AND b.ausgemustert_am IS NULL
       AND NOT EXISTS (SELECT 1 FROM zertifikat_sperren s WHERE s.fingerabdruck = p_fingerabdruck)
  $$;
ALTER TABLE player DROP COLUMN IF EXISTS alt_gueltig_bis, DROP COLUMN IF EXISTS alt_fingerabdruck;
