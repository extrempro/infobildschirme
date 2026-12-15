-- Up Migration

-- Zabbix-Karten (ab 0.115.0, Spezifikation 8.3): eigene Karten mit Hosts aus Zabbix. Der Worker
-- legt einen Katalog der überwachten Hosts an (alle 15 Minuten, höchstens 5.000 je Quelle);
-- der Zustand je Host kommt mit dem Stand der Quelle.
CREATE TABLE datenquellen_hosts (
  datenquelle_id uuid NOT NULL,
  bereich_id     uuid NOT NULL,
  hostid         text NOT NULL CHECK (hostid ~ '^[0-9]{1,20}$'),
  name           text NOT NULL CHECK (length(name) <= 120),
  PRIMARY KEY (datenquelle_id, hostid),
  FOREIGN KEY (datenquelle_id, bereich_id) REFERENCES datenquellen (id, bereich_id) ON DELETE CASCADE
);
CREATE INDEX datenquellen_hosts_name ON datenquellen_hosts (datenquelle_id, name);
ALTER TABLE datenquellen_hosts ENABLE ROW LEVEL SECURITY;
CREATE POLICY datenquellen_hosts_bereich ON datenquellen_hosts FOR SELECT TO signage_rw
  USING (bereich_id = ANY (app_bereiche()));
CREATE POLICY datenquellen_hosts_worker ON datenquellen_hosts FOR ALL TO signage_jobs USING (true) WITH CHECK (true);
GRANT SELECT ON datenquellen_hosts TO signage_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON datenquellen_hosts TO signage_jobs;

-- Down Migration

DROP TABLE IF EXISTS datenquellen_hosts;
