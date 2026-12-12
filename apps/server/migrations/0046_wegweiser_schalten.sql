-- Up Migration

-- Rolle „Wegweiser schalten“ (ab 0.74.0, Entscheidung 12/2026): je Bereich; sieht nur die
-- Wegweiser ihres Bereichs, schaltet Symbole von Hand (für alle oder einen Bildschirm) und
-- pflegt deren Zeitpläne. Aufbau, Abschaltzeit, Zuordnung und Löschen bleiben der Redaktion.
-- Eigener Kontext `app.schalt_bereiche` statt `app.bereiche`: Damit gelten die Richtlinien
-- aller übrigen Tabellen (Medien, Playlists, Zeitpläne …) für diese Rolle nicht.

ALTER TABLE rollen_zuweisungen DROP CONSTRAINT rollen_zuweisungen_rolle_check;
ALTER TABLE rollen_zuweisungen ADD CONSTRAINT rollen_zuweisungen_rolle_check CHECK (rolle IN
  ('verwaltung', 'bildschirme_pflegen', 'redaktion', 'notfall', 'lokale_redaktion',
   'wegweiser_schalten'));
ALTER TABLE sso_gruppen DROP CONSTRAINT sso_gruppen_rolle_check;
ALTER TABLE sso_gruppen ADD CONSTRAINT sso_gruppen_rolle_check CHECK (rolle IN
  ('verwaltung', 'bildschirme_pflegen', 'redaktion', 'notfall', 'lokale_redaktion',
   'wegweiser_schalten'));

CREATE FUNCTION app_schalt_bereiche() RETURNS uuid[]
  LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT coalesce(nullif(current_setting('app.schalt_bereiche', true), '')::uuid[], '{}'::uuid[]) $$;
GRANT EXECUTE ON FUNCTION app_schalt_bereiche() TO signage_rw;

-- Lesen: alles eines Wegweisers im Bereich, dazu die Bildschirme, die einen Wegweiser zeigen.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['wegweiser', 'wegweiser_ebenen', 'wegweiser_symbole', 'wegweiser_regeln', 'wegweiser_abweichungen'] LOOP
    EXECUTE format('CREATE POLICY %I ON %I FOR SELECT TO signage_rw USING (bereich_id = ANY (app_schalt_bereiche()))', t || '_schalten_sicht', t);
  END LOOP;
END $$;
CREATE POLICY bildschirme_schalten_sicht ON bildschirme FOR SELECT TO signage_rw
  USING (wegweiser_id IS NOT NULL AND bereich_id = ANY (app_schalt_bereiche()));
CREATE POLICY bereiche_schalten_sicht ON bereiche FOR SELECT TO signage_rw
  USING (id = ANY (app_schalt_bereiche()));

-- Schalten: Symbol für alle (nur „hand“ und „geschaltet_am“, siehe Trigger), Abweichungen je
-- Bildschirm, Zeitpläne anlegen und entfernen.
CREATE POLICY wegweiser_symbole_schalten ON wegweiser_symbole FOR UPDATE TO signage_rw
  USING (bereich_id = ANY (app_schalt_bereiche()))
  WITH CHECK (bereich_id = ANY (app_schalt_bereiche()));
CREATE POLICY wegweiser_abweichungen_schalten ON wegweiser_abweichungen FOR ALL TO signage_rw
  USING (bereich_id = ANY (app_schalt_bereiche()))
  WITH CHECK (bereich_id = ANY (app_schalt_bereiche()));
CREATE POLICY wegweiser_regeln_schalten_neu ON wegweiser_regeln FOR INSERT TO signage_rw
  WITH CHECK (bereich_id = ANY (app_schalt_bereiche()));
CREATE POLICY wegweiser_regeln_schalten_weg ON wegweiser_regeln FOR DELETE TO signage_rw
  USING (bereich_id = ANY (app_schalt_bereiche()));

-- Ohne Redaktionsrecht im Bereich ändert ein Update am Symbol nur den Schaltzustand.
CREATE FUNCTION wegweiser_symbol_nur_schalten() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NOT (OLD.bereich_id = ANY (app_bereiche()))
     AND (to_jsonb(NEW) - 'hand' - 'geschaltet_am') IS DISTINCT FROM (to_jsonb(OLD) - 'hand' - 'geschaltet_am') THEN
    RAISE EXCEPTION 'Nur Schalten erlaubt' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER wegweiser_symbole_nur_schalten BEFORE UPDATE ON wegweiser_symbole
  FOR EACH ROW EXECUTE FUNCTION wegweiser_symbol_nur_schalten();

-- Protokoll: nur die Einträge des Schaltens im eigenen Bereich.
CREATE POLICY audit_schalten ON audit_log FOR INSERT TO signage_rw
  WITH CHECK (bereich_id = ANY (app_schalt_bereiche())
              AND aktion IN ('wegweiser_geschaltet', 'wegweiser_angeglichen',
                             'wegweiser_regel_angelegt', 'wegweiser_regel_geloescht'));

-- Down Migration

DROP POLICY audit_schalten ON audit_log;
DROP TRIGGER wegweiser_symbole_nur_schalten ON wegweiser_symbole;
DROP FUNCTION wegweiser_symbol_nur_schalten();
DROP POLICY wegweiser_regeln_schalten_weg ON wegweiser_regeln;
DROP POLICY wegweiser_regeln_schalten_neu ON wegweiser_regeln;
DROP POLICY wegweiser_abweichungen_schalten ON wegweiser_abweichungen;
DROP POLICY wegweiser_symbole_schalten ON wegweiser_symbole;
DROP POLICY bereiche_schalten_sicht ON bereiche;
DROP POLICY bildschirme_schalten_sicht ON bildschirme;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['wegweiser', 'wegweiser_ebenen', 'wegweiser_symbole', 'wegweiser_regeln', 'wegweiser_abweichungen'] LOOP
    EXECUTE format('DROP POLICY %I ON %I', t || '_schalten_sicht', t);
  END LOOP;
END $$;
DROP FUNCTION app_schalt_bereiche();
DELETE FROM rollen_zuweisungen WHERE rolle = 'wegweiser_schalten';
DELETE FROM sso_gruppen WHERE rolle = 'wegweiser_schalten';
ALTER TABLE sso_gruppen DROP CONSTRAINT sso_gruppen_rolle_check;
ALTER TABLE sso_gruppen ADD CONSTRAINT sso_gruppen_rolle_check CHECK (rolle IN
  ('verwaltung', 'bildschirme_pflegen', 'redaktion', 'notfall', 'lokale_redaktion'));
ALTER TABLE rollen_zuweisungen DROP CONSTRAINT rollen_zuweisungen_rolle_check;
ALTER TABLE rollen_zuweisungen ADD CONSTRAINT rollen_zuweisungen_rolle_check CHECK (rolle IN
  ('verwaltung', 'bildschirme_pflegen', 'redaktion', 'notfall', 'lokale_redaktion'));
