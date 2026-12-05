-- Up Migration

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'signage_gateway') THEN
    CREATE ROLE signage_gateway NOLOGIN;
  END IF;
END
$$;
GRANT USAGE ON SCHEMA public TO signage_gateway;

-- Standorte im Kontext (Rolle „Bildschirme pflegen“ gilt je Standort, Spec 4.2).
CREATE FUNCTION app_standorte() RETURNS uuid[]
  LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT coalesce(nullif(current_setting('app.standorte', true), '')::uuid[], '{}'::uuid[]) $$;
GRANT EXECUTE ON FUNCTION app_standorte() TO signage_rw;

-- Gruppe und Bildschirm müssen im selben Bereich liegen (zusammengesetzter Fremdschlüssel).
ALTER TABLE gruppen ADD CONSTRAINT gruppen_id_bereich_key UNIQUE (id, bereich_id);

CREATE TABLE bildschirme (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- sichtbares Kürzel S-01, S-02 …
  nummer             integer GENERATED ALWAYS AS IDENTITY UNIQUE,
  bereich_id         uuid NOT NULL REFERENCES bereiche (id),
  gruppe_id          uuid NOT NULL,
  standort_id        uuid NOT NULL REFERENCES standorte (id),
  name               text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  ausrichtung        text NOT NULL CHECK (ausrichtung IN ('quer', 'hoch')),
  aufloesung         text NOT NULL DEFAULT '1920x1080' CHECK (aufloesung ~ '^[0-9]{3,4}x[0-9]{3,4}$'),
  ring               smallint NOT NULL DEFAULT 2 CHECK (ring BETWEEN 0 AND 2),
  letzter_heartbeat  timestamptz,
  messwerte          jsonb NOT NULL DEFAULT '{}',
  erstellt_am        timestamptz NOT NULL DEFAULT now(),
  ausgemustert_am    timestamptz,
  FOREIGN KEY (gruppe_id, bereich_id) REFERENCES gruppen (id, bereich_id)
);
CREATE INDEX bildschirme_bereich_idx ON bildschirme (bereich_id);
CREATE INDEX bildschirme_standort_idx ON bildschirme (standort_id);
CREATE INDEX bildschirme_gruppe_idx ON bildschirme (gruppe_id);

-- Player = Gerät mit Zertifikat. Ein Bildschirm hat höchstens einen aktiven Player;
-- frühere (gesperrt, ersetzt) bleiben für den Verlauf erhalten.
CREATE TABLE player (
  id                        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bildschirm_id             uuid NOT NULL REFERENCES bildschirme (id) ON DELETE CASCADE,
  -- SHA-256 des Endorsement-Schlüssels im TPM (hex)
  geraetekennung            text NOT NULL CHECK (geraetekennung ~ '^[0-9a-f]{64}$'),
  zertifikat_seriennummer   text NOT NULL UNIQUE CHECK (zertifikat_seriennummer ~ '^[0-9a-f]{2,64}$'),
  zertifikat_fingerabdruck  bytea NOT NULL UNIQUE CHECK (length(zertifikat_fingerabdruck) = 32),
  zertifikat_gueltig_bis    timestamptz NOT NULL,
  zertifikat_erneuert_am    timestamptz,
  gekoppelt_am              timestamptz NOT NULL DEFAULT now(),
  version                   text CHECK (length(version) <= 40),
  image                     text CHECK (length(image) <= 80),
  gesperrt_am               timestamptz,
  ersetzt_am                timestamptz
);
CREATE UNIQUE INDEX player_aktiv_idx ON player (bildschirm_id)
  WHERE gesperrt_am IS NULL AND ersetzt_am IS NULL;

-- Sperrliste: das Gateway prüft sie bei jeder Verbindung (Spec 3.2).
CREATE TABLE zertifikat_sperren (
  fingerabdruck  bytea PRIMARY KEY CHECK (length(fingerabdruck) = 32),
  seriennummer   text NOT NULL,
  player_id      uuid REFERENCES player (id) ON DELETE SET NULL,
  grund          text NOT NULL CHECK (grund IN ('gesperrt', 'ersetzt', 'getauscht')),
  gesperrt_am    timestamptz NOT NULL DEFAULT now()
);

