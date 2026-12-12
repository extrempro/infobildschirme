-- Up Migration

-- Wegweiser (ab 0.57.0, Entscheidung 12/2026): Ebenen eines Hauses mit Symbolen links, in der
-- Mitte und rechts. Ausgewählte Bildschirme zeigen ihn dauerhaft statt der Playlists. Symbole
-- lassen sich von Hand schalten (gilt bis zum Zurückschalten), nach Regeln (Uhrzeit oder rund
-- um Vorstellungen) und je Bildschirm abweichend.
CREATE TABLE wegweiser (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nummer        integer GENERATED ALWAYS AS IDENTITY UNIQUE,
  bereich_id    uuid NOT NULL REFERENCES bereiche (id),
  name          text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  kopf_links    text CHECK (length(kopf_links) BETWEEN 1 AND 80),
  kopf_rechts   text CHECK (length(kopf_rechts) BETWEEN 1 AND 80),
  erstellt_von  uuid,
  erstellt_am   timestamptz NOT NULL DEFAULT now(),
  geaendert_am  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, bereich_id)
);

CREATE TABLE wegweiser_ebenen (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wegweiser_id  uuid NOT NULL,
  bereich_id    uuid NOT NULL,
  position      integer NOT NULL CHECK (position BETWEEN 0 AND 11),
  titel         text NOT NULL CHECK (length(titel) BETWEEN 1 AND 60),
  titel_en      text CHECK (length(titel_en) BETWEEN 1 AND 60),
  UNIQUE (id, bereich_id),
  CONSTRAINT wegweiser_ebenen_position_key UNIQUE (wegweiser_id, position) DEFERRABLE INITIALLY IMMEDIATE,
  FOREIGN KEY (wegweiser_id, bereich_id) REFERENCES wegweiser (id, bereich_id) ON DELETE CASCADE
);

CREATE TABLE wegweiser_symbole (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ebene_id      uuid NOT NULL,
  bereich_id    uuid NOT NULL,
  seite         text NOT NULL CHECK (seite IN ('links', 'mitte', 'rechts')),
  art           text NOT NULL CHECK (art IN ('garderobe', 'gastronomie', 'bar', 'information', 'wc', 'aufzug')),
  -- von Hand: true an, false aus, NULL = nach Regeln (ohne Regeln an)
  hand          boolean,
  geschaltet_am timestamptz,
  UNIQUE (id, bereich_id),
  UNIQUE (ebene_id, seite, art),
  FOREIGN KEY (ebene_id, bereich_id) REFERENCES wegweiser_ebenen (id, bereich_id) ON DELETE CASCADE
);

CREATE TABLE wegweiser_regeln (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  symbol_id      uuid NOT NULL,
  bereich_id     uuid NOT NULL,
  art            text NOT NULL CHECK (art IN ('zeit', 'vorstellung')),
  tage           smallint[] CHECK (tage <@ ARRAY[1, 2, 3, 4, 5, 6, 7]::smallint[]),
  von            text CHECK (von ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  bis            text CHECK (bis ~ '^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$'),
  spielstaette   text CHECK (length(spielstaette) BETWEEN 1 AND 200),
  vorlauf_min    integer CHECK (vorlauf_min BETWEEN 0 AND 600),
  nachlauf_min   integer CHECK (nachlauf_min BETWEEN 0 AND 600),
  CHECK (art <> 'zeit' OR (cardinality(tage) > 0 AND von IS NOT NULL AND bis IS NOT NULL)),
  CHECK (art <> 'vorstellung' OR (vorlauf_min IS NOT NULL AND nachlauf_min IS NOT NULL)),
  FOREIGN KEY (symbol_id, bereich_id) REFERENCES wegweiser_symbole (id, bereich_id) ON DELETE CASCADE
);
CREATE INDEX wegweiser_regeln_symbol_idx ON wegweiser_regeln (symbol_id);

-- Abweichung je Bildschirm: dieses Symbol hier an oder aus, unabhängig vom Rest.
CREATE TABLE wegweiser_abweichungen (
  symbol_id      uuid NOT NULL,
  bildschirm_id  uuid NOT NULL REFERENCES bildschirme (id) ON DELETE CASCADE,
  bereich_id     uuid NOT NULL,
  an             boolean NOT NULL,
  PRIMARY KEY (symbol_id, bildschirm_id),
  FOREIGN KEY (symbol_id, bereich_id) REFERENCES wegweiser_symbole (id, bereich_id) ON DELETE CASCADE
);
CREATE INDEX wegweiser_abweichungen_bildschirm_idx ON wegweiser_abweichungen (bildschirm_id);

-- Bildschirm zeigt dauerhaft diesen Wegweiser (gleicher Bereich); ein benutzter Wegweiser lässt
-- sich nicht löschen.
ALTER TABLE bildschirme ADD COLUMN wegweiser_id uuid;
ALTER TABLE bildschirme ADD CONSTRAINT bildschirme_wegweiser_fk
  FOREIGN KEY (wegweiser_id, bereich_id) REFERENCES wegweiser (id, bereich_id);
CREATE INDEX bildschirme_wegweiser_idx ON bildschirme (wegweiser_id);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['wegweiser', 'wegweiser_ebenen', 'wegweiser_symbole', 'wegweiser_regeln', 'wegweiser_abweichungen'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I FOR ALL TO signage_rw USING (bereich_id = ANY (app_bereiche())) WITH CHECK (bereich_id = ANY (app_bereiche()))', t || '_bereich', t);
    EXECUTE format('CREATE POLICY %I ON %I FOR SELECT TO signage_jobs USING (true)', t || '_worker', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO signage_rw', t);
    EXECUTE format('GRANT SELECT ON %I TO signage_jobs', t);
    -- jede Änderung betrifft die Manifeste der Bildschirme mit diesem Wegweiser
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH STATEMENT EXECUTE FUNCTION inhalte_melden()', t || '_geaendert', t);
  END LOOP;
END $$;

DROP TRIGGER bildschirme_geaendert ON bildschirme;
CREATE TRIGGER bildschirme_geaendert AFTER INSERT OR UPDATE OF gruppe_id, name, ausrichtung, drehung, aufloesung, ausgemustert_am, update_ring, wegweiser_id
  ON bildschirme FOR EACH STATEMENT EXECUTE FUNCTION inhalte_melden();

-- Down Migration

DROP TRIGGER bildschirme_geaendert ON bildschirme;
CREATE TRIGGER bildschirme_geaendert AFTER INSERT OR UPDATE OF gruppe_id, name, ausrichtung, drehung, aufloesung, ausgemustert_am, update_ring
  ON bildschirme FOR EACH STATEMENT EXECUTE FUNCTION inhalte_melden();
ALTER TABLE bildschirme DROP CONSTRAINT IF EXISTS bildschirme_wegweiser_fk;
ALTER TABLE bildschirme DROP COLUMN IF EXISTS wegweiser_id;
DROP TABLE IF EXISTS wegweiser_abweichungen, wegweiser_regeln, wegweiser_symbole, wegweiser_ebenen, wegweiser;
