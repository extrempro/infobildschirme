// Further data sources (0.112.0): a list per area, first the kind „zabbix“. The IT maintains
// them in Verwaltung › Datenquellen; the worker fetches every minute. Credentials never touch
// the database: `geheimnis` names a Docker secret that only the worker reads.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import { writeAudit } from './audit.ts';
import type { Handelnd } from './auth/einladungen.ts';
import { adressePruefen } from './spielplan/holen.ts';
import {
  hostsHolen,
  hoststatusHolen,
  katalogHolen,
  reihenHolen,
  standHolen,
  ZabbixFehler,
  type ZabbixStand,
  type ZabbixZugang,
  type Zeitraum,
} from './zabbix/api.ts';
import {
  engpaesseHolen,
  netzHolen,
  engpassSchluessel,
  firewallsHolen,
  gruppenBauen,
  gruppenHolen,
  standorteHolenAlle,
  wanHolen,
  wlanHolen,
  wlanVerlaufFortschreiben,
} from './zabbix/netz.ts';
import type { Holer } from './spielplan/holen.ts';

export class DatenquelleFehler extends Error {}

export const ARTEN = ['zabbix'] as const;
export type Art = (typeof ARTEN)[number];
export const ART_TEXT: Record<Art, { name: string; text: string }> = {
  zabbix: { name: 'Zabbix', text: 'Monitoring: Hosts und offene Probleme über die API.' },
};

export interface Datenquelle {
  id: string;
  kuerzel: string;
  bereich_id: string;
  bereich: string;
  art: Art;
  name: string;
  adresse: string;
  geheimnis: string;
  aktiv: boolean;
  stand: ZabbixStand | null;
  stand_am: Date | null;
  letzter_abruf: Date | null;
  letzter_fehler: string | null;
}

export const kuerzelDatenquelle = (n: number) => `D-${String(n).padStart(2, '0')}`;

const SELECT = `
  SELECT d.id, d.nummer, d.bereich_id, b.name AS bereich, d.art, d.name, d.adresse, d.geheimnis,
         d.aktiv, d.stand, d.stand_am, d.letzter_abruf, d.letzter_fehler
    FROM datenquellen d JOIN bereiche b ON b.id = d.bereich_id`;

type Zeile = Omit<Datenquelle, 'kuerzel'> & { nummer: number };
const aus = ({ nummer, ...r }: Zeile): Datenquelle => ({
  ...r,
  kuerzel: kuerzelDatenquelle(nummer),
});

export async function listDatenquellen(c: PoolClient): Promise<Datenquelle[]> {
  const { rows } = await c.query<Zeile>(`${SELECT} ORDER BY lower(d.name), d.nummer`);
  return rows.map(aus);
}

export async function getDatenquelle(c: PoolClient, id: string): Promise<Datenquelle | null> {
  const { rows } = await c.query<Zeile>(`${SELECT} WHERE d.id = $1`, [id]);
  return rows[0] ? aus(rows[0]) : null;
}

/** Input of the form; the address is checked like the Spielplan address (no credentials). */
export const datenquelleSchema = z.object({
  name: z.string().trim().min(1, 'Gib einen Namen ein.').max(80, 'Höchstens 80 Zeichen.'),
  adresse: z.string().trim().min(1, 'Gib die Adresse von Zabbix ein.'),
  geheimnis: z
    .string()
    .trim()
    .regex(
      /^[a-z0-9][a-z0-9_.-]{0,63}$/,
      'Name des Secrets: Kleinbuchstaben, Ziffern, Punkt, Bindestrich, Unterstrich.',
    ),
  aktiv: z.boolean(),
});
export type DatenquelleEingabe = z.infer<typeof datenquelleSchema>;

function adresse(roh: string, loopback = false): string {
  const p = adressePruefen(roh, loopback);
  if (!p.ok) throw new DatenquelleFehler(p.fehler);
  return p.url;
}

