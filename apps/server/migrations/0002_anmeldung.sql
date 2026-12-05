-- Up Migration

-- Lokale Konten: Passwort (Argon2id, PHC-Format) und Sperre nach Fehlversuchen beim zweiten Faktor.
ALTER TABLE benutzer
  ADD COLUMN passwort_hash text,
  ADD COLUMN fehlversuche integer NOT NULL DEFAULT 0 CHECK (fehlversuche >= 0),
  ADD COLUMN gesperrt_bis timestamptz,
  -- Gruppen aus der letzten SSO-Anmeldung: Änderungen an der Zuordnung wirken damit sofort.
  ADD COLUMN idp_gruppen text[] NOT NULL DEFAULT '{}',
  ADD CONSTRAINT benutzer_lokal_email CHECK (art <> 'lokal' OR email IS NOT NULL),
  ADD CONSTRAINT benutzer_passwort_nur_lokal CHECK (art = 'lokal' OR passwort_hash IS NULL);

-- E-Mail eindeutig nur für lokale Konten (sie ist dort der Anmeldename). Bei Firmenkonten
-- ist die Kennung oidc_sub maßgeblich; dieselbe Adresse darf dort vorkommen.
DROP INDEX benutzer_email_idx;
CREATE UNIQUE INDEX benutzer_email_lokal_idx ON benutzer (email) WHERE art = 'lokal';

-- Passkeys (WebAuthn). id = Credential-ID (base64url).
CREATE TABLE passkeys (
  id               text PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9_-]+$' AND length(id) BETWEEN 16 AND 1366),
  benutzer_id      uuid NOT NULL REFERENCES benutzer (id) ON DELETE CASCADE,
  public_key       bytea NOT NULL,
  zaehler          bigint NOT NULL DEFAULT 0 CHECK (zaehler >= 0),
  transports       text[] NOT NULL DEFAULT '{}',
  name             text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  erstellt_am      timestamptz NOT NULL DEFAULT now(),
  zuletzt_benutzt  timestamptz
);
CREATE INDEX passkeys_benutzer_idx ON passkeys (benutzer_id);

-- TOTP: Geheimnis mit dem App-Schlüssel verschlüsselt (AES-256-GCM: IV | Tag | Daten).
-- letzter_schritt verhindert, dass ein Code zweimal gilt.
CREATE TABLE totp (
  benutzer_id      uuid PRIMARY KEY REFERENCES benutzer (id) ON DELETE CASCADE,
  geheimnis        bytea NOT NULL CHECK (length(geheimnis) > 28),
  letzter_schritt  bigint NOT NULL DEFAULT 0,
  erstellt_am      timestamptz NOT NULL DEFAULT now()
);

-- Einladungen und Zurücksetzen: Link mit Zufallstoken, gespeichert nur als SHA-256.
CREATE TABLE einladungen (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash     bytea NOT NULL UNIQUE CHECK (length(token_hash) = 32),
  benutzer_id    uuid NOT NULL REFERENCES benutzer (id) ON DELETE CASCADE,
  art            text NOT NULL CHECK (art IN ('neu', 'zuruecksetzen')),
  erstellt_von   uuid,
  erstellt_am    timestamptz NOT NULL DEFAULT now(),
  laeuft_ab      timestamptz NOT NULL,
  angenommen_am  timestamptz,
  widerrufen_am  timestamptz
);
CREATE INDEX einladungen_benutzer_idx ON einladungen (benutzer_id);

