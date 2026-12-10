// Verwaltung › Protokoll (spec 12.1): filter by period, area, kind, result and a search; details
// per entry; Excel export (logged itself); retention 30–3650 days. What a person sees is
// decided by Row Level Security (IT everything).
import type { PoolClient } from 'pg';
import { writeAudit } from './audit.ts';
import type { Handelnd } from './auth/einladungen.ts';

export const JE_SEITE = 50;
export const MAX_EXPORT = 50_000;
export const AUFBEWAHRUNG_MIN = 30;
export const AUFBEWAHRUNG_MAX = 3650;
const ZONE = 'Europe/Berlin';

export class ProtokollFehler extends Error {}

export interface Filter {
  von: string | null;
  bis: string | null;
  /** Area id, „ohne“ (entries without area) or null (all). */
  bereich: string | null;
  modul: string | null;
  ergebnis: 'ok' | 'fehler' | 'abgelehnt' | null;
  suche: string | null;
}

const DATUM = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Filter from the query string; anything invalid is ignored. */
export function filterAus(p: URLSearchParams): Filter {
  const wert = (n: string) => {
    const v = (p.get(n) ?? '').trim();
    return v === '' ? null : v;
  };
  const von = wert('von');
  const bis = wert('bis');
  const bereich = wert('bereich');
  const modul = wert('modul');
  const ergebnis = wert('ergebnis');
  const suche = wert('suche');
  return {
    von: von && DATUM.test(von) ? von : null,
    bis: bis && DATUM.test(bis) ? bis : null,
    bereich: bereich && (bereich === 'ohne' || UUID.test(bereich)) ? bereich : null,
    modul: modul && /^[a-z][a-z0-9_.-]{0,39}$/.test(modul) ? modul : null,
    ergebnis:
      ergebnis === 'ok' || ergebnis === 'fehler' || ergebnis === 'abgelehnt' ? ergebnis : null,
    suche: suche ? suche.slice(0, 100) : null,
  };
}

