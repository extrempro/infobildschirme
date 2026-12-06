-- Up Migration

-- Stand der Server-Zertifikate (Spec 3.2): Der Worker erneuert Gateway- und
-- Manifest-Zertifikat selbst und meldet hier, wie lange sie gelten. Die Zwischen-CA
-- erneuert die IT von Hand; ihr Ablaufdatum steht hier für die Warnung.
CREATE TABLE server_zertifikate (
  art          text PRIMARY KEY CHECK (art IN ('gateway', 'manifest', 'zwischen')),
  gueltig_bis  timestamptz,
  erneuert_am  timestamptz,
  geprueft_am  timestamptz NOT NULL DEFAULT now(),
  fehler       text CHECK (fehler IS NULL OR length(fehler) <= 500)
);

GRANT SELECT ON server_zertifikate TO signage_rw;

-- Nur über diese Funktion schreibt der Worker; jede Erneuerung und jeder Fehler steht im
-- Protokoll (Spec 12.1).
CREATE FUNCTION server_zertifikat_melden(
  p_art text, p_gueltig_bis timestamptz, p_erneuert boolean, p_fehler text
) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
BEGIN
  INSERT INTO server_zertifikate AS z (art, gueltig_bis, erneuert_am, geprueft_am, fehler)
  VALUES (p_art, p_gueltig_bis, CASE WHEN p_erneuert THEN now() END, now(), left(p_fehler, 500))
  ON CONFLICT (art) DO UPDATE
    SET gueltig_bis = COALESCE(EXCLUDED.gueltig_bis, z.gueltig_bis),
        erneuert_am = COALESCE(EXCLUDED.erneuert_am, z.erneuert_am),
        geprueft_am = now(),
        fehler = EXCLUDED.fehler;
  IF p_erneuert THEN
    INSERT INTO audit_log (modul, aktion, objekt, ergebnis, details)
    VALUES ('verwaltung', 'zertifikat_erneuert', p_art, 'ok',
            jsonb_build_object('gueltig_bis', p_gueltig_bis));
  ELSIF p_fehler IS NOT NULL THEN
    INSERT INTO audit_log (modul, aktion, objekt, ergebnis, details)
    VALUES ('verwaltung', 'zertifikat_erneuert', p_art, 'fehler',
            jsonb_build_object('fehler', left(p_fehler, 200)));
  END IF;
END
$$;

REVOKE ALL ON FUNCTION server_zertifikat_melden(text, timestamptz, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION server_zertifikat_melden(text, timestamptz, boolean, text)
  TO signage_jobs;

-- Down Migration

DROP FUNCTION IF EXISTS server_zertifikat_melden(text, timestamptz, boolean, text);
DROP TABLE IF EXISTS server_zertifikate;
