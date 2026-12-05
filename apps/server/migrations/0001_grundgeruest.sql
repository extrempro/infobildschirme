-- Up Migration

-- Rollen ohne Anmeldung. Die Konten, mit denen sich Server und Worker anmelden,
-- werden bei der Einrichtung angelegt und erhalten diese Rollen (deploy/db/init).
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'signage_rw') THEN
    CREATE ROLE signage_rw NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'signage_jobs') THEN
    CREATE ROLE signage_jobs NOLOGIN;
  END IF;
END
$$;

REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO signage_rw, signage_jobs;

-- Bereichskontext der aktuellen Transaktion (SET LOCAL über set_config(..., true)).
-- Ohne Kontext: leere Liste, also keine Zeilen.
CREATE FUNCTION app_bereiche() RETURNS uuid[]
  LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT coalesce(nullif(current_setting('app.bereiche', true), '')::uuid[], '{}'::uuid[]) $$;

-- Volle Sicht (Rolle Verwaltung/IT): sieht zusätzlich Einträge ohne Bereich.
CREATE FUNCTION app_voll() RETURNS boolean
  LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT coalesce(current_setting('app.voll', true), '') = 'on' $$;

GRANT EXECUTE ON FUNCTION app_bereiche(), app_voll() TO signage_rw, signage_jobs;

CREATE TABLE bereiche (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kuerzel     text NOT NULL UNIQUE CHECK (kuerzel ~ '^[a-z][a-z0-9-]{0,31}$'),
  name        text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  erstellt_am timestamptz NOT NULL DEFAULT now()
);

INSERT INTO bereiche (kuerzel, name) VALUES
  ('oeffentlich', 'Öffentlich'),
  ('intern', 'Intern'),
  ('c', 'Bereich C');