-- Kopplungen (Spec 6.1). art für die Erstkopplung; „erneut“ und „tausch“ folgen in Etappe 3.
CREATE TABLE kopplungen (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  art             text NOT NULL DEFAULT 'neu' CHECK (art IN ('neu', 'erneut', 'tausch')),
  -- HMAC-SHA256 des Codes mit dem App-Schlüssel (der Code hat nur 6 Zeichen)
  code_hash       bytea NOT NULL CHECK (length(code_hash) = 32),
  -- SHA-256 des Abhol-Tokens, mit dem der Agent das Zertifikat abholt
  abhol_hash      bytea NOT NULL UNIQUE CHECK (length(abhol_hash) = 32),
  csr             text NOT NULL CHECK (length(csr) BETWEEN 100 AND 8000),
  geraetekennung  text NOT NULL CHECK (geraetekennung ~ '^[0-9a-f]{64}$'),
  netz            text,
  status          text NOT NULL DEFAULT 'wartend'
                    CHECK (status IN ('wartend', 'bestaetigt', 'abgeholt', 'abgelehnt')),
  versuche        integer NOT NULL DEFAULT 0 CHECK (versuche >= 0),
  laeuft_ab       timestamptz NOT NULL,
  bildschirm_id   uuid REFERENCES bildschirme (id) ON DELETE SET NULL,
  player_id       uuid REFERENCES player (id) ON DELETE SET NULL,
  zertifikat      text,
  erstellt_am     timestamptz NOT NULL DEFAULT now(),
  bestaetigt_am   timestamptz,
  bestaetigt_von  uuid
);
CREATE UNIQUE INDEX kopplungen_code_wartend_idx ON kopplungen (code_hash) WHERE status = 'wartend';

-- Befehle an Player (Spec 6.3). Jeder Befehl hat eine ID und ein Ergebnis.
CREATE TABLE befehle (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bildschirm_id  uuid NOT NULL REFERENCES bildschirme (id) ON DELETE CASCADE,
  art            text NOT NULL CHECK (art IN ('neu_laden', 'neu_starten', 'identifizieren')),
  status         text NOT NULL DEFAULT 'offen'
                   CHECK (status IN ('offen', 'gesendet', 'ok', 'fehler', 'nicht_zugestellt')),
  meldung        text CHECK (length(meldung) <= 300),
  erstellt_von   uuid,
  erstellt_am    timestamptz NOT NULL DEFAULT now(),
  gesendet_am    timestamptz,
  ergebnis_am    timestamptz
);
CREATE INDEX befehle_bildschirm_idx ON befehle (bildschirm_id, erstellt_am DESC);

-- Benachrichtigungen an das Gateway
CREATE FUNCTION befehle_melden() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('signage_befehle', NEW.id::text);
  RETURN NEW;
END
$$;
CREATE TRIGGER befehle_neu AFTER INSERT ON befehle FOR EACH ROW EXECUTE FUNCTION befehle_melden();

CREATE FUNCTION player_sperre_melden() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.gesperrt_am IS NOT NULL AND OLD.gesperrt_am IS NULL)
     OR (NEW.ersetzt_am IS NOT NULL AND OLD.ersetzt_am IS NULL) THEN
    PERFORM pg_notify('signage_sperren', NEW.id::text);
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER player_gesperrt AFTER UPDATE ON player FOR EACH ROW EXECUTE FUNCTION player_sperre_melden();

-- Rechte der Anwendung
GRANT SELECT, INSERT, UPDATE ON bildschirme, player, kopplungen TO signage_rw;
GRANT SELECT, INSERT ON zertifikat_sperren TO signage_rw;
GRANT SELECT, INSERT, UPDATE ON befehle TO signage_rw;

-- Row Level Security
ALTER TABLE bildschirme ENABLE ROW LEVEL SECURITY;
CREATE POLICY bildschirme_sicht ON bildschirme FOR SELECT
  USING (bereich_id = ANY (app_bereiche()) OR standort_id = ANY (app_standorte()));
CREATE POLICY bildschirme_anlegen ON bildschirme FOR INSERT
  WITH CHECK (app_voll() AND bereich_id = ANY (app_bereiche()));