/** WHERE clause with parameters (days are local days in Europe/Berlin, „bis“ inclusive). */
export function bedingung(f: Filter): { sql: string; werte: unknown[] } {
  const teile: string[] = [];
  const werte: unknown[] = [];
  const p = (v: unknown) => {
    werte.push(v);
    return `$${werte.length}`;
  };
  if (f.von) teile.push(`a.zeit >= (${p(f.von)}::date)::timestamp AT TIME ZONE '${ZONE}'`);
  if (f.bis) teile.push(`a.zeit < (${p(f.bis)}::date + 1)::timestamp AT TIME ZONE '${ZONE}'`);
  if (f.bereich === 'ohne') teile.push('a.bereich_id IS NULL');
  else if (f.bereich) teile.push(`a.bereich_id = ${p(f.bereich)}`);
  if (f.modul) teile.push(`a.modul = ${p(f.modul)}`);
  if (f.ergebnis) teile.push(`a.ergebnis = ${p(f.ergebnis)}`);
  if (f.suche) {
    const muster = p(`%${f.suche.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    teile.push(
      `(a.anzeigename ILIKE ${muster} OR a.aktion ILIKE ${muster} OR a.objekt ILIKE ${muster}
        OR a.details::text ILIKE ${muster} OR a.ip_gekuerzt ILIKE ${muster})`,
    );
  }
  return { sql: teile.length ? `WHERE ${teile.join(' AND ')}` : '', werte };
}

export interface Eintrag {
  id: string;
  zeit: Date;
  anzeigename: string | null;
  bereich: string | null;
  modul: string;
  aktion: string;
  objekt: string | null;
  ergebnis: 'ok' | 'fehler' | 'abgelehnt';
  details: Record<string, unknown> | null;
  ip_gekuerzt: string | null;
}

const SPALTEN = `a.id::text AS id, a.zeit, a.anzeigename, b.name AS bereich, a.modul, a.aktion,
  a.objekt, a.ergebnis, a.details, a.ip_gekuerzt`;

export async function suchen(
  c: PoolClient,
  f: Filter,
  seite: number,
): Promise<{ eintraege: Eintrag[]; anzahl: number }> {
  const w = bedingung(f);
  const n = await c.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM audit_log a ${w.sql}`,
    w.werte,
  );
  const r = await c.query<Eintrag>(
    `SELECT ${SPALTEN} FROM audit_log a LEFT JOIN bereiche b ON b.id = a.bereich_id
       ${w.sql} ORDER BY a.zeit DESC, a.id DESC
      LIMIT ${JE_SEITE} OFFSET ${Math.max(0, seite - 1) * JE_SEITE}`,
    w.werte,
  );
  return { eintraege: r.rows, anzahl: n.rows[0]?.n ?? 0 };
}

/** Kinds (modules) that occur, for the filter. */
export async function module(c: PoolClient): Promise<string[]> {
  const r = await c.query<{ modul: string }>('SELECT DISTINCT modul FROM audit_log ORDER BY modul');
  return r.rows.map((x) => x.modul);
}

/** Entries for the export (at most MAX_EXPORT); the export is logged itself. */
export async function exportieren(
  c: PoolClient,
  f: Filter,
  von: Handelnd,
  ip: string | null,
): Promise<Eintrag[]> {
  const w = bedingung(f);
  const r = await c.query<Eintrag>(
    `SELECT ${SPALTEN} FROM audit_log a LEFT JOIN bereiche b ON b.id = a.bereich_id
       ${w.sql} ORDER BY a.zeit DESC, a.id DESC LIMIT ${MAX_EXPORT}`,
    w.werte,
  );
  await writeAudit(c, {
    benutzer: von,
    modul: 'protokoll',
    aktion: 'exportiert',
    ergebnis: 'ok',
    details: {
      anzahl: r.rows.length,
      filter: Object.fromEntries(Object.entries(f).filter(([, v]) => v)),
    },
    ip,
  });
  return r.rows;
}

export async function aufbewahrung(c: PoolClient): Promise<number> {
  const r = await c.query<{ wert: unknown }>(
    "SELECT wert FROM einstellungen WHERE schluessel = 'protokoll.aufbewahrung_tage'",
  );
  const n = Number(r.rows[0]?.wert ?? 90);
  return Number.isInteger(n) ? n : 90;
}

export async function aufbewahrungSetzen(
  c: PoolClient,
  tage: number,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  if (!Number.isInteger(tage) || tage < AUFBEWAHRUNG_MIN || tage > AUFBEWAHRUNG_MAX) {
    throw new ProtokollFehler(
      `Die Aufbewahrung muss zwischen ${AUFBEWAHRUNG_MIN} und ${AUFBEWAHRUNG_MAX} Tagen liegen.`,
    );
  }
  const alt = await aufbewahrung(c);
  await c.query(
    `INSERT INTO einstellungen (schluessel, wert, geaendert_am, geaendert_von)
     VALUES ('protokoll.aufbewahrung_tage', $1, now(), $2)
     ON CONFLICT (schluessel) DO UPDATE
       SET wert = EXCLUDED.wert, geaendert_am = now(), geaendert_von = EXCLUDED.geaendert_von`,
    [JSON.stringify(tage), von.id],
  );
  await writeAudit(c, {
    benutzer: von,
    modul: 'protokoll',
    aktion: 'aufbewahrung',
    ergebnis: 'ok',
    details: { vorher: alt, nachher: tage },
    ip,
  });
}

/** Readable kind of action: „bildschirme · befehl gesendet“. */
export function aktionText(modul: string, aktion: string): string {
  return `${modul.replace(/[_.]/g, ' ')} · ${aktion.replace(/[_.]/g, ' ')}`;
}

/** Details as key–value lines (nested values as JSON), for the page and the export. */
export function detailsText(d: Record<string, unknown> | null): string[] {
  if (!d) return [];
  return Object.entries(d).map(
    ([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`,
  );
}
