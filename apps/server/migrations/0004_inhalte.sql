-- Up Migration

-- Inhalte (Spec 7.1, 7.2, 9, 6.7): Medien, Folien, Playlists, Zeitplan-Einträge, Manifeste.

-- Dateien werden nach ihrem Inhalt (SHA-256) abgelegt und von Medien und Varianten geteilt.
-- Keine Bereichsspalte: Zugriff nur über die Medien des eigenen Bereichs.
CREATE TABLE dateien (
  sha256       text PRIMARY KEY CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  mime         text NOT NULL CHECK (mime ~ '^(image|video)/[a-z0-9.+-]{1,40}$'),
  groesse      bigint NOT NULL CHECK (groesse > 0),
  breite       integer CHECK (breite > 0),
  hoehe        integer CHECK (hoehe > 0),
  dauer_ms     integer CHECK (dauer_ms > 0),
  erstellt_am  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE medien (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nummer        integer GENERATED ALWAYS AS IDENTITY UNIQUE,
  bereich_id    uuid NOT NULL REFERENCES bereiche (id),
  name          text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  art           text NOT NULL CHECK (art IN ('bild', 'video')),
  original      text NOT NULL REFERENCES dateien (sha256),
  status        text NOT NULL DEFAULT 'neu' CHECK (status IN ('neu', 'in_arbeit', 'fertig', 'fehler')),
  -- Meldung für die Oberfläche (kein Rohtext von Ausnahmen)
  fehler        text CHECK (length(fehler) <= 300),
  -- Fokuspunkt für die Ausschnitte quer/hoch, 0 … 1 von links/oben
  fokus_x       real NOT NULL DEFAULT 0.5 CHECK (fokus_x BETWEEN 0 AND 1),
  fokus_y       real NOT NULL DEFAULT 0.5 CHECK (fokus_y BETWEEN 0 AND 1),
  erstellt_von  uuid,
  erstellt_am   timestamptz NOT NULL DEFAULT now(),
  geaendert_am  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, bereich_id)
);
CREATE INDEX medien_bereich_idx ON medien (bereich_id, erstellt_am DESC);
CREATE INDEX medien_original_idx ON medien (original);

-- Abspielfassungen: Bilder quer und hoch, Videos in ihrer Ausrichtung, dazu eine Vorschau.
CREATE TABLE medien_varianten (
  medium_id  uuid NOT NULL REFERENCES medien (id) ON DELETE CASCADE,
  art        text NOT NULL CHECK (art IN ('quer', 'hoch', 'vorschau')),
  sha256     text NOT NULL REFERENCES dateien (sha256),
  PRIMARY KEY (medium_id, art)
);
CREATE INDEX medien_varianten_datei_idx ON medien_varianten (sha256);

CREATE TABLE folien (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bereich_id   uuid NOT NULL,
  art          text NOT NULL CHECK (art IN ('bild', 'video')),
  medium_id    uuid NOT NULL,
  -- Anzeigedauer; leer bei Videos = Länge des Videos
  dauer_ms     integer CHECK (dauer_ms BETWEEN 1000 AND 3600000),
  erstellt_am  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, bereich_id),
  FOREIGN KEY (medium_id, bereich_id) REFERENCES medien (id, bereich_id),
  CHECK (art = 'video' OR dauer_ms IS NOT NULL)
);
CREATE INDEX folien_medium_idx ON folien (medium_id);

CREATE TABLE playlists (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nummer        integer GENERATED ALWAYS AS IDENTITY UNIQUE,
  bereich_id    uuid NOT NULL REFERENCES bereiche (id),
  name          text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  ausrichtung   text NOT NULL DEFAULT 'beides' CHECK (ausrichtung IN ('quer', 'hoch', 'beides')),
  erstellt_von  uuid,
  erstellt_am   timestamptz NOT NULL DEFAULT now(),
  geaendert_am  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (bereich_id, name),
  UNIQUE (id, bereich_id)
);

CREATE TABLE playlist_folien (
  playlist_id  uuid NOT NULL,
  folie_id     uuid NOT NULL,
  bereich_id   uuid NOT NULL,
  position     integer NOT NULL CHECK (position >= 0),
  PRIMARY KEY (playlist_id, folie_id),
  -- Beim Tauschen mit den Pfeil-Knöpfen erst am Ende der Transaktion prüfen
  CONSTRAINT playlist_folien_position_key UNIQUE (playlist_id, position) DEFERRABLE INITIALLY IMMEDIATE,
  FOREIGN KEY (playlist_id, bereich_id) REFERENCES playlists (id, bereich_id) ON DELETE CASCADE,
  FOREIGN KEY (folie_id, bereich_id) REFERENCES folien (id, bereich_id) ON DELETE CASCADE
);
CREATE INDEX playlist_folien_folie_idx ON playlist_folien (folie_id);

