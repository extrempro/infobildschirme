// Live figures for the previews (spec 8.3): like the gateway's /v1/live, but read with the
// person's rights (Row Level Security) – only sources of their areas.
import type { Live, Manifest } from '@infobildschirme/manifest';
import type { PoolClient } from 'pg';

/** Sources of the Zabbix slides of a manifest. */
export function zabbixQuellenIm(m: Manifest): string[] {
  return [
    ...new Set(
      m.playlists.flatMap((p) =>
        p.folien.flatMap((f) => (f.art === 'vorlage' && f.vorlage === 'zabbix' ? [f.quelle] : [])),
      ),
    ),
  ];
}

interface Zeile {
  id: string;
  name: string;
  stand: Live['quellen'][string]['stand'];
  stand_am: Date | null;
  letzter_fehler: string | null;
}

export async function liveFuer(c: PoolClient, ids: string[], jetzt = new Date()): Promise<Live> {
  const quellen: Live['quellen'] = {};
  if (ids.length > 0) {
    const { rows } = await c.query<Zeile>(
      `SELECT id, name, stand, stand_am, letzter_fehler FROM datenquellen WHERE id = ANY ($1::uuid[])`,
      [ids],
    );
    for (const r of rows) {
      quellen[r.id] = {
        name: r.name,
        stand: r.stand,
        stand_am: r.stand_am?.toISOString() ?? null,
        fehler: r.letzter_fehler,
      };
    }
  }
  return { abgerufen_am: jetzt.toISOString(), quellen };
}
