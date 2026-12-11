// Overview (start page, spec 11): key figures, „Braucht Aufmerksamkeit“, today per group as a
// timeline, campaigns and – for the IT – players and system state. Editors see only their
// areas (RLS) and no technical figures.
import { ortszeit, tagesVerlauf } from '@infobildschirme/schedule';
import type { PoolClient } from 'pg';
import type { Ebene } from '@infobildschirme/schedule';
import { listFlotte, type FlotteZeile } from './flotte.ts';
import type { Status } from './bildschirm-status.ts';
import { gruppenPlan, pruefen, wochenTag, ZEITZONE, type Stueck } from './zeitplan-ansicht.ts';

/** Shown part of the day on the timeline (decision 12/2026): 6:00 to 24:00. */
export const LEISTE_VON = 6 * 60;
export const LEISTE_BIS = 24 * 60;
/** How long a production counts as new in the API (decision 12/2026). */
export const NEU_TAGE = 7;
/** Groups on the timeline before „Alle Gruppen“. */
export const MAX_GRUPPEN = 8;

export interface LeistenStueck {
  links: number;
  breite: number;
  ebene: Ebene;
  text: string;
  vonZeit: string;
  bisZeit: string;
}

export interface Leiste {
  stuecke: LeistenStueck[];
  /** Position of „now“ in percent, null outside 6–24 h. */
  jetzt: number | null;
  /** What plays now and what follows, in words. */
  jetztText: string | null;
  danachText: string | null;
}

/**
 * Elapsed minutes of the day to wall-clock minutes: on daylight saving days (23 or 25 hours)
 * everything after the switch (2:00 in spring, the second 3:00 in autumn) moves by an hour,
 * so the axis always shows local 6–24 h.
 */
export function minuteZuWand(minute: number, laenge: number): number {
  if (laenge === 1440) return minute;
  const wechsel = laenge < 1440 ? 120 : 180;
  return minute >= wechsel ? minute + (1440 - laenge) : minute;
}

/** Clips the day to 6–24 h and turns it into percent; the parts as of `jetzt` (wall minutes). */
export function leisteAus(balken: readonly Stueck[], laenge: number, jetzt: number | null): Leiste {
  const spanne = LEISTE_BIS - LEISTE_VON;
  const stuecke: LeistenStueck[] = [];
  for (const s of balken) {
    const von = Math.max(minuteZuWand(s.von, laenge), LEISTE_VON);
    const bis = Math.min(minuteZuWand(s.bis, laenge), LEISTE_BIS);
    if (bis <= von) continue;
    stuecke.push({
      links: ((von - LEISTE_VON) / spanne) * 100,
      breite: ((bis - von) / spanne) * 100,
      ebene: s.ebene,
      text: s.text,
      vonZeit: s.vonZeit,
      bisZeit: s.bisZeit,
    });
  }
  let jetztText: string | null = null;
  let danachText: string | null = null;
  if (jetzt !== null) {
    const i = balken.findIndex(
      (s) => minuteZuWand(s.von, laenge) <= jetzt && jetzt < minuteZuWand(s.bis, laenge),
    );
    const s = balken[i];
    if (s) {
      jetztText = `${s.text} bis ${s.bisZeit === '24:00' ? 'Mitternacht' : s.bisZeit}`;
      const n = balken[i + 1];
      if (n) danachText = `ab ${n.vonZeit} ${n.text}`;
    }
  }
  return {
    stuecke,
    jetzt:
      jetzt !== null && jetzt >= LEISTE_VON && jetzt <= LEISTE_BIS
        ? ((jetzt - LEISTE_VON) / spanne) * 100
        : null,
    jetztText,
    danachText,
  };
}

export interface PlayerKaestchen {
  id: string;
  kuerzel: string;
  name: string;
  status: Status | 'aus';
  text: string;
}

/** Status of a player for its box: the display switched off counts as „aus“. */
export function kaestchenAus(z: FlotteZeile): PlayerKaestchen {
  const aus = z.display.aus && (z.status === 'online' || z.status === 'warnung');
  const grund = z.hinweise[0];
  return {
    id: z.id,
    kuerzel: z.kuerzel,
    name: z.name,
    status: aus ? 'aus' : z.status,
    text: aus ? 'Display aus' : grund ? `${z.statusText}: ${grund}` : z.statusText,
  };
}