-- Zeitplan (Spec 9.1). Etappe 1: Standard mit fester Uhrzeit; Sonder und Spielplan folgen.
CREATE TABLE zeitplan_eintraege (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bereich_id    uuid NOT NULL,
  gruppe_id     uuid NOT NULL,
  playlist_id   uuid NOT NULL,
  art           text NOT NULL DEFAULT 'standard' CHECK (art IN ('standard')),
  modus         text NOT NULL DEFAULT 'fest' CHECK (modus IN ('fest')),
  tage          smallint[] NOT NULL
                  CHECK (cardinality(tage) BETWEEN 1 AND 7 AND tage <@ '{1,2,3,4,5,6,7}'::smallint[]),
  von           time NOT NULL,
  -- 24:00 = Mitternacht am Ende des Tages; Ende vor Beginn = über Mitternacht
  bis           time NOT NULL,
  gueltig_ab    date,
  gueltig_bis   date,
  erstellt_von  uuid,
  erstellt_am   timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (gruppe_id, bereich_id) REFERENCES gruppen (id, bereich_id) ON DELETE CASCADE,
  FOREIGN KEY (playlist_id, bereich_id) REFERENCES playlists (id, bereich_id),
  CHECK (von <> bis AND von < '24:00'),
  CHECK (gueltig_ab IS NULL OR gueltig_bis IS NULL OR gueltig_ab <= gueltig_bis)
);
CREATE INDEX zeitplan_gruppe_idx ON zeitplan_eintraege (gruppe_id);
CREATE INDEX zeitplan_playlist_idx ON zeitplan_eintraege (playlist_id);

-- Abschaltzeit: Beginn und Ende müssen sich unterscheiden.
ALTER TABLE gruppen ADD CONSTRAINT gruppen_abschalt_check
  CHECK (abschalt_von IS NULL OR abschalt_von <> abschalt_bis);

-- Aktuelles, signiertes Manifest je Bildschirm (Spec 6.7).
CREATE TABLE manifeste (
  bildschirm_id  uuid PRIMARY KEY REFERENCES bildschirme (id) ON DELETE CASCADE,
  version        text NOT NULL CHECK (version ~ '^[0-9a-f]{32}$'),
  inhalt         text NOT NULL,
  signatur       text NOT NULL,
  zertifikat     text NOT NULL,
  erstellt_am    timestamptz NOT NULL DEFAULT now()
);

-- Neue Medien an den Worker melden (Umrechnen).
CREATE FUNCTION medien_melden() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'neu' THEN
    PERFORM pg_notify('signage_medien', NEW.id::text);
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER medien_neu AFTER INSERT OR UPDATE OF status ON medien
  FOR EACH ROW EXECUTE FUNCTION medien_melden();

-- Änderungen, die Manifeste betreffen, an den Worker melden (gebündelt: je Anweisung).
CREATE FUNCTION inhalte_melden() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('signage_inhalte', TG_TABLE_NAME);
  RETURN NULL;
END
$$;
CREATE TRIGGER playlists_geaendert AFTER INSERT OR UPDATE OR DELETE ON playlists
  FOR EACH STATEMENT EXECUTE FUNCTION inhalte_melden();
CREATE TRIGGER playlist_folien_geaendert AFTER INSERT OR UPDATE OR DELETE ON playlist_folien
  FOR EACH STATEMENT EXECUTE FUNCTION inhalte_melden();
CREATE TRIGGER folien_geaendert AFTER UPDATE ON folien
  FOR EACH STATEMENT EXECUTE FUNCTION inhalte_melden();
CREATE TRIGGER medien_varianten_geaendert AFTER INSERT OR UPDATE OR DELETE ON medien_varianten
  FOR EACH STATEMENT EXECUTE FUNCTION inhalte_melden();
CREATE TRIGGER zeitplan_geaendert AFTER INSERT OR UPDATE OR DELETE ON zeitplan_eintraege
  FOR EACH STATEMENT EXECUTE FUNCTION inhalte_melden();
