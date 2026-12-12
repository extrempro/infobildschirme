-- Up Migration

-- Bereiche selbst anlegen (ab 0.61.0, Entscheidung 12/2026): Die IT legt Bereiche an, benennt
-- sie um, archiviert oder löscht leere. Welche Funktionen ein Bereich hat, steht je Bereich
-- (Medien und Playlists hat jeder). Die Darstellung bleibt für alle gleich.
ALTER TABLE bereiche
  ADD COLUMN beschreibung text CHECK (length(beschreibung) BETWEEN 1 AND 200),
  ADD COLUMN funktionen text[] NOT NULL DEFAULT '{}'
    CHECK (funktionen <@ ARRAY['seiten', 'wegweiser', 'kampagnen', 'fokus', 'auswahl', 'monat']),
  ADD COLUMN archiviert_am timestamptz;

-- Bisheriger Stand: alle Funktionen, Kampagnen nur im Bereich Öffentlich.
UPDATE bereiche SET funktionen = ARRAY['seiten', 'wegweiser', 'fokus', 'auswahl', 'monat'];
UPDATE bereiche SET funktionen = array_append(funktionen, 'kampagnen') WHERE kuerzel = 'oeffentlich';

-- Die IT (volle Sicht) sieht auch archivierte Bereiche und pflegt alle.
CREATE POLICY bereiche_verwaltung ON bereiche FOR ALL
  USING (app_voll()) WITH CHECK (app_voll());
GRANT INSERT (kuerzel, name, beschreibung, funktionen),
      UPDATE (name, beschreibung, funktionen, archiviert_am),
      DELETE ON bereiche TO signage_rw;

DROP TRIGGER bereiche_geaendert ON bereiche;
CREATE TRIGGER bereiche_geaendert AFTER UPDATE OF einlass_minuten, funktionen, archiviert_am
  ON bereiche FOR EACH STATEMENT EXECUTE FUNCTION inhalte_melden();

-- Archivierte Bereiche gibt es für Rechte und Auswahl nicht mehr.
DROP FUNCTION bereiche_liste();
CREATE FUNCTION bereiche_liste() RETURNS TABLE (id uuid, kuerzel text, name text, funktionen text[])
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$ SELECT b.id, b.kuerzel, b.name, b.funktionen FROM bereiche b
        WHERE b.archiviert_am IS NULL ORDER BY b.erstellt_am, b.kuerzel $$;
REVOKE ALL ON FUNCTION bereiche_liste() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION bereiche_liste() TO signage_rw;

-- Mitnutzen (ab 0.61.0): Ein Bildschirm hat seinen Haupt-Bereich (über die Gruppe). Die IT
-- erlaubt einem anderen Bereich, in einem Zeitfenster eine seiner Playlists mitlaufen zu
-- lassen (jede n-te Folie).
CREATE TABLE bildschirm_mitnutzung (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bildschirm_id  uuid NOT NULL REFERENCES bildschirme (id) ON DELETE CASCADE,
  bereich_id     uuid NOT NULL REFERENCES bereiche (id),
  playlist_id    uuid NOT NULL,
  tage           smallint[] NOT NULL
    CHECK (cardinality(tage) BETWEEN 1 AND 7 AND tage <@ ARRAY[1, 2, 3, 4, 5, 6, 7]::smallint[]),
  von            time NOT NULL,
  bis            time NOT NULL,
  haeufigkeit    smallint NOT NULL CHECK (haeufigkeit IN (2, 3, 5)),
  erstellt_von   uuid,
  erstellt_am    timestamptz NOT NULL DEFAULT now(),
  CHECK (bis > von OR bis = '00:00'),
  -- the playlist belongs to the sharing area; in use it cannot be deleted
  FOREIGN KEY (playlist_id, bereich_id) REFERENCES playlists (id, bereich_id),
  UNIQUE (bildschirm_id, playlist_id)
);
CREATE INDEX bildschirm_mitnutzung_playlist ON bildschirm_mitnutzung (playlist_id);

ALTER TABLE bildschirm_mitnutzung ENABLE ROW LEVEL SECURITY;
-- IT pflegt; der mitnutzende Bereich sieht seine Einträge.
CREATE POLICY mitnutzung_verwaltung ON bildschirm_mitnutzung FOR ALL TO signage_rw
  USING (app_voll()) WITH CHECK (app_voll());
CREATE POLICY mitnutzung_gast ON bildschirm_mitnutzung FOR SELECT TO signage_rw
  USING (bereich_id = ANY (app_bereiche()));
CREATE POLICY mitnutzung_worker ON bildschirm_mitnutzung FOR SELECT TO signage_jobs USING (true);
GRANT SELECT, INSERT, DELETE ON bildschirm_mitnutzung TO signage_rw;
GRANT SELECT ON bildschirm_mitnutzung TO signage_jobs;
CREATE TRIGGER bildschirm_mitnutzung_geaendert AFTER INSERT OR UPDATE OR DELETE
  ON bildschirm_mitnutzung FOR EACH STATEMENT EXECUTE FUNCTION inhalte_melden();

-- Für die mitnutzende Redaktion: Name der Bildschirme, auf denen ihre Playlist mitläuft (die
-- Bildschirme selbst sieht sie nicht).
CREATE FUNCTION mitnutzung_der_playlist(p_playlist uuid)
  RETURNS TABLE (bildschirm text, tage smallint[], von text, bis text, haeufigkeit smallint)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    SELECT b.name, m.tage, to_char(m.von, 'HH24:MI'), to_char(m.bis, 'HH24:MI'), m.haeufigkeit
      FROM bildschirm_mitnutzung m JOIN bildschirme b ON b.id = m.bildschirm_id
     WHERE m.playlist_id = p_playlist AND b.ausgemustert_am IS NULL
       AND (m.bereich_id = ANY (app_bereiche()) OR app_voll())
     ORDER BY b.nummer
  $$;
REVOKE ALL ON FUNCTION mitnutzung_der_playlist(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION mitnutzung_der_playlist(uuid) TO signage_rw;

-- Down Migration

DROP FUNCTION IF EXISTS mitnutzung_der_playlist(uuid);
DROP TABLE IF EXISTS bildschirm_mitnutzung;
DROP FUNCTION bereiche_liste();
CREATE FUNCTION bereiche_liste() RETURNS TABLE (id uuid, kuerzel text, name text)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$ SELECT b.id, b.kuerzel, b.name FROM bereiche b ORDER BY b.erstellt_am, b.kuerzel $$;
REVOKE ALL ON FUNCTION bereiche_liste() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION bereiche_liste() TO signage_rw;
DROP TRIGGER bereiche_geaendert ON bereiche;
CREATE TRIGGER bereiche_geaendert AFTER UPDATE OF einlass_minuten ON bereiche
  FOR EACH STATEMENT EXECUTE FUNCTION inhalte_melden();
REVOKE INSERT, DELETE ON bereiche FROM signage_rw;
REVOKE UPDATE (name, beschreibung, funktionen, archiviert_am) ON bereiche FROM signage_rw;
DROP POLICY bereiche_verwaltung ON bereiche;
ALTER TABLE bereiche DROP COLUMN archiviert_am, DROP COLUMN funktionen, DROP COLUMN beschreibung;
