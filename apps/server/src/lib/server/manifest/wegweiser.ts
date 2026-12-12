// Wayfinding view in the manifest (from 0.57.0): the server applies the switching by hand and
// the differences per screen; rules „around performances“ become time windows for the next
// days, so the player decides offline with times only.
import type { Wegweiser, WegweiserRegel } from '@infobildschirme/manifest';
import type { Pool } from 'pg';
import type { RegelZeile, Seite, Symbol } from '../wegweiser.ts';

export interface WegweiserDaten {
  id: string;
  kopf_links: string | null;
  kopf_rechts: string | null;
  abschalt_modus: 'gruppe' | 'eigen' | 'keine';
  abschalt_von: string | null;
  abschalt_bis: string | null;
  abschalt_wochenende: boolean;
  abschalt_verlaengern: boolean;
  abschalt_spielstaetten: string[];
  ebenen: {
    id: string;
    titel: string;
    titel_en: string | null;
    symbole: {
      id: string;
      art: Symbol;
      seite: Seite;
      hand: boolean | null;
      regeln: RegelZeile[];
    }[];
  }[];
}

export interface WegweiserBestand {
  wegweiser: WegweiserDaten[];
  /** screen → symbol → on/off */
  abweichungen: { bildschirm_id: string; symbol_id: string; an: boolean }[];
  /** Performances of the next days (start, end), for rules around performances. */
  termine: { beginn: string; ende: string; spielstaette: string | null }[];
}

/** At most this many windows per symbol (the manifest allows 200). */
export const MAX_FENSTER = 150;

export async function wegweiserLaden(
  pool: Pool,
  ids: string[],
  tage: number,
  ohneEndeStunden: number,
): Promise<WegweiserBestand> {
  if (ids.length === 0) return { wegweiser: [], abweichungen: [], termine: [] };
  const w = await pool.query<Omit<WegweiserDaten, 'ebenen'>>(
    `SELECT id, kopf_links, kopf_rechts, abschalt_modus,
            to_char(abschalt_von, 'HH24:MI') AS abschalt_von,
            to_char(abschalt_bis, 'HH24:MI') AS abschalt_bis, abschalt_wochenende, abschalt_verlaengern,
            abschalt_spielstaetten
       FROM wegweiser WHERE id = ANY ($1::uuid[])`,
    [ids],
  );
  const e = await pool.query<{
    id: string;
    wegweiser_id: string;
    titel: string;
    titel_en: string | null;
  }>(
    `SELECT id, wegweiser_id, titel, titel_en FROM wegweiser_ebenen
      WHERE wegweiser_id = ANY ($1::uuid[]) ORDER BY wegweiser_id, position`,
    [ids],
  );
  const s = await pool.query<{
    id: string;
    ebene_id: string;
    art: Symbol;
    seite: Seite;
    hand: boolean | null;
  }>(
    `SELECT s.id, s.ebene_id, s.art, s.seite, s.hand FROM wegweiser_symbole s
       JOIN wegweiser_ebenen e ON e.id = s.ebene_id
      WHERE e.wegweiser_id = ANY ($1::uuid[]) ORDER BY s.ebene_id, s.seite, s.art`,
    [ids],
  );
  const r = await pool.query<RegelZeile & { symbol_id: string }>(
    `SELECT r.id, r.symbol_id, r.art, r.tage::int[] AS tage, r.von, r.bis, r.spielstaette,
            r.vorlauf_min, r.nachlauf_min
       FROM wegweiser_regeln r JOIN wegweiser_symbole s ON s.id = r.symbol_id
       JOIN wegweiser_ebenen e ON e.id = s.ebene_id
      WHERE e.wegweiser_id = ANY ($1::uuid[]) ORDER BY r.id`,
    [ids],
  );
  const a = await pool.query<{ bildschirm_id: string; symbol_id: string; an: boolean }>(
    `SELECT a.bildschirm_id, a.symbol_id, a.an FROM wegweiser_abweichungen a
       JOIN wegweiser_symbole s ON s.id = a.symbol_id JOIN wegweiser_ebenen e ON e.id = s.ebene_id
      WHERE e.wegweiser_id = ANY ($1::uuid[])`,
    [ids],
  );
  const mitVorstellung = r.rows.some((x) => x.art === 'vorstellung');
  const t = mitVorstellung
    ? await pool.query<{ beginn: string; ende: string; spielstaette: string | null }>(
        `SELECT to_char(t.beginn AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS beginn,
                to_char(coalesce(t.ende, t.beginn + make_interval(hours => $2)) AT TIME ZONE 'UTC',
                        'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS ende,
                t.spielstaette
           FROM spielplan_termine t JOIN spielplan_produktionen p ON p.id = t.produktion_id
          WHERE p.aktiv AND t.beginn >= now() - interval '1 day'
            AND t.beginn < now() + make_interval(days => $1)
          ORDER BY t.beginn`,
        [tage, ohneEndeStunden],
      )
    : { rows: [] };
  return {
    wegweiser: w.rows.map((x) => ({
      ...x,
      ebenen: e.rows
        .filter((y) => y.wegweiser_id === x.id)
        .map((y) => ({
          id: y.id,
          titel: y.titel,
          titel_en: y.titel_en,
          symbole: s.rows
            .filter((z) => z.ebene_id === y.id)
            .map((z) => ({
              id: z.id,
              art: z.art,
              seite: z.seite,
              hand: z.hand,
              regeln: r.rows.filter((q) => q.symbol_id === z.id),
            })),
        })),
    })),
    abweichungen: a.rows,
    termine: t.rows,
  };
}