CREATE TRIGGER gruppen_geaendert AFTER UPDATE ON gruppen
  FOR EACH STATEMENT EXECUTE FUNCTION inhalte_melden();
CREATE TRIGGER bildschirme_geaendert AFTER INSERT OR UPDATE OF gruppe_id, name, ausrichtung, aufloesung, ausgemustert_am
  ON bildschirme FOR EACH STATEMENT EXECUTE FUNCTION inhalte_melden();

-- Neue Manifest-Version an das Gateway melden.
CREATE FUNCTION manifest_melden() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.version IS DISTINCT FROM OLD.version THEN
    PERFORM pg_notify('signage_manifeste', NEW.bildschirm_id::text);
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER manifeste_neu AFTER INSERT OR UPDATE ON manifeste
  FOR EACH ROW EXECUTE FUNCTION manifest_melden();

-- Rechte der Anwendung
GRANT SELECT, INSERT ON dateien TO signage_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON medien, medien_varianten, folien, playlists, playlist_folien,
  zeitplan_eintraege TO signage_rw;
GRANT SELECT ON manifeste TO signage_rw;

-- Rechte des Workers: liest Inhalte über alle Bereiche, schreibt Varianten und Manifeste.
GRANT SELECT ON bereiche, gruppen, bildschirme, player, medien, medien_varianten, folien, playlists,
  playlist_folien, zeitplan_eintraege, dateien, manifeste TO signage_jobs;
GRANT INSERT, DELETE ON dateien TO signage_jobs;
GRANT UPDATE (status, fehler, geaendert_am) ON medien TO signage_jobs;
GRANT INSERT, UPDATE, DELETE ON medien_varianten TO signage_jobs;
GRANT INSERT, UPDATE, DELETE ON manifeste TO signage_jobs;

-- Row Level Security
ALTER TABLE medien ENABLE ROW LEVEL SECURITY;
CREATE POLICY medien_bereich ON medien FOR ALL TO signage_rw
  USING (bereich_id = ANY (app_bereiche()))
  WITH CHECK (bereich_id = ANY (app_bereiche()));
CREATE POLICY medien_worker ON medien FOR ALL TO signage_jobs USING (true) WITH CHECK (true);

ALTER TABLE medien_varianten ENABLE ROW LEVEL SECURITY;
CREATE POLICY varianten_bereich ON medien_varianten FOR ALL TO signage_rw
  USING (EXISTS (SELECT 1 FROM medien m WHERE m.id = medien_varianten.medium_id))
  WITH CHECK (EXISTS (SELECT 1 FROM medien m WHERE m.id = medien_varianten.medium_id));
CREATE POLICY varianten_worker ON medien_varianten FOR ALL TO signage_jobs USING (true) WITH CHECK (true);

ALTER TABLE folien ENABLE ROW LEVEL SECURITY;
CREATE POLICY folien_bereich ON folien FOR ALL TO signage_rw
  USING (bereich_id = ANY (app_bereiche()))
  WITH CHECK (bereich_id = ANY (app_bereiche()));
CREATE POLICY folien_worker ON folien FOR SELECT TO signage_jobs USING (true);

ALTER TABLE playlists ENABLE ROW LEVEL SECURITY;
CREATE POLICY playlists_bereich ON playlists FOR ALL TO signage_rw
  USING (bereich_id = ANY (app_bereiche()))
  WITH CHECK (bereich_id = ANY (app_bereiche()));
CREATE POLICY playlists_worker ON playlists FOR SELECT TO signage_jobs USING (true);

ALTER TABLE playlist_folien ENABLE ROW LEVEL SECURITY;
CREATE POLICY playlist_folien_bereich ON playlist_folien FOR ALL TO signage_rw
  USING (bereich_id = ANY (app_bereiche()))
  WITH CHECK (bereich_id = ANY (app_bereiche()));
CREATE POLICY playlist_folien_worker ON playlist_folien FOR SELECT TO signage_jobs USING (true);

ALTER TABLE zeitplan_eintraege ENABLE ROW LEVEL SECURITY;
CREATE POLICY zeitplan_bereich ON zeitplan_eintraege FOR ALL TO signage_rw
  USING (bereich_id = ANY (app_bereiche()))
  WITH CHECK (bereich_id = ANY (app_bereiche()));
CREATE POLICY zeitplan_worker ON zeitplan_eintraege FOR SELECT TO signage_jobs USING (true);

