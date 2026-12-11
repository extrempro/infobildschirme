-- Up Migration

-- Kampagnen (Spec 7.5): Trailer oder Plakat einer Produktion mit Zeitraum, Einblendung und
-- Häufigkeit. Keine eigene Playlist: Sie belegen Plätze in den Standard-Playlists der Gruppen.
CREATE TABLE kampagnen (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nummer             integer GENERATED ALWAYS AS IDENTITY UNIQUE,
  bereich_id         uuid NOT NULL REFERENCES bereiche (id),
  produktion_id      uuid NOT NULL REFERENCES spielplan_produktionen (id),
  status             text NOT NULL DEFAULT 'entwurf'
                     CHECK (status IN ('entwurf', 'veroeffentlicht', 'beendet')),
  -- Zeitraum in Ortszeit; ende NULL = bis zur letzten Vorstellung (wächst mit neuen Terminen)
  start              date NOT NULL,
  ende               date,
  rechte_bis         date,
  -- Material: Querformat Pflicht (ein Medium), Hochformat auf einem von vier Wegen
  quer_medium_id     uuid,
  hochformat         text NOT NULL DEFAULT 'ausschnitt'
                     CHECK (hochformat IN ('datei', 'ausschnitt', 'fokus', 'keins')),
  hoch_medium_id     uuid,
  -- Einblendung als Leiste unter dem Bild (nie Text auf dem Bild)
  einblendung        text NOT NULL DEFAULT 'termine' CHECK (einblendung IN ('termine', 'text', 'keine')),
  einblendung_text   text CHECK (length(einblendung_text) <= 60),
  kartenstatus       boolean NOT NULL DEFAULT true,
  -- Wo und wie oft
  gruppen            uuid[] NOT NULL DEFAULT '{}',
  haeufigkeit        integer NOT NULL DEFAULT 3 CHECK (haeufigkeit IN (2, 3, 5)),
  tageszeit          text NOT NULL DEFAULT 'ganztags'
                     CHECK (tageszeit IN ('ganztags', 'ab16', 'vor_vorstellung')),
  verteilung         text NOT NULL DEFAULT 'sofort' CHECK (verteilung IN ('sofort', 'nacht')),
  -- Ab wann sie in Manifeste kommt (Verteilung „nacht“: nächste Nacht 1 Uhr)
  aktiv_ab           timestamptz,
  veroeffentlicht_am timestamptz,
  beendet_am         timestamptz,
  beendet_grund      text CHECK (beendet_grund IN ('vorstellung', 'rechte', 'ende', 'hand', 'produktion')),
  erstellt_von       uuid,
  erstellt_am        timestamptz NOT NULL DEFAULT now(),
  geaendert_am       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, bereich_id),
  FOREIGN KEY (quer_medium_id, bereich_id) REFERENCES medien (id, bereich_id),
  FOREIGN KEY (hoch_medium_id, bereich_id) REFERENCES medien (id, bereich_id),
  CHECK (ende IS NULL OR ende >= start),
  CHECK (hochformat = 'datei' OR hoch_medium_id IS NULL),
  CHECK (einblendung <> 'text' OR einblendung_text IS NOT NULL),
  -- Veröffentlichen nur vollständig
  CHECK (status = 'entwurf' OR (quer_medium_id IS NOT NULL AND rechte_bis IS NOT NULL
                                AND cardinality(gruppen) > 0
                                AND (hochformat <> 'datei' OR hoch_medium_id IS NOT NULL)))
);
CREATE INDEX kampagnen_bereich_idx ON kampagnen (bereich_id, status);
CREATE INDEX kampagnen_produktion_idx ON kampagnen (produktion_id);

-- Videos im Querformat, aus denen der Worker zusätzlich einen Hochformat-Ausschnitt rechnet
-- (Kampagne mit Hochformat „Ausschnitt“; Bilder haben beide Ausschnitte immer).
ALTER TABLE medien ADD COLUMN hoch_ausschnitt boolean NOT NULL DEFAULT false;

CREATE TRIGGER kampagnen_geaendert AFTER INSERT OR UPDATE OR DELETE ON kampagnen
  FOR EACH STATEMENT EXECUTE FUNCTION inhalte_melden();

GRANT SELECT, INSERT, UPDATE, DELETE ON kampagnen TO signage_rw;
GRANT SELECT ON kampagnen TO signage_jobs;
GRANT UPDATE (status, beendet_am, beendet_grund, geaendert_am) ON kampagnen TO signage_jobs;

-- Der Worker beendet Kampagnen von selbst und schreibt das ins Protokoll (nur anhängen).
GRANT INSERT ON audit_log TO signage_jobs;
-- Erlaubend (Einträge mit Bereich, ohne Kontext) und einschränkend: sonst ließe die allgemeine
-- Richtlinie audit_schreiben den Worker Einträge ohne Bereich in jedem Modul schreiben.
CREATE POLICY audit_worker ON audit_log FOR INSERT TO signage_jobs WITH CHECK (modul = 'kampagnen');
CREATE POLICY audit_worker_nur ON audit_log AS RESTRICTIVE FOR INSERT TO signage_jobs
  WITH CHECK (modul = 'kampagnen');

ALTER TABLE kampagnen ENABLE ROW LEVEL SECURITY;
CREATE POLICY kampagnen_bereich ON kampagnen FOR ALL TO signage_rw
  USING (bereich_id = ANY (app_bereiche()))
  WITH CHECK (bereich_id = ANY (app_bereiche()));
CREATE POLICY kampagnen_worker ON kampagnen FOR ALL TO signage_jobs USING (true) WITH CHECK (true);

-- Down Migration

DROP POLICY IF EXISTS audit_worker_nur ON audit_log;
DROP POLICY IF EXISTS audit_worker ON audit_log;
REVOKE INSERT ON audit_log FROM signage_jobs;
DROP TABLE IF EXISTS kampagnen;
ALTER TABLE medien DROP COLUMN IF EXISTS hoch_ausschnitt;
