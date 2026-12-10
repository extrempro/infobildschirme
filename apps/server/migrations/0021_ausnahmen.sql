-- Up Migration

-- Ausnahmen (Spec 9.1, Entscheidung 12/2026): Schließtage von Hand, ganze Tage von–bis,
-- für den ganzen Bereich oder eine Gruppe; keine automatischen Feiertage, keine Wiederholung.
CREATE TABLE zeitplan_ausnahmen (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bereich_id    uuid NOT NULL REFERENCES bereiche (id),
  -- NULL = alle Gruppen des Bereichs
  gruppe_id     uuid,
  name          text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  von           date NOT NULL,
  bis           date NOT NULL,
  wirkung       text NOT NULL CHECK (wirkung IN ('wochenplan', 'rueckfall', 'aus')),
  erstellt_von  uuid,
  erstellt_am   timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (gruppe_id, bereich_id) REFERENCES gruppen (id, bereich_id) ON DELETE CASCADE,
  CHECK (von <= bis),
  -- Höchstens ein Jahr am Stück
  CHECK (bis - von <= 366)
);
CREATE INDEX zeitplan_ausnahmen_bereich_idx ON zeitplan_ausnahmen (bereich_id, bis);

ALTER TABLE zeitplan_ausnahmen ENABLE ROW LEVEL SECURITY;
CREATE POLICY ausnahmen_bereich ON zeitplan_ausnahmen FOR ALL TO signage_rw
  USING (bereich_id = ANY (app_bereiche()))
  WITH CHECK (bereich_id = ANY (app_bereiche()));
CREATE POLICY ausnahmen_worker ON zeitplan_ausnahmen FOR SELECT TO signage_jobs USING (true);
GRANT SELECT, INSERT, DELETE ON zeitplan_ausnahmen TO signage_rw;
GRANT SELECT ON zeitplan_ausnahmen TO signage_jobs;

CREATE TRIGGER ausnahmen_geaendert AFTER INSERT OR UPDATE OR DELETE ON zeitplan_ausnahmen
  FOR EACH STATEMENT EXECUTE FUNCTION inhalte_melden();

-- Down Migration

DROP TABLE IF EXISTS zeitplan_ausnahmen;