ALTER TABLE manifeste ENABLE ROW LEVEL SECURITY;
CREATE POLICY manifeste_sicht ON manifeste FOR SELECT TO signage_rw
  USING (EXISTS (SELECT 1 FROM bildschirme b WHERE b.id = manifeste.bildschirm_id));
CREATE POLICY manifeste_worker ON manifeste FOR ALL TO signage_jobs USING (true) WITH CHECK (true);

-- Der Worker liest Bildschirme, Gruppen, Bereiche und Player aller Bereiche.
CREATE POLICY bildschirme_worker ON bildschirme FOR SELECT TO signage_jobs USING (true);
CREATE POLICY gruppen_worker ON gruppen FOR SELECT TO signage_jobs USING (true);
CREATE POLICY bereiche_worker ON bereiche FOR SELECT TO signage_jobs USING (true);
CREATE POLICY player_worker ON player FOR SELECT TO signage_jobs USING (true);

-- Gateway: aktuelles Manifest des verbundenen Players.
CREATE FUNCTION gateway_manifest(p_player uuid)
  RETURNS TABLE (bildschirm_id uuid, version text, inhalt text, signatur text, zertifikat text,
                 erstellt_am timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    SELECT m.bildschirm_id, m.version, m.inhalt, m.signatur, m.zertifikat, m.erstellt_am
      FROM player p JOIN manifeste m ON m.bildschirm_id = p.bildschirm_id
     WHERE p.id = p_player AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL
  $$;

-- Gateway: aktiver Player eines Bildschirms (für die Meldung neuer Versionen).
CREATE FUNCTION gateway_player_von(p_bildschirm uuid) RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    SELECT id FROM player
     WHERE bildschirm_id = p_bildschirm AND gesperrt_am IS NULL AND ersetzt_am IS NULL
  $$;

REVOKE ALL ON FUNCTION gateway_manifest(uuid), gateway_player_von(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION gateway_manifest(uuid), gateway_player_von(uuid) TO signage_gateway;

-- Aufräumen (Spec 15.3): wartende Kopplungen nach 24 Stunden, abgelaufene Sitzungen und
-- Anmeldevorgänge. Läuft mit den Rechten des Eigentümers, nur für den Worker.
CREATE FUNCTION kopplungen_aufraeumen() RETURNS bigint
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
DECLARE
  n bigint;
BEGIN
  DELETE FROM kopplungen
   WHERE status IN ('wartend', 'abgelehnt') AND erstellt_am < now() - interval '24 hours';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END
$$;

CREATE FUNCTION anmeldung_aufraeumen(p_leerlauf_min integer) RETURNS bigint
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
DECLARE
  s bigint;
  v bigint;
BEGIN
  DELETE FROM sitzungen
   WHERE laeuft_ab < now() OR letzte_aktivitaet < now() - make_interval(mins => p_leerlauf_min);
  GET DIAGNOSTICS s = ROW_COUNT;
  DELETE FROM anmeldevorgaenge WHERE laeuft_ab < now();
  GET DIAGNOSTICS v = ROW_COUNT;
  RETURN s + v;
END
$$;

REVOKE ALL ON FUNCTION kopplungen_aufraeumen(), anmeldung_aufraeumen(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION kopplungen_aufraeumen(), anmeldung_aufraeumen(integer) TO signage_jobs;
GRANT SELECT ON einstellungen TO signage_jobs;

-- Down Migration

DROP FUNCTION IF EXISTS anmeldung_aufraeumen(integer), kopplungen_aufraeumen(),
  gateway_player_von(uuid), gateway_manifest(uuid);
DROP POLICY IF EXISTS player_worker ON player;
DROP POLICY IF EXISTS bereiche_worker ON bereiche;
DROP POLICY IF EXISTS gruppen_worker ON gruppen;
DROP POLICY IF EXISTS bildschirme_worker ON bildschirme;
DROP TRIGGER IF EXISTS bildschirme_geaendert ON bildschirme;
DROP TRIGGER IF EXISTS gruppen_geaendert ON gruppen;
DROP TABLE IF EXISTS manifeste, zeitplan_eintraege, playlist_folien, playlists, folien, medien_varianten,
  medien, dateien;
DROP FUNCTION IF EXISTS manifest_melden(), inhalte_melden(), medien_melden();
ALTER TABLE gruppen DROP CONSTRAINT IF EXISTS gruppen_abschalt_check;
