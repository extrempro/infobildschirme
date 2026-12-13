-- Up Migration

-- Hinweise (ab 0.76.0, Entscheidung 12/2026): kurze Textfolien mit Symbol und „gilt bis“, die
-- das Personal vor Ort selbst in freigegebene Playlists stellt – zwischen die anderen Folien.
-- Gespeichert als Vorlagen-Folie `hinweis` (einstellungen: titel, text, symbol, bis).

ALTER TABLE folien DROP CONSTRAINT folien_vorlage_check;
ALTER TABLE folien ADD CONSTRAINT folien_vorlage_check
  CHECK (vorlage IN ('fokus', 'auswahl', 'monat', 'hinweis'));

-- Funktion je Bereich; bestehende Bereiche bekommen sie (wie die übrigen Inhaltsarten).
ALTER TABLE bereiche DROP CONSTRAINT bereiche_funktionen_check;
ALTER TABLE bereiche ADD CONSTRAINT bereiche_funktionen_check
  CHECK (funktionen <@ ARRAY['seiten', 'wegweiser', 'kampagnen', 'fokus', 'auswahl', 'monat', 'hinweise']);
UPDATE bereiche SET funktionen = array_append(funktionen, 'hinweise')
 WHERE NOT 'hinweise' = ANY (funktionen);

-- Die Redaktion gibt eine Playlist für Hinweise frei.
ALTER TABLE playlists ADD COLUMN hinweise boolean NOT NULL DEFAULT false;

-- Rolle „Hinweise schreiben“ je Bereich.
ALTER TABLE rollen_zuweisungen DROP CONSTRAINT rollen_zuweisungen_rolle_check;
ALTER TABLE rollen_zuweisungen ADD CONSTRAINT rollen_zuweisungen_rolle_check CHECK (rolle IN
  ('verwaltung', 'bildschirme_pflegen', 'redaktion', 'notfall', 'lokale_redaktion',
   'wegweiser_schalten', 'hinweise_schreiben'));
ALTER TABLE sso_gruppen DROP CONSTRAINT sso_gruppen_rolle_check;
ALTER TABLE sso_gruppen ADD CONSTRAINT sso_gruppen_rolle_check CHECK (rolle IN
  ('verwaltung', 'bildschirme_pflegen', 'redaktion', 'notfall', 'lokale_redaktion',
   'wegweiser_schalten', 'hinweise_schreiben'));

-- Eigener Kontext `app.hinweis_bereiche` (wie bei „Wegweiser schalten“): Die Rolle sieht nur
-- freigegebene Playlists und deren Hinweise und schreibt nur Hinweise.
CREATE FUNCTION app_hinweis_bereiche() RETURNS uuid[]
  LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT coalesce(nullif(current_setting('app.hinweis_bereiche', true), '')::uuid[], '{}'::uuid[]) $$;
GRANT EXECUTE ON FUNCTION app_hinweis_bereiche() TO signage_rw;

CREATE POLICY bereiche_hinweise_sicht ON bereiche FOR SELECT TO signage_rw
  USING (id = ANY (app_hinweis_bereiche()));
CREATE POLICY playlists_hinweise_sicht ON playlists FOR SELECT TO signage_rw
  USING (hinweise AND bereich_id = ANY (app_hinweis_bereiche()));

CREATE POLICY folien_hinweise ON folien FOR ALL TO signage_rw
  USING (art = 'vorlage' AND vorlage = 'hinweis' AND bereich_id = ANY (app_hinweis_bereiche()))
  WITH CHECK (art = 'vorlage' AND vorlage = 'hinweis' AND bereich_id = ANY (app_hinweis_bereiche()));

-- Zeilen der freigegebenen Playlists sehen (für die Position), Hinweise einfügen und entfernen.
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

-- Nach dem Löschen eines Hinweises die Lücke schließen (Positionen bleiben 0, 1, 2 …). Die Rolle
-- darf andere Zeilen nicht ändern; daher eine Funktion mit den Rechten des Eigentümers, die nur
-- Positionen einer freigegebenen Playlist im eigenen Bereich neu zählt.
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

CREATE POLICY audit_hinweise ON audit_log FOR INSERT TO signage_rw
  WITH CHECK (bereich_id = ANY (app_hinweis_bereiche())
              AND aktion IN ('hinweis_angelegt', 'hinweis_geaendert', 'hinweis_geloescht'));

-- Down Migration

DROP POLICY audit_hinweise ON audit_log;
DROP FUNCTION hinweise_luecke_schliessen(uuid);
DROP POLICY playlist_folien_hinweise_weg ON playlist_folien;
DROP POLICY playlist_folien_hinweise_neu ON playlist_folien;
DROP POLICY playlist_folien_hinweise_sicht ON playlist_folien;
DROP POLICY folien_hinweise ON folien;
DROP POLICY playlists_hinweise_sicht ON playlists;
DROP POLICY bereiche_hinweise_sicht ON bereiche;
DROP FUNCTION app_hinweis_bereiche();
DELETE FROM rollen_zuweisungen WHERE rolle = 'hinweise_schreiben';
DELETE FROM sso_gruppen WHERE rolle = 'hinweise_schreiben';
ALTER TABLE sso_gruppen DROP CONSTRAINT sso_gruppen_rolle_check;
ALTER TABLE sso_gruppen ADD CONSTRAINT sso_gruppen_rolle_check CHECK (rolle IN
  ('verwaltung', 'bildschirme_pflegen', 'redaktion', 'notfall', 'lokale_redaktion',
   'wegweiser_schalten'));
ALTER TABLE rollen_zuweisungen DROP CONSTRAINT rollen_zuweisungen_rolle_check;
ALTER TABLE rollen_zuweisungen ADD CONSTRAINT rollen_zuweisungen_rolle_check CHECK (rolle IN
  ('verwaltung', 'bildschirme_pflegen', 'redaktion', 'notfall', 'lokale_redaktion',
   'wegweiser_schalten'));
ALTER TABLE playlists DROP COLUMN hinweise;
UPDATE bereiche SET funktionen = array_remove(funktionen, 'hinweise');
ALTER TABLE bereiche DROP CONSTRAINT bereiche_funktionen_check;
ALTER TABLE bereiche ADD CONSTRAINT bereiche_funktionen_check
  CHECK (funktionen <@ ARRAY['seiten', 'wegweiser', 'kampagnen', 'fokus', 'auswahl', 'monat']);
DELETE FROM folien WHERE vorlage = 'hinweis';
ALTER TABLE folien DROP CONSTRAINT folien_vorlage_check;
ALTER TABLE folien ADD CONSTRAINT folien_vorlage_check
  CHECK (vorlage IN ('fokus', 'auswahl', 'monat'));
