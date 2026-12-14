// Groups as place plus schedule: cards for the list and one page per group with
// today's schedule, screens, shutdown time and what else applies (read-only).
import type { PoolClient } from 'pg';
import { ortsMitternacht, tagesVerlauf } from '@infobildschirme/schedule';
import { tageText } from '#lib/inhalte-text.ts';
import { listGruppenMitAnzahl } from './bildschirme.ts';
import {
  type GruppenPlan,
  gruppenPlan,
  jetztDanach,
  type JetztDanach,
  type Stueck,
  wochenTag,
  ZEITZONE,
} from './zeitplan-ansicht.ts';

/** Minute of the local day for a date (null if it is not today). */
export function minuteHeute(heute: string, jetzt = new Date()): number {
  return Math.floor((jetzt.getTime() - ortsMitternacht(heute, ZEITZONE).getTime()) / 60_000);
}

type Abschalt = GruppenPlan['plan']['abschaltzeit'];

/** The shutdown time in one line, e.g. „23:00–07:00 · Wochenende aus · bei Vorstellungen an (A)“. */
export function abschaltText(az: Abschalt): string | null {
  if (!az) return null;
  const teile = [`${az.aus_ab}–${az.an_um}`];
  if (az.wochenende) teile.push('Wochenende aus');
  if (az.verlaengern) {
    const orte = az.spielstaetten ?? [];
    teile.push(`bei Vorstellungen an (${orte.length ? orte.join(', ') : 'keine Spielstätte'})`);
  }
  return teile.join(' · ');
}

export interface GruppenKarte extends JetztDanach {
  id: string;
  name: string;
  bereich: string;
  bereich_id: string;
  beschreibung: string | null;
  versetzt: boolean;
  bildschirme: number;
  eintraege: number;
  laenge: number;
  balken: Stueck[];
  abschaltzeit: string | null;
}

/** One card per visible group with today's bar and what plays now. */
export async function gruppenKarten(
  c: PoolClient,
  heute: string,
  minute: number,
): Promise<GruppenKarte[]> {
  const karten: GruppenKarte[] = [];
  for (const g of await listGruppenMitAnzahl(c)) {
    const gp = await gruppenPlan(c, g.id, heute, heute);
    if (!gp) continue;
    const t = wochenTag(gp, tagesVerlauf(gp.plan, heute));
    karten.push({
      id: g.id,
      name: g.name,
      bereich: gp.gruppe.bereich,
      bereich_id: g.bereich_id,
      beschreibung: g.beschreibung,
      versetzt: g.versetzt,
      bildschirme: g.bildschirme,
      eintraege: gp.eintraege.length,
      laenge: t.laenge,
      balken: t.balken,
      abschaltzeit: abschaltText(gp.plan.abschaltzeit),
      ...jetztDanach(gp, t, minute),
    });
  }
  return karten;
}

export interface Zusaetzlich {
  ausnahmen: {
    id: string;
    name: string;
    von: string;
    bis: string;
    alle: boolean;
    wirkung: string;
  }[];
  kampagnen: { id: string; titel: string; haeufigkeit: number; ende: string | null }[];
  mitnutzung: {
    id: string;
    bereich: string;
    bildschirm: string;
    tage: string;
    von: string;
    bis: string;
    haeufigkeit: number;
  }[];
}

/** What else applies to a group (read-only on its page): exceptions, campaigns, sharing. */
export async function zusaetzlich(
  c: PoolClient,
  gruppeId: string,
  bereichId: string,
  heute: string,
): Promise<Zusaetzlich> {
  const ausnahmen = (
    await c.query<Zusaetzlich['ausnahmen'][number]>(
      `SELECT id, name, von::text AS von, bis::text AS bis, gruppe_id IS NULL AS alle, wirkung
         FROM zeitplan_ausnahmen
        WHERE bereich_id = $1 AND (gruppe_id IS NULL OR gruppe_id = $2) AND bis >= $3::date
        ORDER BY von, name`,
      [bereichId, gruppeId, heute],
    )
  ).rows;
  const kampagnen = (
    await c.query<Zusaetzlich['kampagnen'][number]>(
      `SELECT k.id, p.titel, k.haeufigkeit, k.ende::text AS ende
         FROM kampagnen k JOIN spielplan_produktionen p ON p.id = k.produktion_id
        WHERE k.status = 'veroeffentlicht' AND $1::uuid = ANY (k.gruppen)
        ORDER BY k.start, p.titel`,
      [gruppeId],
    )
  ).rows;
  const mitnutzung = (
    await c.query<{
      id: string;
      bereich: string;
      bildschirm: string;
      tage: number[];
      von: string;
      bis: string;
      haeufigkeit: number;
    }>(
      `SELECT m.id, be.name AS bereich, b.name AS bildschirm, m.tage::int[] AS tage,
              to_char(m.von, 'HH24:MI') AS von, to_char(m.bis, 'HH24:MI') AS bis, m.haeufigkeit
         FROM bildschirm_mitnutzung m
         JOIN bildschirme b ON b.id = m.bildschirm_id
         JOIN bereiche be ON be.id = m.bereich_id
        WHERE b.gruppe_id = $1 AND b.ausgemustert_am IS NULL
        ORDER BY b.nummer, be.name`,
      [gruppeId],
    )
  ).rows.map((m) => ({ ...m, tage: tageText(m.tage) }));
  return { ausnahmen, kampagnen, mitnutzung };
}
