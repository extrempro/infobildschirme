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
