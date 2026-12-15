-- Up Migration

-- Weitere Datenquellen (ab 0.112.0): eine Liste je Bereich, zuerst die Art „zabbix“ (Monitoring
-- über die JSON-RPC-API). Der Spielplan bleibt vorerst eigenständig. Zugangsdaten stehen nie in
-- der Datenbank: `geheimnis` ist nur der Name eines Docker-Secrets, das der Worker liest.
CREATE TABLE datenquellen (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nummer        integer GENERATED ALWAYS AS IDENTITY UNIQUE,
  bereich_id    uuid NOT NULL REFERENCES bereiche (id),
  art           text NOT NULL CHECK (art IN ('zabbix')),
  name          text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  adresse       text NOT NULL CHECK (length(adresse) BETWEEN 8 AND 1000 AND adresse ~ '^https?://'),
  geheimnis     text NOT NULL CHECK (geheimnis ~ '^[a-z0-9][a-z0-9_.-]{0,63}$'),
  aktiv         boolean NOT NULL DEFAULT true,
  erstellt_am   timestamptz NOT NULL DEFAULT now(),
  -- letzter guter Stand (vom Worker), z. B. Version, Zahl der Hosts, Probleme nach Schweregrad
  stand         jsonb,
  stand_am      timestamptz,
  letzter_abruf timestamptz,
  letzter_fehler text CHECK (length(letzter_fehler) <= 300),
  UNIQUE (id, bereich_id)
);
ALTER TABLE datenquellen ENABLE ROW LEVEL SECURITY;
CREATE POLICY datenquellen_bereich ON datenquellen FOR ALL TO signage_rw
  USING (bereich_id = ANY (app_bereiche()))
  WITH CHECK (bereich_id = ANY (app_bereiche()));
CREATE POLICY datenquellen_worker ON datenquellen FOR ALL TO signage_jobs USING (true) WITH CHECK (true);
GRANT SELECT, DELETE ON datenquellen TO signage_rw;
GRANT INSERT (bereich_id, art, name, adresse, geheimnis, aktiv) ON datenquellen TO signage_rw;
GRANT UPDATE (name, adresse, geheimnis, aktiv) ON datenquellen TO signage_rw;
GRANT SELECT ON datenquellen TO signage_jobs;
GRANT UPDATE (stand, stand_am, letzter_abruf, letzter_fehler) ON datenquellen TO signage_jobs;

CREATE TABLE datenquellen_abrufe (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  datenquelle_id uuid NOT NULL,
  bereich_id     uuid NOT NULL,
  zeit           timestamptz NOT NULL DEFAULT now(),
  ergebnis       text NOT NULL CHECK (ergebnis IN ('ok', 'fehler')),
  meldung        text CHECK (length(meldung) <= 300),
  dauer_ms       integer CHECK (dauer_ms >= 0),
  FOREIGN KEY (datenquelle_id, bereich_id) REFERENCES datenquellen (id, bereich_id) ON DELETE CASCADE
);
CREATE INDEX datenquellen_abrufe_quelle_idx ON datenquellen_abrufe (datenquelle_id, zeit DESC);
CREATE INDEX datenquellen_abrufe_zeit_idx ON datenquellen_abrufe (zeit);
ALTER TABLE datenquellen_abrufe ENABLE ROW LEVEL SECURITY;
CREATE POLICY datenquellen_abrufe_bereich ON datenquellen_abrufe FOR SELECT TO signage_rw
  USING (bereich_id = ANY (app_bereiche()));
CREATE POLICY datenquellen_abrufe_worker ON datenquellen_abrufe FOR ALL TO signage_jobs USING (true) WITH CHECK (true);
GRANT SELECT ON datenquellen_abrufe TO signage_rw;
GRANT SELECT, INSERT, DELETE ON datenquellen_abrufe TO signage_jobs;

-- „Jetzt abrufen“ aus der Verwaltung: weckt den Worker.
CREATE FUNCTION datenquelle_abruf_anfordern() RETURNS void
  LANGUAGE sql SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$ SELECT pg_notify('signage_datenquellen', '') $$;
REVOKE ALL ON FUNCTION datenquelle_abruf_anfordern() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION datenquelle_abruf_anfordern() TO signage_rw;

-- Down Migration

DROP FUNCTION IF EXISTS datenquelle_abruf_anfordern();
DROP TABLE IF EXISTS datenquellen_abrufe;
DROP TABLE IF EXISTS datenquellen;
