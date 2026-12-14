-- Up Migration

-- Hinweise neu (ab 0.98.0, Entscheidung 12/2026): Ein Hinweis hängt nicht mehr an einer
-- Playlist, sondern an Orten (Gruppen). Er läuft dort als Band über der Fußleiste oder als
-- eigene Folie (etwa jede vierte), egal welche Playlist gerade läuft – von „ab“ bis „bis“.
-- Die Redaktion pflegt Vorlagen (Titel, Text, Symbol) und schaltet je Gruppe frei, ob das
-- Personal (Rolle „Hinweise schreiben“) dort Hinweise zeigen darf.

ALTER TABLE gruppen ADD COLUMN hinweise boolean NOT NULL DEFAULT false;

CREATE TABLE hinweise (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bereich_id   uuid NOT NULL REFERENCES bereiche (id),
  titel        text NOT NULL CHECK (length(titel) BETWEEN 1 AND 80),
  text         text CHECK (text IS NULL OR length(text) BETWEEN 1 AND 300),
  symbol       text CHECK (symbol IS NULL OR symbol IN
                 ('garderobe', 'gastronomie', 'bar', 'information', 'wc', 'aufzug')),
  art          text NOT NULL CHECK (art IN ('band', 'folie')),
  ab           timestamptz NOT NULL,
  bis          timestamptz NOT NULL,
  erstellt_am  timestamptz NOT NULL DEFAULT now(),
  CHECK (bis > ab),
  UNIQUE (id, bereich_id)
);
CREATE INDEX hinweise_bis_idx ON hinweise (bereich_id, bis);

CREATE TABLE hinweis_gruppen (
  hinweis_id  uuid NOT NULL,
  gruppe_id   uuid NOT NULL,
  bereich_id  uuid NOT NULL,
  PRIMARY KEY (hinweis_id, gruppe_id),
  FOREIGN KEY (hinweis_id, bereich_id) REFERENCES hinweise (id, bereich_id) ON DELETE CASCADE,
  FOREIGN KEY (gruppe_id, bereich_id) REFERENCES gruppen (id, bereich_id) ON DELETE CASCADE
);
CREATE INDEX hinweis_gruppen_gruppe_idx ON hinweis_gruppen (gruppe_id);

CREATE TABLE hinweis_vorlagen (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bereich_id   uuid NOT NULL REFERENCES bereiche (id),
  titel        text NOT NULL CHECK (length(titel) BETWEEN 1 AND 80),
  text         text CHECK (text IS NULL OR length(text) BETWEEN 1 AND 300),
  symbol       text CHECK (symbol IS NULL OR symbol IN
                 ('garderobe', 'gastronomie', 'bar', 'information', 'wc', 'aufzug')),
  erstellt_am  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (bereich_id, titel)
);

ALTER TABLE hinweise ENABLE ROW LEVEL SECURITY;
ALTER TABLE hinweis_gruppen ENABLE ROW LEVEL SECURITY;
ALTER TABLE hinweis_vorlagen ENABLE ROW LEVEL SECURITY;

-- Redaktion und IT: alles im eigenen Bereich, in jeder Gruppe des Bereichs.
CREATE POLICY hinweise_bereich ON hinweise FOR ALL TO signage_rw
  USING (bereich_id = ANY (app_bereiche())) WITH CHECK (bereich_id = ANY (app_bereiche()));
CREATE POLICY hinweis_gruppen_bereich ON hinweis_gruppen FOR ALL TO signage_rw
  USING (bereich_id = ANY (app_bereiche())) WITH CHECK (bereich_id = ANY (app_bereiche()));
CREATE POLICY hinweis_vorlagen_bereich ON hinweis_vorlagen FOR ALL TO signage_rw
  USING (bereich_id = ANY (app_bereiche())) WITH CHECK (bereich_id = ANY (app_bereiche()));

-- Rolle „Hinweise schreiben“: Hinweise im eigenen Bereich, nur in freigegebenen Gruppen;
-- Vorlagen nur lesen; die freigegebenen Gruppen sehen (Name).
CREATE POLICY gruppen_hinweise_sicht ON gruppen FOR SELECT TO signage_rw
  USING (hinweise AND bereich_id = ANY (app_hinweis_bereiche()));