CREATE POLICY bildschirme_aendern ON bildschirme FOR UPDATE
  USING (app_voll() AND bereich_id = ANY (app_bereiche()))
  WITH CHECK (app_voll() AND bereich_id = ANY (app_bereiche()));

-- Gruppen auch für „Bildschirme pflegen“ sichtbar, soweit Bildschirme ihres Standorts darin sind.
DROP POLICY gruppen_bereich ON gruppen;
CREATE POLICY gruppen_sicht ON gruppen FOR SELECT
  USING (bereich_id = ANY (app_bereiche())
         OR id IN (SELECT b.gruppe_id FROM bildschirme b WHERE b.standort_id = ANY (app_standorte())));
CREATE POLICY gruppen_aendern ON gruppen FOR ALL
  USING (bereich_id = ANY (app_bereiche()))
  WITH CHECK (bereich_id = ANY (app_bereiche()));

ALTER TABLE player ENABLE ROW LEVEL SECURITY;
CREATE POLICY player_sicht ON player FOR SELECT
  USING (EXISTS (SELECT 1 FROM bildschirme b WHERE b.id = player.bildschirm_id));
CREATE POLICY player_aendern ON player FOR ALL
  USING (app_voll()) WITH CHECK (app_voll());

ALTER TABLE zertifikat_sperren ENABLE ROW LEVEL SECURITY;
CREATE POLICY sperren_verwaltung ON zertifikat_sperren FOR ALL
  USING (app_voll()) WITH CHECK (app_voll());

ALTER TABLE kopplungen ENABLE ROW LEVEL SECURITY;
CREATE POLICY kopplungen_verwaltung ON kopplungen FOR ALL
  USING (app_voll()) WITH CHECK (app_voll());

ALTER TABLE befehle ENABLE ROW LEVEL SECURITY;
CREATE POLICY befehle_sicht ON befehle FOR SELECT
  USING (EXISTS (SELECT 1 FROM bildschirme b WHERE b.id = befehle.bildschirm_id));
CREATE POLICY befehle_anlegen ON befehle FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM bildschirme b WHERE b.id = befehle.bildschirm_id));

