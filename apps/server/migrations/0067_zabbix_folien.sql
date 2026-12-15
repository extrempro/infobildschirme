-- Up Migration

-- Vorlage „Zabbix“ (ab 0.113.0, Spezifikation 8.3): eine Folie mit Zahlen einer Datenquelle
-- desselben Bereichs. Der Fremdschlüssel über (id, bereich_id) hält beide im selben Bereich;
-- eine genutzte Datenquelle lässt sich nicht löschen.
ALTER TABLE folien DROP CONSTRAINT folien_vorlage_check;
ALTER TABLE folien ADD CONSTRAINT folien_vorlage_check
  CHECK (vorlage IN ('fokus', 'auswahl', 'monat', 'zabbix'));
ALTER TABLE folien ADD COLUMN datenquelle_id uuid;
ALTER TABLE folien ADD CONSTRAINT folien_datenquelle_fk
  FOREIGN KEY (datenquelle_id, bereich_id) REFERENCES datenquellen (id, bereich_id);
ALTER TABLE folien ADD CONSTRAINT folien_datenquelle_check
  CHECK ((coalesce(vorlage, '') = 'zabbix') = (datenquelle_id IS NOT NULL));
CREATE INDEX folien_datenquelle ON folien (datenquelle_id) WHERE datenquelle_id IS NOT NULL;

-- Live-Daten für den Player (/v1/live): der letzte Stand der Datenquellen, die das Manifest
-- seines Bildschirms nennt. Das Manifest baut der Server, es nennt nur erlaubte Quellen
-- (auch die eines mitgenutzten Bereichs). Kein Token, keine Adresse.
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

-- Down Migration

DROP FUNCTION IF EXISTS gateway_live(uuid);
DELETE FROM playlist_folien pf USING folien f WHERE f.id = pf.folie_id AND f.vorlage = 'zabbix';
DELETE FROM folien WHERE vorlage = 'zabbix';
DROP INDEX IF EXISTS folien_datenquelle;
ALTER TABLE folien DROP CONSTRAINT folien_datenquelle_check;
ALTER TABLE folien DROP CONSTRAINT folien_datenquelle_fk;
ALTER TABLE folien DROP COLUMN datenquelle_id;
ALTER TABLE folien DROP CONSTRAINT folien_vorlage_check;
ALTER TABLE folien ADD CONSTRAINT folien_vorlage_check
  CHECK (vorlage IN ('fokus', 'auswahl', 'monat'));
