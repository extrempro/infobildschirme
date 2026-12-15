// Live figures for the previews (spec 8.3): like the gateway's /v1/live, but read with the
// person's rights (Row Level Security) – only sources of their areas.
import type { Live, Manifest, ZabbixReihe } from '@infobildschirme/manifest';
import type { PoolClient } from 'pg';

/** Zabbix slides of a manifest. */
function zabbixFolien(m: Manifest) {
  return m.playlists.flatMap((p) =>
    p.folien.flatMap((f) => (f.art === 'vorlage' && f.vorlage === 'zabbix' ? [f] : [])),
  );
}

/** Sources of the Zabbix slides of a manifest. */
export function zabbixQuellenIm(m: Manifest): string[] {
  return [...new Set(zabbixFolien(m).map((f) => f.quelle))];
}

/** Series the „Statistik“ slides of a manifest show: source, item, period. */
export function zabbixReihenIm(
  m: Manifest,
): { quelle: string; itemid: string; zeitraum: string }[] {
  const s = new Map<string, { quelle: string; itemid: string; zeitraum: string }>();
  for (const f of zabbixFolien(m)) {
    if (f.ansicht !== 'statistik' || !f.zeitraum) continue;
    for (const itemid of f.items ?? []) {
      s.set(`${f.quelle}|${itemid}|${f.zeitraum}`, {
        quelle: f.quelle,
        itemid,
        zeitraum: f.zeitraum,
      });
    }
  }
  return [...s.values()];
}

interface Zeile {
  id: string;
  name: string;
  stand: Live['quellen'][string]['stand'];
  stand_am: Date | null;
  letzter_fehler: string | null;
}

export async function liveFuer(c: PoolClient, m: Manifest, jetzt = new Date()): Promise<Live> {
  const ids = zabbixQuellenIm(m);
  const quellen: Live['quellen'] = {};
  if (ids.length === 0) return { abgerufen_am: jetzt.toISOString(), quellen };
  const { rows } = await c.query<Zeile>(
    `SELECT id, name, stand, stand_am, letzter_fehler FROM datenquellen WHERE id = ANY ($1::uuid[])`,
    [ids],
  );
  const gewuenscht = zabbixReihenIm(m);
  const reihen = gewuenscht.length
    ? (
        await c.query<{
          quelle: string;
          itemid: string;
          zeitraum: string;
          host: string;
          name: string;
          einheit: string;
          punkte: ZabbixReihe['punkte'];
          stand_am: Date;
        }>(
          `SELECT r.datenquelle_id::text AS quelle, r.itemid, r.zeitraum, i.host, i.name, i.einheit,
                  r.punkte, r.stand_am
             FROM jsonb_to_recordset($1::jsonb) AS g(quelle text, itemid text, zeitraum text)
             JOIN datenquellen_reihen r ON r.datenquelle_id::text = g.quelle AND r.itemid = g.itemid
                                       AND r.zeitraum = g.zeitraum
             JOIN datenquellen_items i ON i.datenquelle_id = r.datenquelle_id AND i.itemid = r.itemid`,
          [JSON.stringify(gewuenscht)],
        )
      ).rows
    : [];
  for (const r of rows) {
    const eigene = reihen.filter((x) => x.quelle === r.id);
    quellen[r.id] = {
      name: r.name,
      stand: r.stand,
      stand_am: r.stand_am?.toISOString() ?? null,
      fehler: r.letzter_fehler,
      ...(eigene.length
        ? {
            reihen: Object.fromEntries(
              eigene.map((x) => [
                `${x.itemid}|${x.zeitraum}`,
                {
                  host: x.host,
                  name: x.name,
                  einheit: x.einheit,
                  punkte: x.punkte,
                  stand_am: x.stand_am.toISOString(),
                },
              ]),
            ),
          }
        : {}),
    };
  }
  return { abgerufen_am: jetzt.toISOString(), quellen };
}
