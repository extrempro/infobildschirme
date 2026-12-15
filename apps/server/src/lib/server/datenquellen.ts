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
import { standHolen, ZabbixFehler, type ZabbixStand } from './zabbix/api.ts';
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
  }>(
    'SELECT id, bereich_id, art, adresse, geheimnis FROM datenquellen WHERE aktiv ORDER BY nummer',
  );
  let ok = 0;
  let fehler = 0;
  for (const d of rows) {
    const start = Date.now();
    try {
      const token = await geheimnisLesen(o.geheimnisse, d.geheimnis);
      const stand = await standHolen({ adresse: d.adresse, token, loopback: o.loopback }, o.holer);
      await pool.query(
        `UPDATE datenquellen SET stand = $2, stand_am = now(), letzter_abruf = now(),
                letzter_fehler = NULL WHERE id = $1`,
        [d.id, JSON.stringify(stand)],
      );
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

/** Fetch log older than 14 days goes (hourly with the other clean-ups). */
export async function abrufeBereinigen(pool: Pool, tage = 14): Promise<number> {
  const r = await pool.query(
    `DELETE FROM datenquellen_abrufe WHERE zeit < now() - make_interval(days => $1)`,
    [tage],
  );
  return r.rowCount ?? 0;
}