-- Kopplungs-Endpunkt (ohne Anmeldung, nur der Agent): Anfrage speichern und Zertifikat abholen.
CREATE FUNCTION kopplung_anfragen(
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

CREATE FUNCTION kopplung_abholen(p_abhol_hash bytea)
  RETURNS TABLE (status text, zertifikat text, abgelaufen boolean)
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
DECLARE
  k kopplungen%ROWTYPE;
BEGIN
  SELECT * INTO k FROM kopplungen WHERE abhol_hash = p_abhol_hash FOR UPDATE;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  IF k.status = 'bestaetigt' THEN
    UPDATE kopplungen SET status = 'abgeholt' WHERE id = k.id;
    RETURN QUERY SELECT 'bestaetigt'::text, k.zertifikat, false;
  ELSE
    RETURN QUERY SELECT k.status, NULL::text, (k.status = 'wartend' AND k.laeuft_ab <= now());
  END IF;
END
$$;

REVOKE ALL ON FUNCTION kopplung_anfragen(bytea, bytea, text, text, text, integer), kopplung_abholen(bytea)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION kopplung_anfragen(bytea, bytea, text, text, text, integer), kopplung_abholen(bytea)
  TO signage_rw;

-- Gateway: nur diese Funktionen, kein direkter Tabellenzugriff.
CREATE FUNCTION gateway_verbinden(p_fingerabdruck bytea)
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

CREATE FUNCTION gateway_heartbeat(p_player uuid, p_messwerte jsonb) RETURNS boolean
  LANGUAGE sql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    UPDATE bildschirme b SET letzter_heartbeat = now(), messwerte = coalesce(p_messwerte, '{}')
      FROM player p
     WHERE p.id = p_player AND b.id = p.bildschirm_id
       AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL
    RETURNING true
  $$;

-- Holt einen neuen Befehl für die Zustellung und markiert ihn als gesendet.
CREATE FUNCTION gateway_befehl_holen(p_befehl uuid)
  RETURNS TABLE (befehl_id uuid, player_id uuid, art text)
  LANGUAGE sql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    UPDATE befehle c SET status = 'gesendet', gesendet_am = now()
      FROM player p
     WHERE c.id = p_befehl AND c.status = 'offen'
       AND p.bildschirm_id = c.bildschirm_id AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL
    RETURNING c.id, p.id, c.art
  $$;

CREATE FUNCTION gateway_befehl_ergebnis(p_befehl uuid, p_player uuid, p_status text, p_meldung text)
  RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
DECLARE
  c befehle%ROWTYPE;
  b_bereich uuid;
BEGIN
  IF p_status NOT IN ('ok', 'fehler', 'nicht_zugestellt') THEN
    RAISE EXCEPTION 'Ungültiger Status' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  UPDATE befehle x SET status = p_status, meldung = left(p_meldung, 300), ergebnis_am = now()
    FROM player p
   WHERE x.id = p_befehl AND x.status IN ('offen', 'gesendet')
     AND p.id = p_player AND p.bildschirm_id = x.bildschirm_id
  RETURNING x.* INTO c;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  SELECT bereich_id INTO b_bereich FROM bildschirme WHERE id = c.bildschirm_id;
  INSERT INTO audit_log (bereich_id, modul, aktion, objekt, ergebnis, details)
  VALUES (b_bereich, 'bildschirme', 'befehl_ergebnis', c.bildschirm_id::text,
          CASE p_status WHEN 'ok' THEN 'ok' ELSE 'fehler' END,
          jsonb_build_object('befehl', c.id, 'art', c.art, 'status', p_status, 'meldung', left(p_meldung, 300)));
  RETURN true;
END
$$;

-- Befehl, dessen Bildschirm gerade nicht verbunden ist.
CREATE FUNCTION gateway_befehl_nicht_zugestellt(p_befehl uuid) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
DECLARE
  c befehle%ROWTYPE;
  b_bereich uuid;
BEGIN
  UPDATE befehle SET status = 'nicht_zugestellt', ergebnis_am = now(),
                     meldung = 'Bildschirm nicht verbunden'
   WHERE id = p_befehl AND status IN ('offen', 'gesendet')
  RETURNING * INTO c;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  SELECT bereich_id INTO b_bereich FROM bildschirme WHERE id = c.bildschirm_id;
  INSERT INTO audit_log (bereich_id, modul, aktion, objekt, ergebnis, details)
  VALUES (b_bereich, 'bildschirme', 'befehl_ergebnis', c.bildschirm_id::text, 'fehler',
          jsonb_build_object('befehl', c.id, 'art', c.art, 'status', 'nicht_zugestellt'));
  RETURN true;
END
$$;

REVOKE ALL ON FUNCTION gateway_verbinden(bytea), gateway_hallo(uuid, text, text),
  gateway_heartbeat(uuid, jsonb), gateway_befehl_holen(uuid),
  gateway_befehl_ergebnis(uuid, uuid, text, text), gateway_befehl_nicht_zugestellt(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION gateway_verbinden(bytea), gateway_hallo(uuid, text, text),
  gateway_heartbeat(uuid, jsonb), gateway_befehl_holen(uuid),
  gateway_befehl_ergebnis(uuid, uuid, text, text), gateway_befehl_nicht_zugestellt(uuid) TO signage_gateway;

-- Down Migration

DROP FUNCTION IF EXISTS gateway_befehl_nicht_zugestellt(uuid), gateway_befehl_ergebnis(uuid, uuid, text, text),
  gateway_befehl_holen(uuid), gateway_heartbeat(uuid, jsonb), gateway_hallo(uuid, text, text),
  gateway_verbinden(bytea), kopplung_abholen(bytea),
  kopplung_anfragen(bytea, bytea, text, text, text, integer);
DROP TABLE IF EXISTS befehle, kopplungen, zertifikat_sperren, player, bildschirme;
DROP FUNCTION IF EXISTS player_sperre_melden(), befehle_melden(), app_standorte();
DROP POLICY IF EXISTS gruppen_sicht ON gruppen;
DROP POLICY IF EXISTS gruppen_aendern ON gruppen;
CREATE POLICY gruppen_bereich ON gruppen FOR ALL
  USING (bereich_id = ANY (app_bereiche()))
  WITH CHECK (bereich_id = ANY (app_bereiche()));
ALTER TABLE gruppen DROP CONSTRAINT IF EXISTS gruppen_id_bereich_key;