export interface GruppeHeute {
  id: string;
  name: string;
  bereich: string;
  leiste: Leiste;
  /** Only for the IT. */
  player: PlayerKaestchen[];
}

export interface Aufmerksamkeit {
  art: 'offline' | 'warnung' | 'neu' | 'zeitplan';
  /** Word shown with the colour (status never by colour alone). */
  marke: string;
  titel: string;
  text: string;
  links: { text: string; href: string; haupt?: boolean }[];
}

export interface KampagneKurz {
  id: string;
  titel: string;
  gruppen: string[];
  start: string;
  ende: string | null;
}

export interface Uebersicht {
  zahlen: {
    online: number | null;
    gesamt: number | null;
    offline: number | null;
    warnung: number | null;
    kampagnen: number;
    folien: number;
    playlists: number;
    neu: number | null;
  };
  aufmerksamkeit: Aufmerksamkeit[];
  gruppen: GruppeHeute[];
  weitereGruppen: number;
  kampagnen: KampagneKurz[];
  geplant: KampagneKurz[];
}

/** Local date and wall minute of a moment. */
export function ortsJetzt(jetzt: Date): { heute: string; minute: number } {
  const o = ortszeit(jetzt, ZEITZONE);
  return { heute: o.datum, minute: o.minute };
}

/**
 * Loads the overview in the context of the person (RLS limits groups, playlists and campaigns
 * to their areas). `it` adds players and the status of the devices; `spielplan` the hint
 * „Neu in der API“ (only for those who work with the performance schedule).
 */
export async function uebersichtLaden(
  c: PoolClient,
  opt: { it: boolean; spielplan: boolean },
  jetzt = new Date(),
): Promise<Uebersicht> {
  const { heute, minute } = ortsJetzt(jetzt);
  const flotte = opt.it ? await listFlotte(c, jetzt.getTime()) : [];

  const gruppenZeilen = (
    await c.query<{ id: string; name: string; bereich: string }>(
      `SELECT g.id, g.name, b.name AS bereich
         FROM gruppen g JOIN bereiche b ON b.id = g.bereich_id
        ORDER BY b.name, g.name`,
    )
  ).rows;

  const gruppen: GruppeHeute[] = [];
  const aufmerksamkeit: Aufmerksamkeit[] = [];
  for (const g of gruppenZeilen) {
    const gp = await gruppenPlan(c, g.id, heute, heute);
    if (!gp) continue;
    const tag = tagesVerlauf(gp.plan, heute);
    const wt = wochenTag(gp, tag);
    if (gruppen.length < MAX_GRUPPEN) {
      gruppen.push({
        id: g.id,
        name: g.name,
        bereich: g.bereich,
        leiste: leisteAus(wt.balken, wt.laenge, minute),
        player: flotte.filter((z) => z.gruppeId === g.id).map(kaestchenAus),
      });
    }
    // warnings of the schedule check for today (empty playlists, missing versions, gaps)
    for (const h of pruefen(gp, [tag])) {
      if (h.schwere !== 'warnung') continue;
      aufmerksamkeit.push({
        art: 'zeitplan',
        marke: h.art === 'luecke' ? 'Lücke' : 'Zeitplan',
        titel: g.name,
        text: h.text,
        links: [{ text: 'Zeitplan öffnen', href: `/zeitplaene/${g.id}` }],
      });
    }
  }

  // devices (IT): offline first, then warnings
  const geraete: Aufmerksamkeit[] = [];
  for (const z of flotte) {
    const offline = z.status === 'offline';
    if (!offline && z.status !== 'warnung') continue;
    geraete.push({
      art: offline ? 'offline' : 'warnung',
      marke: offline ? 'Offline' : 'Warnung',
      titel: `${z.name} (${z.kuerzel})`,
      text: [z.gruppe, ...z.hinweise].filter(Boolean).join(' · '),
      links: [{ text: 'Diagnose öffnen', href: `/bildschirme/${z.id}/diagnose` }],
    });
  }
  geraete.sort((a, b) => (a.art === b.art ? 0 : a.art === 'offline' ? -1 : 1));

  const neu = opt.spielplan ? await neueProduktionen(c, jetzt) : [];
  const neuHinweise: Aufmerksamkeit[] = neu.map((p) => ({
    art: 'neu',
    marke: 'Neu in der API',
    titel: p.titel,
    text: p.naechster
      ? `seit ${kurzDatum(p.erstmals)} · nächster Termin am ${kurzDatum(p.naechster)}`
      : `seit ${kurzDatum(p.erstmals)}`,
    links: [
      { text: 'Fokus-Folie anlegen', href: `/inhalte/playlists?fokus=${p.id}`, haupt: true },
      { text: 'Kampagne anlegen', href: `/inhalte/kampagnen/neu?produktion=${p.id}` },
    ],
  }));

  const k = await c.query<{
    id: string;
    titel: string;
    gruppen: string[];
    start: string;
    ende: string | null;
    aktiv: boolean;
  }>(
    `SELECT k.id, p.titel, k.start::text AS start, k.ende::text AS ende, k.start <= $1::date AS aktiv,
            coalesce((SELECT array_agg(g.name ORDER BY g.name) FROM gruppen g
                       WHERE g.id = ANY (k.gruppen)), '{}') AS gruppen
       FROM kampagnen k JOIN spielplan_produktionen p ON p.id = k.produktion_id
      WHERE k.status = 'veroeffentlicht' AND (k.ende IS NULL OR k.ende >= $1::date)
      ORDER BY k.start, p.titel`,
    [heute],
  );
  const kurz = ({ id, titel, gruppen, start, ende }: (typeof k.rows)[number]): KampagneKurz => ({
    id,
    titel,
    gruppen,
    start,
    ende,
  });

  const f = await c.query<{ folien: number; playlists: number }>(
    `SELECT count(DISTINCT pf.folie_id)::int AS folien, count(DISTINCT pf.playlist_id)::int AS playlists
       FROM playlist_folien pf
      WHERE pf.playlist_id IN (SELECT playlist_id FROM zeitplan_eintraege)`,
  );

  return {
    zahlen: {
      online: opt.it
        ? flotte.filter((z) => z.status === 'online' || z.status === 'warnung').length
        : null,
      gesamt: opt.it ? flotte.length : null,
      offline: opt.it ? flotte.filter((z) => z.status === 'offline').length : null,
      warnung: opt.it ? flotte.filter((z) => z.status === 'warnung').length : null,
      kampagnen: k.rows.filter((r) => r.aktiv).length,
      folien: f.rows[0]?.folien ?? 0,
      playlists: f.rows[0]?.playlists ?? 0,
      neu: opt.spielplan ? neu.length : null,
    },
    aufmerksamkeit: [...geraete, ...neuHinweise, ...aufmerksamkeit],
    gruppen,
    weitereGruppen: Math.max(0, gruppenZeilen.length - gruppen.length),
    kampagnen: k.rows.filter((r) => r.aktiv).map(kurz),
    geplant: k.rows.filter((r) => !r.aktiv).map(kurz),
  };
}