-- Zuordnung Gruppe des Identity Providers → Rolle und Geltung (Spec 4.2, 5.1).
CREATE TABLE sso_gruppen (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gruppe        text NOT NULL CHECK (length(gruppe) BETWEEN 1 AND 200),
  rolle         text NOT NULL CHECK (rolle IN
                  ('verwaltung', 'bildschirme_pflegen', 'redaktion', 'notfall', 'lokale_redaktion')),
  bereich_id    uuid REFERENCES bereiche (id),
  standort_id   uuid REFERENCES standorte (id),
  erstellt_von  uuid,
  erstellt_am   timestamptz NOT NULL DEFAULT now(),
  CHECK (rolle <> 'lokale_redaktion'),
  CHECK (CASE rolle
           WHEN 'verwaltung' THEN bereich_id IS NULL AND standort_id IS NULL
           WHEN 'bildschirme_pflegen' THEN bereich_id IS NULL AND standort_id IS NOT NULL
           ELSE bereich_id IS NOT NULL AND standort_id IS NULL
         END)
);
CREATE UNIQUE INDEX sso_gruppen_eindeutig_idx ON sso_gruppen
  (gruppe, rolle, coalesce(bereich_id, '00000000-0000-0000-0000-000000000000'::uuid),
   coalesce(standort_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- Laufende Anmeldevorgänge (SSO: state/nonce/PKCE; zweiter Faktor; Einladung).
-- Erreichbar nur über ein HttpOnly-Cookie mit Zufallstoken, gespeichert als SHA-256.
CREATE TABLE anmeldevorgaenge (
  token_hash   bytea PRIMARY KEY CHECK (length(token_hash) = 32),
  art          text NOT NULL CHECK (art IN ('sso', 'zweiter_faktor', 'einladung', 'konto')),
  benutzer_id  uuid REFERENCES benutzer (id) ON DELETE CASCADE,
  daten        jsonb NOT NULL DEFAULT '{}',
  erstellt_am  timestamptz NOT NULL DEFAULT now(),
  laeuft_ab    timestamptz NOT NULL
);
CREATE INDEX anmeldevorgaenge_ablauf_idx ON anmeldevorgaenge (laeuft_ab);

ALTER TABLE sitzungen
  ADD COLUMN art text NOT NULL DEFAULT 'sso' CHECK (art IN ('sso', 'lokal')),
  ADD COLUMN bereich_auswahl uuid REFERENCES bereiche (id) ON DELETE SET NULL;
ALTER TABLE sitzungen ALTER COLUMN art DROP DEFAULT;

-- Rechte der Anwendung
GRANT SELECT, INSERT, UPDATE, DELETE ON passkeys, totp, einladungen, anmeldevorgaenge, sso_gruppen
  TO signage_rw;

-- sso_gruppen hat einen Bereichsbezug, ist aber Konfiguration der Verwaltung: nur volle Sicht.
ALTER TABLE sso_gruppen ENABLE ROW LEVEL SECURITY;
CREATE POLICY sso_gruppen_verwaltung ON sso_gruppen FOR ALL
  USING (app_voll())
  WITH CHECK (app_voll());

-- Bereiche für den Aufbau des Kontexts (vor dem Kontext nicht sichtbar).
CREATE FUNCTION bereiche_liste() RETURNS TABLE (id uuid, kuerzel text, name text)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$ SELECT b.id, b.kuerzel, b.name FROM bereiche b ORDER BY b.erstellt_am, b.kuerzel $$;

-- Rollen einer Person, gelesen bei jeder Anfrage (Änderungen wirken sofort, Spec 4.2).
CREATE FUNCTION benutzer_rollen(p_benutzer uuid)
  RETURNS TABLE (rolle text, bereich_id uuid, standort_id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    SELECT r.rolle, r.bereich_id, r.standort_id
    FROM rollen_zuweisungen r
    JOIN benutzer b ON b.id = r.benutzer_id
    WHERE r.benutzer_id = p_benutzer AND b.aktiv
    ORDER BY r.rolle, r.bereich_id, r.standort_id
  $$;

-- Gleicht die Rollen aus Gruppen bei der SSO-Anmeldung ab. Nur Zuweisungen mit
-- quelle = 'sso' werden ersetzt. Gibt vorher/nachher für das Protokoll zurück.
-- p_verwaltung_gruppe: Gruppe aus der Einrichtung (Umgebung), die immer „Verwaltung“ ergibt.
CREATE FUNCTION sso_rollen_abgleichen(p_benutzer uuid, p_gruppen text[], p_verwaltung_gruppe text)
  RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
DECLARE
  vorher jsonb;
  nachher jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM benutzer WHERE id = p_benutzer AND art = 'sso') THEN
    RAISE EXCEPTION 'Kein SSO-Konto' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object('rolle', rolle, 'bereich_id', bereich_id,
           'standort_id', standort_id) ORDER BY rolle, bereich_id, standort_id), '[]')
    INTO vorher FROM rollen_zuweisungen WHERE benutzer_id = p_benutzer AND quelle = 'sso';

  DELETE FROM rollen_zuweisungen WHERE benutzer_id = p_benutzer AND quelle = 'sso';

  INSERT INTO rollen_zuweisungen (benutzer_id, rolle, bereich_id, standort_id, quelle)
  SELECT DISTINCT p_benutzer, g.rolle, g.bereich_id, g.standort_id, 'sso'
  FROM sso_gruppen g
  WHERE g.gruppe = ANY (coalesce(p_gruppen, '{}'))
  ON CONFLICT DO NOTHING;

  IF p_verwaltung_gruppe IS NOT NULL AND p_verwaltung_gruppe <> ''
     AND p_verwaltung_gruppe = ANY (coalesce(p_gruppen, '{}')) THEN
    INSERT INTO rollen_zuweisungen (benutzer_id, rolle, quelle)
    VALUES (p_benutzer, 'verwaltung', 'sso')
    ON CONFLICT DO NOTHING;
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object('rolle', rolle, 'bereich_id', bereich_id,
           'standort_id', standort_id) ORDER BY rolle, bereich_id, standort_id), '[]')
    INTO nachher FROM rollen_zuweisungen WHERE benutzer_id = p_benutzer AND quelle = 'sso';

  RETURN jsonb_build_object('vorher', vorher, 'nachher', nachher);
END
$$;

REVOKE ALL ON FUNCTION bereiche_liste(), benutzer_rollen(uuid), sso_rollen_abgleichen(uuid, text[], text)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION bereiche_liste(), benutzer_rollen(uuid), sso_rollen_abgleichen(uuid, text[], text)
  TO signage_rw;

-- Down Migration

DROP FUNCTION IF EXISTS sso_rollen_abgleichen(uuid, text[], text), benutzer_rollen(uuid), bereiche_liste();
ALTER TABLE sitzungen DROP COLUMN IF EXISTS bereich_auswahl, DROP COLUMN IF EXISTS art;
DROP TABLE IF EXISTS anmeldevorgaenge, sso_gruppen, einladungen, totp, passkeys;
DROP INDEX IF EXISTS benutzer_email_lokal_idx;
CREATE UNIQUE INDEX benutzer_email_idx ON benutzer (email) WHERE email IS NOT NULL;
ALTER TABLE benutzer
  DROP CONSTRAINT IF EXISTS benutzer_passwort_nur_lokal,
  DROP CONSTRAINT IF EXISTS benutzer_lokal_email,
  DROP COLUMN IF EXISTS gesperrt_bis,
  DROP COLUMN IF EXISTS idp_gruppen,
  DROP COLUMN IF EXISTS fehlversuche,
  DROP COLUMN IF EXISTS passwort_hash;
