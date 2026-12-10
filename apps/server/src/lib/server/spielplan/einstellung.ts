// Address of the Spielplan-API as a setting (spec 8.1, decision 12/2026): set by the IT in
// the admin UI; without an entry the worker uses SPIELPLAN_URL from its configuration.
import type { PoolClient } from 'pg';
import type { Queryable } from '../audit.ts';
import { writeAudit } from '../audit.ts';
import type { Handelnd } from '../auth/einladungen.ts';
import { adressePruefen } from './holen.ts';

export const SCHLUESSEL = 'spielplan.url';

/** undefined = no entry (configuration applies); null = switched off; string = address. */
export type Eintrag = string | null | undefined;

interface Abfrage {
  query: <R>(text: string, values?: unknown[]) => Promise<{ rows: R[] }>;
}

export async function spielplanEintrag(c: Queryable): Promise<Eintrag> {
  const { rows } = await (c as unknown as Abfrage).query<{ wert: unknown }>(
    'SELECT wert FROM einstellungen WHERE schluessel = $1',
    [SCHLUESSEL],
  );
  if (rows.length === 0) return undefined;
  const w = rows[0]!.wert;
  return typeof w === 'string' && w !== '' ? w : null;
}

/** Address the worker uses: the entry from the admin UI, else the configuration. */
export function wirksameAdresse(eintrag: Eintrag, konfiguration: string | null): string | null {
  return eintrag === undefined ? konfiguration : eintrag;
}

export class EinstellungFehler extends Error {}

/** Saves the address (empty = fetch off), logs before/after and asks for a fetch. */
export async function spielplanAdresseSetzen(
  c: PoolClient,
  roh: string,
  von: Handelnd,
  ip: string | null,
  loopback = false,
): Promise<void> {
  let neu: string | null = null;
  if (roh.trim() !== '') {
    const p = adressePruefen(roh, loopback);
    if (!p.ok) throw new EinstellungFehler(p.fehler);
    neu = p.url;
  }
  const vorher = await spielplanEintrag(c);
  await c.query(
    `INSERT INTO einstellungen (schluessel, wert, geaendert_am, geaendert_von)
     VALUES ($1, $2::jsonb, now(), $3)
     ON CONFLICT (schluessel) DO UPDATE
       SET wert = EXCLUDED.wert, geaendert_am = now(), geaendert_von = EXCLUDED.geaendert_von`,
    [SCHLUESSEL, JSON.stringify(neu), von.id],
  );
  await writeAudit(c, {
    benutzer: von,
    bereichId: null,
    modul: 'verwaltung',
    aktion: 'spielplan_adresse',
    objekt: null,
    ergebnis: 'ok',
    details: { vorher: vorher ?? null, nachher: neu },
    ip,
  });
  if (neu) await c.query('SELECT spielplan_abruf_anfordern()');
}

/** Admission before the start of a performance per area (spec 9.1, decision 12/2026). */
export interface EinlassZeile {
  id: string;
  name: string;
  minuten: number;
}

export const EINLASS_MAX = 240;

export async function einlassListe(c: PoolClient): Promise<EinlassZeile[]> {
  const r = await c.query<EinlassZeile>(
    'SELECT id, name, einlass_minuten AS minuten FROM bereiche ORDER BY name',
  );
  return r.rows;
}

/** Saves the admission of an area in minutes (0–240) and logs before/after. */
export async function einlassSetzen(
  c: PoolClient,
  bereichId: string,
  roh: string,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const minuten = Number(roh.trim());
  if (roh.trim() === '' || !Number.isInteger(minuten) || minuten < 0 || minuten > EINLASS_MAX) {
    throw new EinstellungFehler(`Gib den Einlass in ganzen Minuten ein, 0 bis ${EINLASS_MAX}.`);
  }
  const r = await c.query<{ name: string; vorher: number }>(
    `UPDATE bereiche b SET einlass_minuten = $2
       FROM bereiche alt WHERE b.id = $1 AND alt.id = b.id
     RETURNING b.name, alt.einlass_minuten AS vorher`,
    [bereichId, minuten],
  );
  const b = r.rows[0];
  if (!b) throw new EinstellungFehler('Diesen Bereich gibt es nicht.');
  await writeAudit(c, {
    benutzer: von,
    bereichId,
    modul: 'verwaltung',
    aktion: 'einlass_geaendert',
    objekt: b.name,
    ergebnis: 'ok',
    details: { vorher: b.vorher, nachher: minuten },
    ip,
  });
}
