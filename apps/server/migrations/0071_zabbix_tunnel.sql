-- Up Migration

-- Zabbix-Standort-Verbindungen (ab 0.120.0, Spezifikation 8.3): Katalog der VPN-Tunnel aller
-- Firewalls mit dem Standort der Firewall (Host-Tag „standort“), für die Zuordnung von Hand im
-- Editor. Der Worker lädt ihn mit dem übrigen Katalog alle 15 Minuten (höchstens 2.000 je Quelle).
CREATE TABLE datenquellen_tunnel (
  datenquelle_id uuid NOT NULL,
  bereich_id     uuid NOT NULL,
  firewall       text NOT NULL CHECK (length(firewall) BETWEEN 1 AND 120),
  tunnel         text NOT NULL CHECK (length(tunnel) BETWEEN 1 AND 120),
  standort       text CHECK (length(standort) <= 60),
  PRIMARY KEY (datenquelle_id, firewall, tunnel),
  FOREIGN KEY (datenquelle_id, bereich_id) REFERENCES datenquellen (id, bereich_id) ON DELETE CASCADE
);
ALTER TABLE datenquellen_tunnel ENABLE ROW LEVEL SECURITY;
CREATE POLICY datenquellen_tunnel_bereich ON datenquellen_tunnel FOR SELECT TO signage_rw
  USING (bereich_id = ANY (app_bereiche()));
CREATE POLICY datenquellen_tunnel_worker ON datenquellen_tunnel FOR ALL TO signage_jobs USING (true) WITH CHECK (true);
GRANT SELECT ON datenquellen_tunnel TO signage_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON datenquellen_tunnel TO signage_jobs;

-- Down Migration

DROP TABLE IF EXISTS datenquellen_tunnel;
