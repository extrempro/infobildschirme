-- Up Migration

-- Notfall (Spec 10, Etappe 2): vollflächige Einblendung auf allen Bildschirmen eines Ziels, bis
-- jemand sie beendet. Die Texte pflegt die IT als Vorlagen; wer die Rolle „Notfall“ hat, kann
-- beim Auslösen auch frei schreiben (Entscheidung 12/2026).
CREATE TABLE notfall_texte (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  titel        text NOT NULL CHECK (length(titel) BETWEEN 1 AND 80),
  text         text NOT NULL CHECK (length(text) BETWEEN 1 AND 300),
  reihenfolge  integer NOT NULL DEFAULT 0,
  erstellt_am  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE notfaelle (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bereich_id      uuid NOT NULL REFERENCES bereiche (id),
  -- Ziel: der ganze Bereich, ein Standort (Bildschirme des Bereichs dort) oder eine Gruppe
  ziel_art        text NOT NULL CHECK (ziel_art IN ('bereich', 'standort', 'gruppe')),
  standort_id     uuid REFERENCES standorte (id),
  gruppe_id       uuid,
  text            text NOT NULL CHECK (length(text) BETWEEN 1 AND 300),
  ausgeloest_von  uuid,
  ausgeloest_name text,
  ausgeloest_am   timestamptz NOT NULL DEFAULT now(),
  beendet_von     uuid,
  beendet_name    text,
  beendet_am      timestamptz,
  FOREIGN KEY (gruppe_id, bereich_id) REFERENCES gruppen (id, bereich_id),
  CHECK ((ziel_art = 'standort') = (standort_id IS NOT NULL)),
  CHECK ((ziel_art = 'gruppe') = (gruppe_id IS NOT NULL)),
  CHECK (beendet_am IS NULL OR beendet_am >= ausgeloest_am)
);
CREATE INDEX notfaelle_aktiv_idx ON notfaelle (bereich_id) WHERE beendet_am IS NULL;

-- Rechte: lesen alle Angemeldeten (Vorlagen) bzw. wer den Bereich sieht (Notfälle); auslösen und
-- beenden im eigenen Bereich (die Rolle prüft die Anwendung); Vorlagen ändert nur die IT.
-- Nicht löschen: Notfälle bleiben als Nachweis.
ALTER TABLE notfall_texte ENABLE ROW LEVEL SECURITY;
CREATE POLICY notfall_texte_sicht ON notfall_texte FOR SELECT USING (true);
CREATE POLICY notfall_texte_aendern ON notfall_texte FOR ALL
  USING (app_voll()) WITH CHECK (app_voll());
ALTER TABLE notfaelle ENABLE ROW LEVEL SECURITY;
CREATE POLICY notfaelle_sicht ON notfaelle FOR SELECT USING (bereich_id = ANY (app_bereiche()));
CREATE POLICY notfaelle_ausloesen ON notfaelle FOR INSERT
  WITH CHECK (bereich_id = ANY (app_bereiche()) AND beendet_am IS NULL);
CREATE POLICY notfaelle_beenden ON notfaelle FOR UPDATE
  USING (bereich_id = ANY (app_bereiche())) WITH CHECK (bereich_id = ANY (app_bereiche()));
CREATE POLICY notfaelle_worker ON notfaelle FOR SELECT TO signage_jobs USING (true);

GRANT SELECT, INSERT, UPDATE, DELETE ON notfall_texte TO signage_rw;
GRANT SELECT, INSERT ON notfaelle TO signage_rw;
GRANT UPDATE (beendet_von, beendet_name, beendet_am) ON notfaelle TO signage_rw;
GRANT SELECT ON notfaelle TO signage_jobs;

-- Auslösen und Beenden ändern die Manifeste sofort (Worker, gebündelt).
CREATE TRIGGER notfaelle_geaendert AFTER INSERT OR UPDATE ON notfaelle
  FOR EACH STATEMENT EXECUTE FUNCTION inhalte_melden();

-- Down Migration

DROP TRIGGER IF EXISTS notfaelle_geaendert ON notfaelle;
DROP TABLE IF EXISTS notfaelle, notfall_texte;