-- Ein Hinweis, der auch in einer nicht freigegebenen Gruppe läuft (von der Redaktion), bleibt
-- für die Rolle unsichtbar – sie soll ihn dort weder ändern noch beenden.
CREATE FUNCTION hinweis_nur_freigegeben(p_hinweis uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
  SELECT NOT EXISTS (SELECT 1 FROM hinweis_gruppen hg JOIN gruppen g ON g.id = hg.gruppe_id
                      WHERE hg.hinweis_id = p_hinweis AND NOT g.hinweise)
$$;
REVOKE ALL ON FUNCTION hinweis_nur_freigegeben(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION hinweis_nur_freigegeben(uuid) TO signage_rw;
CREATE POLICY hinweise_schreiben ON hinweise FOR ALL TO signage_rw
  USING (bereich_id = ANY (app_hinweis_bereiche()) AND hinweis_nur_freigegeben(id))
  WITH CHECK (bereich_id = ANY (app_hinweis_bereiche()));
CREATE POLICY hinweis_gruppen_schreiben ON hinweis_gruppen FOR ALL TO signage_rw
  USING (bereich_id = ANY (app_hinweis_bereiche())
         AND EXISTS (SELECT 1 FROM gruppen g WHERE g.id = gruppe_id AND g.hinweise))
  WITH CHECK (bereich_id = ANY (app_hinweis_bereiche())
              AND EXISTS (SELECT 1 FROM gruppen g WHERE g.id = gruppe_id AND g.hinweise));
CREATE POLICY hinweis_vorlagen_lesen ON hinweis_vorlagen FOR SELECT TO signage_rw
  USING (bereich_id = ANY (app_hinweis_bereiche()));

CREATE POLICY hinweise_worker ON hinweise FOR ALL TO signage_jobs USING (true) WITH CHECK (true);
CREATE POLICY hinweis_gruppen_worker ON hinweis_gruppen FOR SELECT TO signage_jobs USING (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON hinweise, hinweis_gruppen, hinweis_vorlagen TO signage_rw;
GRANT SELECT, DELETE ON hinweise TO signage_jobs;
GRANT SELECT ON hinweis_gruppen TO signage_jobs;

-- Wie viele Bildschirme (quer/hoch) in Gruppen stehen – auch für die Rolle, die Bildschirme
-- selbst nicht sieht. Nur Gruppen, die die Person für Hinweise sehen darf; nur Zahlen.
CREATE FUNCTION hinweis_bildschirme(p_gruppen uuid[])
  RETURNS TABLE (gruppe_id uuid, quer integer, hoch integer)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
  SELECT g.id,
         count(b.id) FILTER (WHERE b.ausrichtung = 'quer')::int,
         count(b.id) FILTER (WHERE b.ausrichtung = 'hoch')::int
    FROM gruppen g
    LEFT JOIN bildschirme b ON b.gruppe_id = g.id AND b.ausgemustert_am IS NULL
   WHERE g.id = ANY (p_gruppen)
     AND (app_voll() OR g.bereich_id = ANY (app_bereiche())
          OR (g.hinweise AND g.bereich_id = ANY (app_hinweis_bereiche())))
   GROUP BY g.id
$$;
REVOKE ALL ON FUNCTION hinweis_bildschirme(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION hinweis_bildschirme(uuid[]) TO signage_rw;

CREATE TRIGGER hinweise_geaendert AFTER INSERT OR UPDATE OR DELETE ON hinweise
  FOR EACH STATEMENT EXECUTE FUNCTION inhalte_melden();
CREATE TRIGGER hinweis_gruppen_geaendert AFTER INSERT OR UPDATE OR DELETE ON hinweis_gruppen
  FOR EACH STATEMENT EXECUTE FUNCTION inhalte_melden();

-- Protokoll: auch „beendet“; Vorlagen protokolliert die Redaktion im normalen Kontext.
DROP POLICY audit_hinweise ON audit_log;
CREATE POLICY audit_hinweise ON audit_log FOR INSERT TO signage_rw
  WITH CHECK (bereich_id = ANY (app_hinweis_bereiche())
              AND aktion IN ('hinweis_angelegt', 'hinweis_geaendert', 'hinweis_beendet',
                             'hinweis_geloescht'));

-- Übernahme: Gruppen, in denen eine für Hinweise freigegebene Playlist lief, erlauben
-- Hinweise; laufende Hinweise werden zu Bändern in diesen Gruppen (bis Ende von „gilt bis“).
UPDATE gruppen g SET hinweise = true
 WHERE EXISTS (SELECT 1 FROM zeitplan_eintraege e JOIN playlists p ON p.id = e.playlist_id
                WHERE e.gruppe_id = g.id AND p.hinweise AND p.bereich_id = g.bereich_id);

CREATE TEMP TABLE alte_hinweise ON COMMIT DROP AS
  SELECT f.id, f.bereich_id, pf.playlist_id, f.einstellungen AS e
    FROM folien f JOIN playlist_folien pf ON pf.folie_id = f.id
    JOIN playlists p ON p.id = pf.playlist_id
   WHERE f.art = 'vorlage' AND f.vorlage = 'hinweis' AND p.hinweise
     AND (f.einstellungen ->> 'bis') ~ '^\d{4}-\d{2}-\d{2}$'
     AND (f.einstellungen ->> 'bis')::date >= (now() AT TIME ZONE 'Europe/Berlin')::date
     AND length(f.einstellungen ->> 'titel') BETWEEN 1 AND 80;

INSERT INTO hinweise (id, bereich_id, titel, text, symbol, art, ab, bis)
SELECT a.id, a.bereich_id, a.e ->> 'titel',
       nullif(left(a.e ->> 'text', 300), ''),
       CASE WHEN a.e ->> 'symbol' IN ('garderobe', 'gastronomie', 'bar', 'information', 'wc', 'aufzug')
            THEN a.e ->> 'symbol' END,
       'band', now(),
       (((a.e ->> 'bis')::date + 1)::timestamp AT TIME ZONE 'Europe/Berlin')
  FROM alte_hinweise a
 WHERE EXISTS (SELECT 1 FROM zeitplan_eintraege e JOIN gruppen g ON g.id = e.gruppe_id
                WHERE e.playlist_id = a.playlist_id AND g.bereich_id = a.bereich_id);

INSERT INTO hinweis_gruppen (hinweis_id, gruppe_id, bereich_id)
SELECT DISTINCT a.id, e.gruppe_id, a.bereich_id
  FROM alte_hinweise a JOIN zeitplan_eintraege e ON e.playlist_id = a.playlist_id
  JOIN gruppen g ON g.id = e.gruppe_id AND g.bereich_id = a.bereich_id
 WHERE EXISTS (SELECT 1 FROM hinweise h WHERE h.id = a.id);

-- Alte Hinweis-Folien und die Freigabe von Playlists entfallen.
DELETE FROM folien WHERE art = 'vorlage' AND vorlage = 'hinweis';
SET CONSTRAINTS ALL DEFERRED;
UPDATE playlist_folien pf SET position = n.neu
  FROM (SELECT playlist_id, folie_id,
               row_number() OVER (PARTITION BY playlist_id ORDER BY position) - 1 AS neu
          FROM playlist_folien) n
 WHERE pf.playlist_id = n.playlist_id AND pf.folie_id = n.folie_id AND pf.position <> n.neu;

DROP POLICY playlist_folien_hinweise_weg ON playlist_folien;
DROP POLICY playlist_folien_hinweise_neu ON playlist_folien;
DROP POLICY playlist_folien_hinweise_sicht ON playlist_folien;
DROP POLICY folien_hinweise ON folien;
DROP POLICY playlists_hinweise_sicht ON playlists;
DROP FUNCTION hinweise_luecke_schliessen(uuid);
ALTER TABLE playlists DROP COLUMN hinweise;
ALTER TABLE folien DROP CONSTRAINT folien_vorlage_check;
ALTER TABLE folien ADD CONSTRAINT folien_vorlage_check
  CHECK (vorlage IN ('fokus', 'auswahl', 'monat'));

-- Down Migration

ALTER TABLE folien DROP CONSTRAINT folien_vorlage_check;
ALTER TABLE folien ADD CONSTRAINT folien_vorlage_check
  CHECK (vorlage IN ('fokus', 'auswahl', 'monat', 'hinweis'));
ALTER TABLE playlists ADD COLUMN hinweise boolean NOT NULL DEFAULT false;
CREATE POLICY playlists_hinweise_sicht ON playlists FOR SELECT TO signage_rw
  USING (hinweise AND bereich_id = ANY (app_hinweis_bereiche()));
CREATE POLICY folien_hinweise ON folien FOR ALL TO signage_rw
  USING (art = 'vorlage' AND vorlage = 'hinweis' AND bereich_id = ANY (app_hinweis_bereiche()))
  WITH CHECK (art = 'vorlage' AND vorlage = 'hinweis' AND bereich_id = ANY (app_hinweis_bereiche()));
CREATE POLICY playlist_folien_hinweise_sicht ON playlist_folien FOR SELECT TO signage_rw
  USING (bereich_id = ANY (app_hinweis_bereiche())
         AND EXISTS (SELECT 1 FROM playlists p WHERE p.id = playlist_id AND p.hinweise));
CREATE POLICY playlist_folien_hinweise_neu ON playlist_folien FOR INSERT TO signage_rw
  WITH CHECK (bereich_id = ANY (app_hinweis_bereiche())
              AND EXISTS (SELECT 1 FROM playlists p WHERE p.id = playlist_id AND p.hinweise)
              AND EXISTS (SELECT 1 FROM folien f
                           WHERE f.id = folie_id AND f.art = 'vorlage' AND f.vorlage = 'hinweis'));
CREATE POLICY playlist_folien_hinweise_weg ON playlist_folien FOR DELETE TO signage_rw
  USING (bereich_id = ANY (app_hinweis_bereiche())
         AND EXISTS (SELECT 1 FROM folien f
                      WHERE f.id = folie_id AND f.art = 'vorlage' AND f.vorlage = 'hinweis'));
CREATE FUNCTION hinweise_luecke_schliessen(p_playlist uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM playlists p
     WHERE p.id = p_playlist
       AND (app_voll() OR p.bereich_id = ANY (app_bereiche())
            OR (p.hinweise AND p.bereich_id = ANY (app_hinweis_bereiche())))
  ) THEN
    RAISE EXCEPTION 'Keine Berechtigung' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SET CONSTRAINTS playlist_folien_position_key DEFERRED;
  UPDATE playlist_folien pf SET position = n.neu
    FROM (SELECT folie_id, row_number() OVER (ORDER BY position) - 1 AS neu
            FROM playlist_folien WHERE playlist_id = p_playlist) n
   WHERE pf.playlist_id = p_playlist AND pf.folie_id = n.folie_id AND pf.position <> n.neu;
END $$;
REVOKE ALL ON FUNCTION hinweise_luecke_schliessen(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION hinweise_luecke_schliessen(uuid) TO signage_rw;
DROP POLICY audit_hinweise ON audit_log;
CREATE POLICY audit_hinweise ON audit_log FOR INSERT TO signage_rw
  WITH CHECK (bereich_id = ANY (app_hinweis_bereiche())
              AND aktion IN ('hinweis_angelegt', 'hinweis_geaendert', 'hinweis_geloescht'));
DROP TRIGGER IF EXISTS hinweis_gruppen_geaendert ON hinweis_gruppen;
DROP TRIGGER IF EXISTS hinweise_geaendert ON hinweise;
DROP FUNCTION IF EXISTS hinweis_bildschirme(uuid[]);
DROP POLICY IF EXISTS hinweise_schreiben ON hinweise;
DROP FUNCTION IF EXISTS hinweis_nur_freigegeben(uuid);
DROP TABLE IF EXISTS hinweis_vorlagen;
DROP TABLE IF EXISTS hinweis_gruppen;
DROP TABLE IF EXISTS hinweise;
DROP POLICY IF EXISTS gruppen_hinweise_sicht ON gruppen;
ALTER TABLE gruppen DROP COLUMN IF EXISTS hinweise;
