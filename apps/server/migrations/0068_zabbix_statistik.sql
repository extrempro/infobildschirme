-- Up Migration

-- Zabbix-Statistik (ab 0.114.0, Spezifikation 8.3): Verlauf einzelner Werte (Items) als Linie.
-- Das Token bleibt beim Worker: Er legt einen Katalog der Zahlen-Items an, aus dem die
-- Redaktion wählt, und holt jede Minute die Reihen der Items, die Folien zeigen.

-- Katalog der Items (nur Zahlen: value_type 0 = Gleitkomma, 3 = Ganzzahl), höchstens 5.000
-- je Quelle, alle 15 Minuten neu.
CREATE TABLE datenquellen_items (
  datenquelle_id uuid NOT NULL,
  bereich_id     uuid NOT NULL,
  itemid         text NOT NULL CHECK (itemid ~ '^[0-9]{1,20}$'),
  host           text NOT NULL CHECK (length(host) <= 120),
  name           text NOT NULL CHECK (length(name) <= 200),
  schluessel     text NOT NULL CHECK (length(schluessel) <= 255),
  einheit        text NOT NULL DEFAULT '' CHECK (length(einheit) <= 20),
  wertart        smallint NOT NULL CHECK (wertart IN (0, 3)),
  PRIMARY KEY (datenquelle_id, itemid),
  FOREIGN KEY (datenquelle_id, bereich_id) REFERENCES datenquellen (id, bereich_id) ON DELETE CASCADE
);
CREATE INDEX datenquellen_items_host ON datenquellen_items (datenquelle_id, host, name);
ALTER TABLE datenquellen_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY datenquellen_items_bereich ON datenquellen_items FOR SELECT TO signage_rw
  USING (bereich_id = ANY (app_bereiche()));
CREATE POLICY datenquellen_items_worker ON datenquellen_items FOR ALL TO signage_jobs USING (true) WITH CHECK (true);
GRANT SELECT ON datenquellen_items TO signage_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON datenquellen_items TO signage_jobs;

-- Reihen der genutzten Items je Zeitraum: Punkte [[Unix-Sekunden, Wert], …], höchstens 120.
CREATE TABLE datenquellen_reihen (
  datenquelle_id uuid NOT NULL,
  bereich_id     uuid NOT NULL,
  itemid         text NOT NULL CHECK (itemid ~ '^[0-9]{1,20}$'),
  zeitraum       text NOT NULL CHECK (zeitraum IN ('6h', '24h', '7d')),
  punkte         jsonb NOT NULL CHECK (jsonb_typeof(punkte) = 'array' AND jsonb_array_length(punkte) <= 120),
  stand_am       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (datenquelle_id, itemid, zeitraum),
  FOREIGN KEY (datenquelle_id, bereich_id) REFERENCES datenquellen (id, bereich_id) ON DELETE CASCADE
);
ALTER TABLE datenquellen_reihen ENABLE ROW LEVEL SECURITY;
CREATE POLICY datenquellen_reihen_bereich ON datenquellen_reihen FOR SELECT TO signage_rw
  USING (bereich_id = ANY (app_bereiche()));
CREATE POLICY datenquellen_reihen_worker ON datenquellen_reihen FOR ALL TO signage_jobs USING (true) WITH CHECK (true);
GRANT SELECT ON datenquellen_reihen TO signage_rw;
GRANT SELECT, INSERT, UPDATE, DELETE ON datenquellen_reihen TO signage_jobs;

ALTER TABLE datenquellen ADD COLUMN items_am timestamptz;
GRANT UPDATE (items_am) ON datenquellen TO signage_jobs;

-- Live-Daten (/v1/live) mit Reihen: je Quelle die Reihen der Items, die Statistik-Folien im
-- Manifest des Bildschirms zeigen (Item und Zeitraum aus dem Manifest).
DROP FUNCTION gateway_live(uuid);
CREATE FUNCTION gateway_live(p_player uuid) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    WITH m AS (
      SELECT mf.inhalt::jsonb AS j
        FROM player p JOIN manifeste mf ON mf.bildschirm_id = p.bildschirm_id
       WHERE p.id = p_player AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL
    ),
    folien AS (
      SELECT f
        FROM m, jsonb_path_query(m.j, '$.playlists[*].folien[*] ? (@.vorlage == "zabbix")') AS f
    ),
    gewuenscht AS (
      SELECT DISTINCT f ->> 'quelle' AS quelle, i #>> '{}' AS itemid, f ->> 'zeitraum' AS zeitraum
        FROM folien, jsonb_array_elements(coalesce(f -> 'items', '[]'::jsonb)) AS i
       WHERE f ->> 'ansicht' = 'statistik'
    )
    SELECT coalesce(jsonb_object_agg(d.id, jsonb_build_object(
             'name', d.name,
             'stand', d.stand,
             'stand_am', d.stand_am,
             'fehler', d.letzter_fehler,
             'reihen', (
               SELECT coalesce(jsonb_object_agg(r.itemid || '|' || r.zeitraum, jsonb_build_object(
                        'host', it.host, 'name', it.name, 'einheit', it.einheit,
                        'punkte', r.punkte, 'stand_am', r.stand_am)), '{}'::jsonb)
                 FROM gewuenscht g
                 JOIN datenquellen_reihen r ON r.datenquelle_id = d.id AND r.itemid = g.itemid
                                           AND r.zeitraum = g.zeitraum
                 JOIN datenquellen_items it ON it.datenquelle_id = d.id AND it.itemid = r.itemid
                WHERE g.quelle = d.id::text))), '{}'::jsonb)
      FROM datenquellen d
     WHERE d.id::text IN (SELECT f ->> 'quelle' FROM folien)
  $$;
REVOKE ALL ON FUNCTION gateway_live(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION gateway_live(uuid) TO signage_gateway;

-- Down Migration

DROP FUNCTION gateway_live(uuid);
CREATE FUNCTION gateway_live(p_player uuid) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
    SELECT coalesce(jsonb_object_agg(d.id, jsonb_build_object(
             'name', d.name,
             'stand', d.stand,
             'stand_am', d.stand_am,
             'fehler', d.letzter_fehler)), '{}'::jsonb)
      FROM player p
      JOIN manifeste m ON m.bildschirm_id = p.bildschirm_id
      JOIN datenquellen d ON d.id::text IN (
             SELECT q #>> '{}'
               FROM jsonb_path_query(m.inhalt::jsonb,
                      '$.playlists[*].folien[*] ? (@.vorlage == "zabbix").quelle') AS q)
     WHERE p.id = p_player AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL
  $$;
REVOKE ALL ON FUNCTION gateway_live(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION gateway_live(uuid) TO signage_gateway;
ALTER TABLE datenquellen DROP COLUMN items_am;
DROP TABLE IF EXISTS datenquellen_reihen;
DROP TABLE IF EXISTS datenquellen_items;