const gleich = (a: string | null, b: string | null) =>
  (a ?? '').trim().toLocaleLowerCase('de') === (b ?? '').trim().toLocaleLowerCase('de');

/** Rules of a symbol for the manifest; performance rules as windows (ended ones left out). */
export function regelnFuer(
  regeln: RegelZeile[],
  termine: WegweiserBestand['termine'],
  jetzt: Date,
): WegweiserRegel[] {
  const out: WegweiserRegel[] = [];
  for (const r of regeln) {
    if (r.art === 'zeit') {
      out.push({ art: 'zeit', tage: r.tage ?? [], von: r.von!, bis: r.bis! });
      continue;
    }
    for (const t of termine) {
      if (r.spielstaette && !gleich(r.spielstaette, t.spielstaette)) continue;
      const von = new Date(Date.parse(t.beginn) - (r.vorlauf_min ?? 0) * 60_000);
      const bis = new Date(Date.parse(t.ende) + (r.nachlauf_min ?? 0) * 60_000);
      if (bis.getTime() <= jetzt.getTime()) continue;
      out.push({ art: 'fenster', von: von.toISOString(), bis: bis.toISOString() });
    }
  }
  const zeit = out.filter((x) => x.art === 'zeit');
  return [...zeit, ...out.filter((x) => x.art === 'fenster').slice(0, MAX_FENSTER)];
}

/** The wayfinding view for one screen, with its differences. */
export function wegweiserFuer(
  id: string,
  bildschirmId: string,
  bestand: WegweiserBestand,
  jetzt = new Date(),
): Wegweiser | null {
  const w = bestand.wegweiser.find((x) => x.id === id);
  if (!w || w.ebenen.length === 0) return null;
  const eigen = new Map(
    bestand.abweichungen
      .filter((a) => a.bildschirm_id === bildschirmId)
      .map((a) => [a.symbol_id, a.an]),
  );
  return {
    id: w.id,
    kopf_links: w.kopf_links,
    kopf_rechts: w.kopf_rechts,
    ebenen: w.ebenen.map((e) => ({
      id: e.id,
      titel: e.titel,
      titel_en: e.titel_en,
      symbole: e.symbole.map((s) => {
        const abw = eigen.get(s.id);
        const zustand =
          abw !== undefined
            ? abw
              ? 'an'
              : 'aus'
            : s.hand === true
              ? 'an'
              : s.hand === false
                ? 'aus'
                : s.regeln.length > 0
                  ? 'plan'
                  : 'an';
        return {
          id: s.id,
          art: s.art,
          seite: s.seite,
          zustand,
          regeln: zustand === 'plan' ? regelnFuer(s.regeln, bestand.termine, jetzt) : [],
        } as const;
      }),
    })),
  };
}

/**
 * Shutdown time of a screen with a wayfinding view (from 0.58.0): null = like the group,
 * otherwise the own time or „keine“ (always on).
 */
export function wegweiserAbschaltung(
  id: string,
  bestand: WegweiserBestand,
):
  | null
  | 'keine'
  | {
      von: string;
      bis: string;
      wochenende: boolean;
      verlaengern: boolean;
      /** Venues for „Bei Vorstellungen an“ (from 0.73.0). */
      spielstaetten: string[];
    } {
  const w = bestand.wegweiser.find((x) => x.id === id);
  if (!w || w.abschalt_modus === 'gruppe') return null;
  if (w.abschalt_modus === 'keine' || !w.abschalt_von || !w.abschalt_bis) return 'keine';
  return {
    von: w.abschalt_von,
    bis: w.abschalt_bis,
    wochenende: w.abschalt_wochenende,
    verlaengern: w.abschalt_verlaengern,
    spielstaetten: w.abschalt_spielstaetten,
  };
}