export interface NeueProduktion {
  id: string;
  titel: string;
  erstmals: string;
  naechster: string | null;
}

/**
 * Productions that came from the API in the last NEU_TAGE days and have neither a focus slide
 * nor a campaign yet (decision 12/2026), with their next date.
 */
export async function neueProduktionen(
  c: PoolClient,
  jetzt = new Date(),
): Promise<NeueProduktion[]> {
  const { rows } = await c.query<NeueProduktion>(
    `SELECT p.id, p.titel, to_char(p.erstmals_am AT TIME ZONE $3, 'YYYY-MM-DD') AS erstmals,
            (SELECT to_char(min(t.beginn) AT TIME ZONE $3, 'YYYY-MM-DD') FROM spielplan_termine t
              WHERE t.produktion_id = p.id AND t.beginn >= $1) AS naechster
       FROM spielplan_produktionen p
      WHERE p.aktiv AND p.erstmals_am >= $1::timestamptz - make_interval(days => $2)
        AND NOT EXISTS (SELECT 1 FROM folien f
                         WHERE f.vorlage = 'fokus' AND f.einstellungen ->> 'produktion' = p.id::text)
        AND NOT EXISTS (SELECT 1 FROM kampagnen k WHERE k.produktion_id = p.id)
      ORDER BY p.erstmals_am DESC, p.titel
      LIMIT 20`,
    [jetzt, NEU_TAGE, ZEITZONE],
  );
  return rows;
}

/** „23.1.“ from „2027-01-23“. */
export function kurzDatum(datum: string): string {
  const [, m, d] = datum.split('-');
  return `${Number(d)}.${Number(m)}.`;
}