async function protokoll(
  c: PoolClient,
  aktion: string,
  d: { id: string; bereich_id: string; name: string },
  von: Handelnd,
  ip: string | null,
  details: Record<string, unknown> = {},
) {
  await writeAudit(c, {
    benutzer: von,
    bereichId: d.bereich_id,
    modul: 'verwaltung',
    aktion,
    objekt: d.id,
    ergebnis: 'ok',
    details: { name: d.name, ...details },
    ip,
  });
}

export async function anlegen(
  c: PoolClient,
  bereichId: string,
  art: Art,
  e: DatenquelleEingabe,
  von: Handelnd,
  ip: string | null,
  loopback = false,
): Promise<string> {
  const url = adresse(e.adresse, loopback);
  const { rows } = await c.query<{ id: string }>(
    `INSERT INTO datenquellen (bereich_id, art, name, adresse, geheimnis, aktiv)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [bereichId, art, e.name, url, e.geheimnis, e.aktiv],
  );
  const id = rows[0]!.id;
  await protokoll(c, 'datenquelle_angelegt', { id, bereich_id: bereichId, name: e.name }, von, ip, {
    art,
    adresse: url,
    geheimnis: e.geheimnis,
  });
  await c.query('SELECT datenquelle_abruf_anfordern()');
  return id;
}

export async function aendern(
  c: PoolClient,
  alt: Datenquelle,
  e: DatenquelleEingabe,
  von: Handelnd,
  ip: string | null,
  loopback = false,
): Promise<void> {
  const url = adresse(e.adresse, loopback);
  const r = await c.query(
    'UPDATE datenquellen SET name = $2, adresse = $3, geheimnis = $4, aktiv = $5 WHERE id = $1',
    [alt.id, e.name, url, e.geheimnis, e.aktiv],
  );
  if (r.rowCount === 0) throw new DatenquelleFehler('Diese Datenquelle gibt es nicht mehr.');
  await protokoll(c, 'datenquelle_geaendert', alt, von, ip, {
    vorher: { name: alt.name, adresse: alt.adresse, geheimnis: alt.geheimnis, aktiv: alt.aktiv },
    nachher: { name: e.name, adresse: url, geheimnis: e.geheimnis, aktiv: e.aktiv },
  });
  await c.query('SELECT datenquelle_abruf_anfordern()');
}

export async function loeschen(
  c: PoolClient,
  d: Datenquelle,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const genutzt = await nutzung(c, d.id);
  if (genutzt.length > 0) {
    throw new DatenquelleFehler(
      `Folien in ${genutzt.map((p) => `„${p.name}“`).join(', ')} zeigen diese Datenquelle. Entferne sie zuerst.`,
    );
  }
  const r = await c.query('DELETE FROM datenquellen WHERE id = $1', [d.id]);
  if (r.rowCount === 0) throw new DatenquelleFehler('Diese Datenquelle gibt es nicht mehr.');
  await protokoll(c, 'datenquelle_geloescht', d, von, ip);
}

/** Playlists with slides of this source (a used source cannot be deleted). */
export async function nutzung(
  c: PoolClient,
  id: string,
): Promise<{ id: string; name: string; nummer: number; folien: number }[]> {
  const { rows } = await c.query<{ id: string; name: string; nummer: number; folien: number }>(
    `SELECT p.id, p.name, p.nummer, count(*)::int AS folien
       FROM folien f JOIN playlist_folien pf ON pf.folie_id = f.id
       JOIN playlists p ON p.id = pf.playlist_id
      WHERE f.datenquelle_id = $1
      GROUP BY p.id, p.name, p.nummer ORDER BY p.name`,
    [id],
  );
  return rows;
}

/** Zabbix sources of an area, for the slide's choice. */
export async function zabbixQuellen(
  c: PoolClient,
  bereichId: string,
): Promise<{ id: string; name: string; aktiv: boolean }[]> {
  const { rows } = await c.query<{ id: string; name: string; aktiv: boolean }>(
    `SELECT id, name, aktiv FROM datenquellen WHERE bereich_id = $1 AND art = 'zabbix'
      ORDER BY name`,
    [bereichId],
  );
  return rows;
}

export async function abrufAnfordern(
  c: PoolClient,
  d: Datenquelle,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  await c.query('SELECT datenquelle_abruf_anfordern()');
  await protokoll(c, 'datenquelle_abruf', d, von, ip);
}

export interface Abruf {
  zeit: Date;
  ergebnis: 'ok' | 'fehler';
  meldung: string | null;
  dauer_ms: number | null;
}

export async function abrufProtokoll(c: PoolClient, id: string, limit = 20): Promise<Abruf[]> {
  const { rows } = await c.query<Abruf>(
    `SELECT zeit, ergebnis, meldung, dauer_ms FROM datenquellen_abrufe
      WHERE datenquelle_id = $1 ORDER BY zeit DESC, id DESC LIMIT $2`,
    [id, limit],
  );
  return rows;
}

// ---------- worker ----------

/** Reads a token from the directory of the data sources (DATENQUELLEN_SECRETS). */
export async function geheimnisLesen(verzeichnis: string, name: string): Promise<string> {
  if (!/^[a-z0-9][a-z0-9_.-]{0,63}$/.test(name))
    throw new ZabbixFehler('Name des Secrets ungültig.');
  try {
    const wert = (await readFile(join(verzeichnis, name), 'utf8')).trim();
    if (!wert) throw new Error('leer');
    return wert;
  } catch {
    throw new ZabbixFehler(`Secret „${name}“ fehlt auf dem Server oder ist leer.`);
  }
}

/** Fetches every active source; failures keep the last good state. Returns the number of runs. */
export async function datenquellenAbrufen(
  pool: Pool,
  o: { geheimnisse: string; holer?: Holer; loopback?: boolean; log?: (m: string) => void },
): Promise<{ ok: number; fehler: number }> {
  const { rows } = await pool.query<{
    id: string;
    bereich_id: string;
    art: Art;
    adresse: string;
    geheimnis: string;
    katalog_faellig: boolean;
    wlan_verlauf: unknown;
  }>(
    `SELECT id, bereich_id, art, adresse, geheimnis, stand -> 'wlan' -> 'verlauf' AS wlan_verlauf,
            (items_am IS NULL OR items_am < now() - interval '15 minutes') AS katalog_faellig
       FROM datenquellen WHERE aktiv ORDER BY nummer`,
  );
  let ok = 0;
  let fehler = 0;
  for (const d of rows) {
    const start = Date.now();
    try {
      const token = await geheimnisLesen(o.geheimnisse, d.geheimnis);
      const zugang = { adresse: d.adresse, token, loopback: o.loopback };
      const stand = await standHolen(zugang, o.holer);
      // views beyond the overview fetch only what their slides need
      const ansichten = new Set(
        (
          await pool.query<{ ansicht: string }>(
            `SELECT DISTINCT einstellungen ->> 'ansicht' AS ansicht FROM folien
              WHERE datenquelle_id = $1`,
            [d.id],
          )
        ).rows.map((r) => r.ansicht),
      );
      if (ansichten.has('wan')) stand.wan = await wanHolen(zugang, { holer: o.holer });
      if (ansichten.has('wlan')) {
        stand.wlan = await wlanHolen(zugang, { holer: o.holer });
        // devices over 24 hours, continued from the last stand (0.125.0)
        stand.wlan.verlauf = wlanVerlaufFortschreiben(
          d.wlan_verlauf,
          stand.wlan.geraete,
          Math.floor(Date.now() / 1000),
        );
      }
      if (ansichten.has('firewalls')) {
        stand.firewalls = await firewallsHolen(zugang, {
          holer: o.holer,
          status: (hosts) => hoststatusHolen(zugang, hosts, o.holer),
        });
      }
      // maps and groups need the state of every host (one call for the hosts, one for the problems)
      if (ansichten.has('karte') || ansichten.has('gruppen')) {
        const status = await hoststatusHolen(zugang, await hostsHolen(zugang, o.holer), o.holer);
        if (ansichten.has('karte')) stand.hoststatus = status;
        if (ansichten.has('gruppen')) {
          stand.gruppen = gruppenBauen(await gruppenHolen(zugang, o.holer), status);
        }
      }
      if (ansichten.has('standorte')) {
        stand.standorte = await standorteHolenAlle(zugang, { holer: o.holer, log: o.log });
      }
      // bottlenecks and network once per choice of groups the slides make ('' = all hosts)
      for (const art of ['engpaesse', 'netz'] as const) {
        if (!ansichten.has(art)) continue;
        const wahlen = await pool.query<{ gruppen: string[] | null }>(
          `SELECT DISTINCT ARRAY(SELECT jsonb_array_elements_text(
                    coalesce(einstellungen -> 'gruppen', '[]'::jsonb)) ORDER BY 1) AS gruppen
             FROM folien WHERE datenquelle_id = $1 AND einstellungen ->> 'ansicht' = $2
            LIMIT 20`,
          [d.id, art],
        );
        const ergebnis: Record<string, unknown> = {};
        for (const w of wahlen.rows) {
          const gruppen = (w.gruppen ?? []).filter((g) => /^[0-9]{1,20}$/.test(g));
          ergebnis[engpassSchluessel(gruppen)] =
            art === 'netz'
              ? await netzHolen(zugang, gruppen, { holer: o.holer })
              : await engpaesseHolen(zugang, gruppen, { holer: o.holer });
        }
        if (art === 'netz') stand.netz = ergebnis as typeof stand.netz;
        else stand.engpaesse = ergebnis as typeof stand.engpaesse;
      }
      await pool.query(
        `UPDATE datenquellen SET stand = $2, stand_am = now(), letzter_abruf = now(),
                letzter_fehler = NULL WHERE id = $1`,
        [d.id, JSON.stringify(stand)],
      );
      if (d.katalog_faellig) await katalogSpeichern(pool, d, zugang, o.holer);
      await reihenSpeichern(pool, d, zugang, o.holer);
      await pool.query(
        `INSERT INTO datenquellen_abrufe (datenquelle_id, bereich_id, ergebnis, meldung, dauer_ms)
         VALUES ($1, $2, 'ok', $3, $4)`,
        [
          d.id,
          d.bereich_id,
          `${stand.hosts} Hosts, ${stand.probleme.reduce((a, b) => a + b, 0)} Probleme`,
          Date.now() - start,
        ],
      );
      ok++;
    } catch (err) {
      const meldung =
        err instanceof ZabbixFehler
          ? err.message
          : 'Abruf fehlgeschlagen (Details im Log des Workers).';
      if (!(err instanceof ZabbixFehler)) o.log?.(`Datenquelle ${d.id}: ${String(err)}`);
      await pool.query(
        'UPDATE datenquellen SET letzter_abruf = now(), letzter_fehler = $2 WHERE id = $1',
        [d.id, meldung.slice(0, 300)],
      );
      await pool.query(
        `INSERT INTO datenquellen_abrufe (datenquelle_id, bereich_id, ergebnis, meldung, dauer_ms)
         VALUES ($1, $2, 'fehler', $3, $4)`,
        [d.id, d.bereich_id, meldung.slice(0, 300), Date.now() - start],
      );
      fehler++;
    }
  }
  return { ok, fehler };
}

/** Catalog of the numeric items (every 15 minutes): replaced in one transaction. */
async function katalogSpeichern(
  pool: Pool,
  d: { id: string; bereich_id: string },
  zugang: ZabbixZugang,
  holer?: Holer,
): Promise<void> {
  const items = await katalogHolen(zugang, holer);
  const hosts = await hostsHolen(zugang, holer);
  const gruppen = await gruppenHolen(zugang, holer);
  const { tunnel } = await standorteHolenAlle(zugang, { holer });
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query('DELETE FROM datenquellen_items WHERE datenquelle_id = $1', [d.id]);
    if (items.length > 0) {
      await c.query(
        `INSERT INTO datenquellen_items
           (datenquelle_id, bereich_id, itemid, host, name, schluessel, einheit, wertart)
         SELECT $1, $2, x.itemid, x.host, x.name, x.schluessel, x.einheit, x.wertart
           FROM jsonb_to_recordset($3::jsonb)
                AS x(itemid text, host text, name text, schluessel text, einheit text, wertart smallint)`,
        [d.id, d.bereich_id, JSON.stringify(items)],
      );
    }
    await c.query('DELETE FROM datenquellen_hosts WHERE datenquelle_id = $1', [d.id]);
    if (hosts.length > 0) {
      await c.query(
        `INSERT INTO datenquellen_hosts (datenquelle_id, bereich_id, hostid, name)
         SELECT $1, $2, x.hostid, x.name FROM jsonb_to_recordset($3::jsonb) AS x(hostid text, name text)`,
        [d.id, d.bereich_id, JSON.stringify(hosts)],
      );
    }
    await c.query('DELETE FROM datenquellen_gruppen WHERE datenquelle_id = $1', [d.id]);
    if (gruppen.length > 0) {
      await c.query(
        `INSERT INTO datenquellen_gruppen (datenquelle_id, bereich_id, groupid, name)
         SELECT $1, $2, x.groupid, x.name FROM jsonb_to_recordset($3::jsonb) AS x(groupid text, name text)`,
        [
          d.id,
          d.bereich_id,
          JSON.stringify(gruppen.map(({ groupid, name }) => ({ groupid, name }))),
        ],
      );
    }
    await c.query('DELETE FROM datenquellen_tunnel WHERE datenquelle_id = $1', [d.id]);
    if (tunnel.length > 0) {
      await c.query(
        `INSERT INTO datenquellen_tunnel (datenquelle_id, bereich_id, firewall, tunnel, standort)
         SELECT $1, $2, x.firewall, x.tunnel, x.standort
           FROM jsonb_to_recordset($3::jsonb) AS x(firewall text, tunnel text, standort text)`,
        [
          d.id,
          d.bereich_id,
          JSON.stringify(
            tunnel.map(({ firewall, tunnel, standort }) => ({ firewall, tunnel, standort })),
          ),
        ],
      );
    }
    await c.query('UPDATE datenquellen SET items_am = now() WHERE id = $1', [d.id]);
    await c.query('COMMIT');
  } catch (err) {
    await c.query('ROLLBACK');
    throw err;
  } finally {
    c.release();
  }
}

/**
 * Series of the items „Statistik“ slides show, per period; series no slide needs any more go.
 * Items no longer in the catalog are skipped (the slide says so).
 */
async function reihenSpeichern(
  pool: Pool,
  d: { id: string; bereich_id: string },
  zugang: ZabbixZugang,
  holer?: Holer,
): Promise<void> {
  const { rows } = await pool.query<{ itemid: string; zeitraum: Zeitraum; wertart: 0 | 3 }>(
    `SELECT DISTINCT i.itemid, f.einstellungen ->> 'zeitraum' AS zeitraum, i.wertart
       FROM folien f
       CROSS JOIN jsonb_array_elements_text(coalesce(f.einstellungen -> 'items', '[]'::jsonb)) AS g(itemid)
       JOIN datenquellen_items i ON i.datenquelle_id = f.datenquelle_id AND i.itemid = g.itemid
      WHERE f.datenquelle_id = $1 AND f.einstellungen ->> 'ansicht' = 'statistik'
        AND f.einstellungen ->> 'zeitraum' IN ('6h', '24h', '7d')`,
    [d.id],
  );
  const behalten: string[] = [];
  for (const zeitraum of ['6h', '24h', '7d'] as const) {
    const items = rows.filter((r) => r.zeitraum === zeitraum);
    if (items.length === 0) continue;
    const reihen = await reihenHolen(zugang, items, zeitraum, { holer });
    for (const [itemid, punkte] of reihen) {
      behalten.push(`${itemid}|${zeitraum}`);
      await pool.query(
        `INSERT INTO datenquellen_reihen (datenquelle_id, bereich_id, itemid, zeitraum, punkte, stand_am)
         VALUES ($1, $2, $3, $4, $5, now())
         ON CONFLICT (datenquelle_id, itemid, zeitraum)
         DO UPDATE SET punkte = EXCLUDED.punkte, stand_am = now()`,
        [d.id, d.bereich_id, itemid, zeitraum, JSON.stringify(punkte)],
      );
    }
  }
  await pool.query(
    `DELETE FROM datenquellen_reihen
      WHERE datenquelle_id = $1 AND NOT (itemid || '|' || zeitraum = ANY ($2::text[]))`,
    [d.id, behalten],
  );
}

/** Host groups of a source for the choice on „Host-Gruppen“ and „Engpässe“ (catalog). */
export async function katalogGruppen(
  c: PoolClient,
  quelle: string,
): Promise<{ groupid: string; name: string }[]> {
  const { rows } = await c.query<{ groupid: string; name: string }>(
    `SELECT groupid, name FROM datenquellen_gruppen WHERE datenquelle_id = $1 ORDER BY name LIMIT 2000`,
    [quelle],
  );
  return rows;
}

/** VPN tunnels of a source for the manual assignment on „Standort-Verbindungen“ (catalog). */
export async function katalogTunnel(
  c: PoolClient,
  quelle: string,
): Promise<{ firewall: string; tunnel: string; standort: string | null }[]> {
  const { rows } = await c.query<{ firewall: string; tunnel: string; standort: string | null }>(
    `SELECT firewall, tunnel, standort FROM datenquellen_tunnel WHERE datenquelle_id = $1
      ORDER BY firewall, tunnel LIMIT 2000`,
    [quelle],
  );
  return rows;
}

/** Hosts of a source for the map editor (catalog of the worker). */
export async function kartenHosts(
  c: PoolClient,
  quelle: string,
): Promise<{ hostid: string; name: string }[]> {
  const { rows } = await c.query<{ hostid: string; name: string }>(
    `SELECT hostid, name FROM datenquellen_hosts WHERE datenquelle_id = $1 ORDER BY name LIMIT 5000`,
    [quelle],
  );
  return rows;
}

/** Items of a source for the choice of a „Statistik“ slide: hosts, then the items of one host. */
export async function katalogHosts(c: PoolClient, quelle: string): Promise<string[]> {
  const { rows } = await c.query<{ host: string }>(
    `SELECT DISTINCT host FROM datenquellen_items WHERE datenquelle_id = $1 ORDER BY host`,
    [quelle],
  );
  return rows.map((r) => r.host);
}

export interface KatalogEintrag {
  itemid: string;
  host: string;
  name: string;
  einheit: string;
}

export async function katalogItems(
  c: PoolClient,
  quelle: string,
  o: { host?: string; ids?: string[] },
): Promise<KatalogEintrag[]> {
  const { rows } = await c.query<KatalogEintrag>(
    `SELECT itemid, host, name, einheit FROM datenquellen_items
      WHERE datenquelle_id = $1 AND ($2::text IS NULL OR host = $2)
        AND ($3::text[] IS NULL OR itemid = ANY ($3::text[]))
      ORDER BY host, name LIMIT 2000`,
    [quelle, o.host ?? null, o.ids ?? null],
  );
  return rows;
}

/** Fetch log older than 14 days goes (hourly with the other clean-ups). */
export async function abrufeBereinigen(pool: Pool, tage = 14): Promise<number> {
  const r = await pool.query(
    `DELETE FROM datenquellen_abrufe WHERE zeit < now() - make_interval(days => $1)`,
    [tage],
  );
  return r.rowCount ?? 0;
}