CREATE TABLE standorte (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kuerzel     text NOT NULL UNIQUE CHECK (kuerzel ~ '^[a-z0-9][a-z0-9-]{0,31}$'),
  name        text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  erstellt_am timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE gruppen (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bereich_id            uuid NOT NULL REFERENCES bereiche (id),
  name                  text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  -- Abschaltzeit (Europe/Berlin); beide leer = keine Abschaltzeit
  abschalt_von          time,
  abschalt_bis          time,
  abschalt_wochenende   boolean NOT NULL DEFAULT false,
  abschalt_verlaengern  boolean NOT NULL DEFAULT false,
  erstellt_am           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (bereich_id, name),
  CHECK ((abschalt_von IS NULL) = (abschalt_bis IS NULL))
);
CREATE INDEX gruppen_bereich_idx ON gruppen (bereich_id);

CREATE TABLE benutzer (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  art                text NOT NULL CHECK (art IN ('sso', 'lokal')),
  anzeigename        text NOT NULL CHECK (length(anzeigename) BETWEEN 1 AND 120),
  email              text CHECK (email IS NULL OR email = lower(email)),
  oidc_sub           text,
  aktiv              boolean NOT NULL DEFAULT true,
  erstellt_am        timestamptz NOT NULL DEFAULT now(),
  letzte_anmeldung   timestamptz,
  CHECK ((art = 'sso') = (oidc_sub IS NOT NULL))
);
CREATE UNIQUE INDEX benutzer_email_idx ON benutzer (email) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX benutzer_oidc_sub_idx ON benutzer (oidc_sub) WHERE oidc_sub IS NOT NULL;

-- Rollen nach Spec 4.2: Verwaltung gilt für alle Bereiche, „Bildschirme pflegen“
-- je Standort, alle anderen je Bereich.
CREATE TABLE rollen_zuweisungen (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  benutzer_id  uuid NOT NULL REFERENCES benutzer (id) ON DELETE CASCADE,
  rolle        text NOT NULL CHECK (rolle IN
                 ('verwaltung', 'bildschirme_pflegen', 'redaktion', 'notfall', 'lokale_redaktion')),
  bereich_id   uuid REFERENCES bereiche (id),
  standort_id  uuid REFERENCES standorte (id),
  quelle       text NOT NULL CHECK (quelle IN ('sso', 'einladung', 'manuell')),
  erstellt_am  timestamptz NOT NULL DEFAULT now(),
  CHECK (CASE rolle
           WHEN 'verwaltung' THEN bereich_id IS NULL AND standort_id IS NULL
           WHEN 'bildschirme_pflegen' THEN bereich_id IS NULL AND standort_id IS NOT NULL
           ELSE bereich_id IS NOT NULL AND standort_id IS NULL
         END)
);
CREATE UNIQUE INDEX rollen_zuweisungen_eindeutig_idx ON rollen_zuweisungen
  (benutzer_id, rolle, coalesce(bereich_id, '00000000-0000-0000-0000-000000000000'::uuid),
   coalesce(standort_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- Sitzungen: gespeichert wird nur der SHA-256 des Tokens, nie das Token selbst.
CREATE TABLE sitzungen (
  token_hash          bytea PRIMARY KEY CHECK (length(token_hash) = 32),
  benutzer_id         uuid NOT NULL REFERENCES benutzer (id) ON DELETE CASCADE,
  erstellt_am         timestamptz NOT NULL DEFAULT now(),
  letzte_aktivitaet   timestamptz NOT NULL DEFAULT now(),
  laeuft_ab           timestamptz NOT NULL,
  ip_gekuerzt         text
);
CREATE INDEX sitzungen_benutzer_idx ON sitzungen (benutzer_id);
CREATE INDEX sitzungen_ablauf_idx ON sitzungen (laeuft_ab);

-- Protokoll (Spec 12.1): nur anhängen. Person ohne Fremdschlüssel, damit Einträge
-- erhalten bleiben, wenn ein Konto gelöscht wird.
CREATE TABLE audit_log (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  zeit         timestamptz NOT NULL DEFAULT now(),
  benutzer_id  uuid,
  anzeigename  text,
  bereich_id   uuid REFERENCES bereiche (id),
  modul        text NOT NULL CHECK (modul ~ '^[a-z][a-z0-9_.-]{0,39}$'),
  aktion       text NOT NULL CHECK (aktion ~ '^[a-z][a-z0-9_.-]{0,59}$'),
  objekt       text,
  ergebnis     text NOT NULL CHECK (ergebnis IN ('ok', 'fehler', 'abgelehnt')),
  details      jsonb,
  ip_gekuerzt  text
);
CREATE INDEX audit_log_zeit_idx ON audit_log (zeit);
CREATE INDEX audit_log_bereich_zeit_idx ON audit_log (bereich_id, zeit);

CREATE FUNCTION audit_log_schutz() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'Protokolleinträge dürfen nicht geändert werden'
      USING ERRCODE = 'insufficient_privilege';
  ELSIF TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'Das Protokoll darf nicht geleert werden'
      USING ERRCODE = 'insufficient_privilege';
  ELSIF TG_OP = 'DELETE' AND OLD.zeit > now() - interval '30 days' THEN
    RAISE EXCEPTION 'Protokolleinträge jünger als 30 Tage dürfen nicht gelöscht werden'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END
$$;

CREATE TRIGGER audit_log_kein_aendern BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_schutz();
CREATE TRIGGER audit_log_kein_leeren BEFORE TRUNCATE ON audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION audit_log_schutz();

CREATE TABLE einstellungen (
  schluessel     text PRIMARY KEY CHECK (schluessel ~ '^[a-z][a-z0-9_.]{0,79}$'),
  wert           jsonb NOT NULL,
  geaendert_am   timestamptz NOT NULL DEFAULT now(),
  geaendert_von  uuid
);

INSERT INTO einstellungen (schluessel, wert) VALUES ('protokoll.aufbewahrung_tage', '90');

-- Bereinigung des Protokolls: einziger Weg zum Löschen (Auftrag protokoll.bereinigen).
-- Läuft mit den Rechten des Eigentümers, prüft die Grenzen 30 bis 3650 Tage
-- und protokolliert sich selbst.
CREATE FUNCTION audit_log_bereinigen(p_tage integer) RETURNS bigint
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
DECLARE
  geloescht bigint;
BEGIN
  IF p_tage IS NULL OR p_tage < 30 OR p_tage > 3650 THEN
    RAISE EXCEPTION 'Aufbewahrung muss zwischen 30 und 3650 Tagen liegen'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  DELETE FROM audit_log WHERE zeit < now() - make_interval(days => p_tage);
  GET DIAGNOSTICS geloescht = ROW_COUNT;
  INSERT INTO audit_log (modul, aktion, ergebnis, details)
    VALUES ('protokoll', 'bereinigt', 'ok',
            jsonb_build_object('geloescht', geloescht, 'aufbewahrung_tage', p_tage));
  RETURN geloescht;
END
$$;
REVOKE ALL ON FUNCTION audit_log_bereinigen(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION audit_log_bereinigen(integer) TO signage_jobs;

-- Rechte der Anwendung. Kein UPDATE/DELETE auf audit_log.
GRANT SELECT ON bereiche TO signage_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON standorte, gruppen, benutzer, rollen_zuweisungen, sitzungen
  TO signage_rw;
GRANT SELECT, INSERT, UPDATE ON einstellungen TO signage_rw;
GRANT SELECT, INSERT ON audit_log TO signage_rw;

-- Row Level Security für alle Tabellen mit Bereichsbezug.
ALTER TABLE bereiche ENABLE ROW LEVEL SECURITY;
CREATE POLICY bereiche_sicht ON bereiche FOR SELECT
  USING (id = ANY (app_bereiche()));

ALTER TABLE gruppen ENABLE ROW LEVEL SECURITY;
CREATE POLICY gruppen_bereich ON gruppen FOR ALL
  USING (bereich_id = ANY (app_bereiche()))
  WITH CHECK (bereich_id = ANY (app_bereiche()));

ALTER TABLE rollen_zuweisungen ENABLE ROW LEVEL SECURITY;
CREATE POLICY rollen_sicht ON rollen_zuweisungen FOR SELECT
  USING (app_voll() OR bereich_id = ANY (app_bereiche()));
CREATE POLICY rollen_aendern ON rollen_zuweisungen FOR ALL
  USING (app_voll())
  WITH CHECK (app_voll());

ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY audit_sicht ON audit_log FOR SELECT
  USING (bereich_id = ANY (app_bereiche()) OR (bereich_id IS NULL AND app_voll()));
-- Einträge ohne Bereich (z. B. Anmeldung) dürfen immer geschrieben werden,
-- Einträge mit Bereich nur im eigenen Kontext.
CREATE POLICY audit_schreiben ON audit_log FOR INSERT
  WITH CHECK (bereich_id IS NULL OR bereich_id = ANY (app_bereiche()));

-- Down Migration

DROP TABLE IF EXISTS einstellungen, audit_log, sitzungen, rollen_zuweisungen, benutzer, gruppen,
  standorte, bereiche;
DROP FUNCTION IF EXISTS audit_log_bereinigen(integer), audit_log_schutz(), app_voll(), app_bereiche();
