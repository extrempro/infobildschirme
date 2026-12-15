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
  art: 'offline' | 'warnung' | 'zeitplan' | 'bereich';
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
    /** Notes (0.102.0): running now and planned. */
    hinweise: { laeuft: number; geplant: number };
    /** Groups with entries that show only the fallback later today. */
    luecken: { anzahl: number; erste: { id: string; gruppe: string; ab: string } | null };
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
 * to their areas). `it` adds players and the status of the devices.
 */
export async function uebersichtLaden(
  c: PoolClient,
  opt: { it: boolean },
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
  const luecken: { id: string; gruppe: string; ab: string; von: number }[] = [];
  for (const g of gruppenZeilen) {
    const gp = await gruppenPlan(c, g.id, heute, heute);
    if (!gp) continue;
    const tag = tagesVerlauf(gp.plan, heute);
    const wt = wochenTag(gp, tag);
    // gap still to come today: fallback only, although the group has entries
    const luecke =
      gp.eintraege.length > 0
        ? wt.balken.find((b) => b.ebene === 'rueckfall' && b.bis > minute)
        : undefined;
    if (luecke) {
      luecken.push({
        id: g.id,
        gruppe: g.name,
        ab: luecke.von <= minute ? 'jetzt' : `ab ${luecke.vonZeit}`,
        von: Math.max(luecke.von, minute),
      });
    }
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

  // areas without SSO group (IT): nobody but the IT can sign in for them
  const bereiche: Aufmerksamkeit[] = opt.it
    ? (
        await c.query<{ id: string; name: string }>(
          `SELECT b.id, b.name FROM bereiche b
            WHERE b.archiviert_am IS NULL
              AND NOT EXISTS (SELECT 1 FROM sso_gruppen s WHERE s.bereich_id = b.id)
            ORDER BY b.name`,
        )
      ).rows.map((b) => ({
        art: 'bereich' as const,
        marke: 'Anmeldung',
        titel: b.name,
        text: 'Keine SSO-Gruppe – außer der IT kann sich niemand für diesen Bereich anmelden.',
        links: [
          { text: 'SSO-Gruppe hinzufügen', href: '/verwaltung/gruppen', haupt: true },
          { text: 'Bereich öffnen', href: `/verwaltung/bereiche/${b.id}` },
        ],
      }))
    : [];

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

  // notes running now and planned (same rule as the list: ab ≤ now < bis)
  const h = await c.query<{ laeuft: number; geplant: number }>(
    `SELECT count(*) FILTER (WHERE ab <= $1 AND bis > $1)::int AS laeuft,
            count(*) FILTER (WHERE ab > $1)::int AS geplant
       FROM hinweise`,
    [jetzt],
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
      hinweise: { laeuft: h.rows[0]?.laeuft ?? 0, geplant: h.rows[0]?.geplant ?? 0 },
      luecken: {
        anzahl: luecken.length,
        erste:
          luecken
            .sort((a, b) => a.von - b.von)
            .map(({ id, gruppe, ab }) => ({ id, gruppe, ab }))[0] ?? null,
      },
    },
    aufmerksamkeit: [...geraete, ...bereiche, ...aufmerksamkeit],
    gruppen,
    weitereGruppen: Math.max(0, gruppenZeilen.length - gruppen.length),
    kampagnen: k.rows.filter((r) => r.aktiv).map(kurz),
    geplant: k.rows.filter((r) => !r.aktiv).map(kurz),
  };
}

/** „23.1.“ from „2027-01-23“. */
export function kurzDatum(datum: string): string {
  const [, m, d] = datum.split('-');
  return `${Number(d)}.${Number(m)}.`;
}
