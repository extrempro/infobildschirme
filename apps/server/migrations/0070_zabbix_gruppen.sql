-- Up Migration

-- Zabbix-Host-Gruppen (ab 0.119.0, Spezifikation 8.3): Katalog der Host-Gruppen mit überwachten
-- Hosts für die Auswahl auf den Folien „Host-Gruppen“ und „Engpässe“. Der Worker lädt ihn mit
-- dem übrigen Katalog alle 15 Minuten (höchstens 2.000 je Quelle).
CREATE TABLE datenquellen_gruppen (
  datenquelle_id uuid NOT NULL,
  bereich_id     uuid NOT NULL,
  groupid        text NOT NULL CHECK (groupid ~ '^[0-9]{1,20}$'),
  name           text NOT NULL CHECK (length(name) <= 120),
  PRIMARY KEY (datenquelle_id, groupid),
  FOREIGN KEY (datenquelle_id, bereich_id) REFERENCES datenquellen (id, bereich_id) ON DELETE CASCADE
);
ALTER TABLE datenquellen_gruppen ENABLE ROW LEVEL SECURITY;
CREATE POLICY datenquellen_gruppen_bereich ON datenquellen_gruppen FOR SELECT TO signage_rw
  USING (bereich_id = ANY (app_bereiche()));
CREATE POLICY datenquellen_gruppen_worker ON datenquellen_gruppen FOR ALL TO signage_jobs USING (true) WITH CHECK (true);
GRANT SELECT ON datenquellen_gruppen TO signage_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON datenquellen_gruppen TO signage_jobs;

-- Down Migration

DROP TABLE IF EXISTS datenquellen_gruppen;
