// Week view, check and time travel of a group's schedule (spec 9.1). The plan is built from
// the database like the manifest, and resolved with the same function as on the player.
import {
  ergebnisSchluessel,
  nachDatum,
  ortsMitternacht,
  ortszeit,
  tagesVerlauf,
  zusammenfassen,
  zustand,
  type Abschnitt,
  type Ebene,
  type Eintrag,
  type Plan,
  type Tag,
  type Wochentag,
  type Zustand,
} from '@infobildschirme/schedule';
import type { PoolClient } from 'pg';
import { kalenderText, tageText, zeitText } from '../inhalte-text.ts';
import { EINTRAG_SPALTEN, heuteBerlin, type EintragZeile } from './inhalte.ts';
import { vorlagenHinweise, vorlagenZeilen, type VorlagenHinweis } from './vorlagen-pruefung.ts';

export const ZEITZONE = 'Europe/Berlin';
/** How far the week view and the check look ahead (decision 12/2026). */
export const WOCHEN_VORAUS = 8;
/** End of a performance without one in the API (decision 12/2026). */
const OHNE_ENDE_STUNDEN = 3;

export interface GruppeKopf {
  id: string;
  name: string;
  bereich_id: string;
  bereich: string;
  einlass_minuten: number;
  /** Venues whose performances extend the shutdown time (from 0.73.0). */
  abschalt_spielstaetten: string[];
}

export interface PlaylistInfo {
  id: string;
  name: string;
  ausrichtung: 'quer' | 'hoch' | 'beides';
  folien: number;
  /** Image and video slides without a portrait or landscape version. */
  ohne_hoch: number;
  ohne_quer: number;
}

export interface BildschirmInfo {
  kuerzel: string;
  name: string;
  ausrichtung: 'quer' | 'hoch';
}

export interface AusnahmeInfo {
  id: string;
  name: string;
  wirkung: 'wochenplan' | 'rueckfall' | 'aus';
}

/** Everything about a group's schedule for a period: the plan and names for the texts. */
export interface GruppenPlan {
  gruppe: GruppeKopf;
  plan: Plan;
  eintraege: EintragZeile[];
  playlists: Map<string, PlaylistInfo>;
  ausnahmen: Map<string, AusnahmeInfo>;
  bildschirme: BildschirmInfo[];
  /** Template slides that are skipped or empty in this group. */
  vorlagen: VorlagenHinweis[];
}

/** Loads the plan of a group for [von, bis] (local dates); null if the group is not visible. */
export async function gruppenPlan(
  c: PoolClient,
  gruppeId: string,
  von: string,
  bis: string,
): Promise<GruppenPlan | null> {
  const g = await c.query<
    GruppeKopf & {
      aus_ab: string | null;
      an_um: string | null;
      wochenende: boolean;
      verlaengern: boolean;
    }
  >(
    `SELECT g.id, g.name, g.bereich_id, b.name AS bereich, g.abschalt_spielstaetten, b.einlass_minuten,
            to_char(g.abschalt_von, 'HH24:MI') AS aus_ab, to_char(g.abschalt_bis, 'HH24:MI') AS an_um,
            g.abschalt_wochenende AS wochenende, g.abschalt_verlaengern AS verlaengern
       FROM gruppen g JOIN bereiche b ON b.id = g.bereich_id WHERE g.id = $1`,
    [gruppeId],
  );
  const k = g.rows[0];
  if (!k) return null;
  const eintraege = (
    await c.query<EintragZeile>(
      `SELECT ${EINTRAG_SPALTEN}
         FROM zeitplan_eintraege z JOIN playlists p ON p.id = z.playlist_id
        WHERE z.gruppe_id = $1
        ORDER BY z.art, z.datum NULLS FIRST, z.modus, z.von NULLS FIRST, p.name`,
      [gruppeId],
    )
  ).rows;
  const ausnahmen = (
    await c.query<AusnahmeInfo & { von: string; bis: string; gruppe: boolean }>(
      `SELECT id, name, wirkung, von::text AS von, bis::text AS bis, gruppe_id IS NOT NULL AS gruppe
         FROM zeitplan_ausnahmen
        WHERE bereich_id = $1 AND (gruppe_id IS NULL OR gruppe_id = $2)
          AND bis >= $3::date AND von <= $4::date
        ORDER BY von, id`,
      [k.bereich_id, gruppeId, von, bis],
    )
  ).rows;
  // All performances with their venue (from 0.73.0): each entry „Bei Vorstellung“ and the
  // shutdown time count only their own venues (packages/schedule) – also for a draft entry
  // that names other venues than the saved ones.
  const vorstellungen = (
    await c.query<{ beginn: Date; ende: Date; spielstaette: string }>(
      `SELECT DISTINCT t.beginn, coalesce(t.ende, t.beginn + make_interval(hours => $3)) AS ende,
              t.spielstaette
         FROM spielplan_termine t JOIN spielplan_produktionen p ON p.id = t.produktion_id
        WHERE p.aktiv AND t.spielstaette IS NOT NULL
          AND t.beginn >= ($1::date - 1)::timestamp AT TIME ZONE '${ZEITZONE}'
          AND t.beginn < ($2::date + 2)::timestamp AT TIME ZONE '${ZEITZONE}'
        ORDER BY t.beginn`,
      [von, bis, OHNE_ENDE_STUNDEN],
    )
  ).rows;
  const playlistIds = [...new Set(eintraege.map((e) => e.playlist_id))];
  const playlists = (
    await c.query<PlaylistInfo>(
      `SELECT p.id, p.name, p.ausrichtung,
              (SELECT count(*)::int FROM playlist_folien pf WHERE pf.playlist_id = p.id) AS folien,
              (SELECT count(*)::int FROM playlist_folien pf JOIN folien f ON f.id = pf.folie_id
                WHERE pf.playlist_id = p.id AND f.medium_id IS NOT NULL
                  AND NOT EXISTS (SELECT 1 FROM medien_varianten v
                                   WHERE v.medium_id = f.medium_id AND v.art = 'hoch')) AS ohne_hoch,
              (SELECT count(*)::int FROM playlist_folien pf JOIN folien f ON f.id = pf.folie_id
                WHERE pf.playlist_id = p.id AND f.medium_id IS NOT NULL
                  AND NOT EXISTS (SELECT 1 FROM medien_varianten v
                                   WHERE v.medium_id = f.medium_id AND v.art = 'quer')) AS ohne_quer
         FROM playlists p WHERE p.id = ANY ($1::uuid[])`,
      [playlistIds],
    )
  ).rows;
  const bildschirme = (
    await c.query<BildschirmInfo>(
      `SELECT 'S-' || lpad(nummer::text, 2, '0') AS kuerzel, name, ausrichtung
         FROM bildschirme WHERE gruppe_id = $1 AND ausgemustert_am IS NULL ORDER BY nummer`,
      [gruppeId],
    )
  ).rows;
  const plan: Plan = {
    zeitzone: ZEITZONE,
    abschaltzeit:
      k.aus_ab && k.an_um
        ? {
            aus_ab: k.aus_ab,
            an_um: k.an_um,
            wochenende: k.wochenende,
            verlaengern: k.verlaengern,
            spielstaetten: k.abschalt_spielstaetten,
          }
        : null,
    eintraege: eintraege.map(alsEintrag),
    vorstellungen: vorstellungen.map((v) => ({
      beginn: v.beginn.toISOString(),
      ende: v.ende.toISOString(),
      spielstaette: v.spielstaette,
    })),
    einlass_minuten: k.einlass_minuten,
    ausnahmen: ausnahmen.map((a) => ({
      id: a.id,
      von: a.von,
      bis: a.bis,
      wirkung: a.wirkung,
      gruppe: a.gruppe,
    })),
  };
  return {
    gruppe: {
      id: k.id,
      name: k.name,
      bereich_id: k.bereich_id,
      bereich: k.bereich,
      einlass_minuten: k.einlass_minuten,
      abschalt_spielstaetten: k.abschalt_spielstaetten,
    },
    plan,
    eintraege,
    playlists: new Map(playlists.map((p) => [p.id, p])),
    ausnahmen: new Map(
      ausnahmen.map((a) => [a.id, { id: a.id, name: a.name, wirkung: a.wirkung }]),
    ),
    bildschirme,
    vorlagen: vorlagenHinweise(await vorlagenZeilen(c, playlistIds, gruppeId)),
  };
}

function alsEintrag(e: EintragZeile): Eintrag {
  if (e.art === 'sonder') {
    return {
      id: e.id,
      art: 'sonder',
      playlist_id: e.playlist_id,
      datum: e.datum!,
      von: e.von!,
      bis: e.bis!,
    };
  }
  if (e.art === 'spielplan') {
    return {
      id: e.id,
      art: 'standard',
      modus: 'spielplan',
      playlist_id: e.playlist_id,
      tage: (e.tage ?? []) as Wochentag[],
      gueltig_ab: e.gueltig_ab,
      gueltig_bis: e.gueltig_bis,
      spielstaetten: e.spielstaetten ?? [],
    };
  }
  return {
    id: e.id,
    art: 'standard',
    modus: 'fest',
    playlist_id: e.playlist_id,
    tage: (e.tage ?? []) as Wochentag[],
    von: e.von!,
    bis: e.bis!,
    gueltig_ab: e.gueltig_ab,
    gueltig_bis: e.gueltig_bis,
  };
}

// ---------------------------------------------------------------- Texts

export const EBENE_TEXT: Record<Ebene, string> = {
  notfall: 'Notfall',
  sonder: 'Sonder-Eintrag',
  ausnahme: 'Ausnahme',
  abschaltzeit: 'Abschaltzeit',
  spielplan: 'Aus dem Spielplan',
  fest: 'Feste Uhrzeit',
  rueckfall: 'Rückfall',
};

const WIRKUNG_KURZ = { aus: 'aus', rueckfall: 'nur Rückfall', wochenplan: 'Wochenplan gilt' };

function playlistName(gp: GruppenPlan, eintragId: string | null): string {
  const e = gp.eintraege.find((x) => x.id === eintragId);
  return e ? `„${e.playlist}“` : '';
}

/** What is visible in a section, in words. */
export function ergebnisText(gp: GruppenPlan, z: Zustand): string {
  const e = z.ergebnis;
  if (e.art === 'playlist') return playlistName(gp, e.eintrag_id);
  if (z.ebene === 'ausnahme') {
    const a = gp.ausnahmen.get(z.spuren.ausnahme?.id ?? '');
    return `${a ? a.name : 'Ausnahme'}: ${e.art === 'aus' ? 'aus' : 'nur Rückfall'}`;
  }
  if (e.art === 'aus') return 'Aus';
  if (e.art === 'notfall') return 'Notfall';
  return 'Rückfall';
}

/** What one level says in a section (lane), or null if it says nothing. */
function spurText(gp: GruppenPlan, ebene: SpurEbene, z: Zustand): string | null {
  const s = z.spuren;
  switch (ebene) {
    case 'sonder':
      return s.sonder ? playlistName(gp, s.sonder) : null;
    case 'ausnahme': {
      if (!s.ausnahme) return null;
      const a = gp.ausnahmen.get(s.ausnahme.id);
      return `${a?.name ?? 'Ausnahme'}: ${WIRKUNG_KURZ[s.ausnahme.wirkung]}`;
    }
    case 'abschaltzeit':
      return s.abschaltzeit === 'aus'
        ? 'Aus'
        : s.abschaltzeit === 'verlaengert'
          ? 'Verlängert (Vorstellung)'
          : null;
    case 'spielplan':
      return s.spielplan ? playlistName(gp, s.spielplan) : null;
    case 'fest':
      return s.fest ? playlistName(gp, s.fest) : null;
  }
}

// ---------------------------------------------------------------- Week

export const SPUR_EBENEN = ['sonder', 'ausnahme', 'abschaltzeit', 'spielplan', 'fest'] as const;
export type SpurEbene = (typeof SPUR_EBENEN)[number];

export interface Stueck {
  von: number;
  bis: number;
  vonZeit: string;
  bisZeit: string;
  ebene: Ebene;
  text: string;
  /** Comes from the entry being added or changed (dashed preview, from 0.64.0). */
  entwurf?: boolean;
}

export interface WochenTag {
  datum: string;
  text: string;
  laenge: number;
  /** What actually plays. */
  balken: Stueck[];
  /** What each level says (only parts where it says something). */
  spuren: { ebene: SpurEbene; stuecke: Stueck[] }[];
}

/** Monday of the week of a local date. */
export function wochenStart(datum: string): string {
  const tag = new Date(`${datum}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return nachDatum(datum, -((tag + 6) % 7));
}

function stueck(a: Abschnitt, ebene: Ebene, text: string): Stueck {
  return { von: a.von, bis: a.bis, vonZeit: a.vonZeit, bisZeit: a.bisZeit, ebene, text };
}

export function wochenTag(gp: GruppenPlan, tag: Tag, entwurfId: string | null = null): WochenTag {
  return {
    datum: tag.datum,
    text: kalenderText(tag.datum).replace(/\.\d{4}$/, '.'),
    laenge: tag.laenge,
    balken: zusammenfassen(tag, ergebnisSchluessel).map((a) => {
      const s = stueck(a, a.zustand.ebene, ergebnisText(gp, a.zustand));
      const e = a.zustand.ergebnis;
      return entwurfId && e.art === 'playlist' && e.eintrag_id === entwurfId
        ? { ...s, entwurf: true }
        : s;
    }),
    spuren: SPUR_EBENEN.map((ebene) => ({
      ebene,
      stuecke: zusammenfassen(tag, (z) => spurText(gp, ebene, z) ?? '')
        .filter((a) => spurText(gp, ebene, a.zustand) !== null)
        .map((a) => stueck(a, ebene, spurText(gp, ebene, a.zustand)!)),
    })),
  };
}

export function woche(
  gp: GruppenPlan,
  montag: string,
  entwurfId: string | null = null,
): WochenTag[] {
  return Array.from({ length: 7 }, (_, i) =>
    wochenTag(gp, tagesVerlauf(gp.plan, nachDatum(montag, i)), entwurfId),
  );
}

/** Id of the entry being added in a preview. */
export const ENTWURF_ID = 'entwurf';

/**
 * The plan with an entry added or (with the same id) replaced – for the dashed preview while
 * adding or changing an entry (from 0.64.0). Pieces that come from it are marked „entwurf“.
 */
export function mitEntwurf(gp: GruppenPlan, e: EintragZeile): GruppenPlan {
  const eintraege = [...gp.eintraege.filter((x) => x.id !== e.id), e];
  return { ...gp, eintraege, plan: { ...gp.plan, eintraege: eintraege.map(alsEintrag) } };
}

export interface JetztDanach {
  jetzt: { ebene: Ebene; text: string; bis: string } | null;
  danach: { ebene: Ebene; text: string; ab: string } | null;
  /** Parts of the day with fallback only, although the group has entries. */
  luecken: number;
}

/** What plays at a minute of a day and what comes next (Zeitpläne overview, from 0.64.0). */
export function jetztDanach(gp: GruppenPlan, tag: WochenTag, minute: number | null): JetztDanach {
  const luecken =
    gp.eintraege.length === 0 ? 0 : tag.balken.filter((b) => b.ebene === 'rueckfall').length;
  if (minute === null) return { jetzt: null, danach: null, luecken };
  const i = tag.balken.findIndex((b) => b.von <= minute && minute < b.bis);
  const j = i >= 0 ? tag.balken[i]! : null;
  const n = i >= 0 ? (tag.balken[i + 1] ?? null) : null;
  return {
    jetzt: j ? { ebene: j.ebene, text: j.text, bis: j.bisZeit } : null,
    danach: n ? { ebene: n.ebene, text: n.text, ab: n.vonZeit } : null,
    luecken,
  };
}

// ---------------------------------------------------------------- Check

export interface Hinweis {
  art: 'keine' | 'luecke' | 'playlist' | 'vorlage' | 'spielplan' | 'nie';
  schwere: 'warnung' | 'info';
  text: string;
}

const WOCHENTAG_KURZ = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

function eintragText(e: EintragZeile): string {
  if (e.art === 'sonder') return `Sonder am ${kalenderText(e.datum!)} ${zeitText(e.von!, e.bis!)}`;
  if (e.art === 'spielplan') return `aus dem Spielplan, ${tageText(e.tage ?? [])}`;
  return `${tageText(e.tage ?? [])} ${zeitText(e.von!, e.bis!)}`;
}

/**
 * Check of the schedule over the given days (spec 9.1 „Prüfung“): gaps with fallback only,
 * empty or unfitting playlists, entries from the performance schedule without performances
 * and entries that never take effect.
 */
export function pruefen(gp: GruppenPlan, tage: Tag[]): Hinweis[] {
  const h: Hinweis[] = [];
  if (gp.eintraege.length === 0) {
    h.push({
      art: 'keine',
      schwere: 'warnung',
      text: 'Keine Einträge: Die Bildschirme zeigen außerhalb der Abschaltzeit nur Logo, Uhr und Datum.',
    });
  } else {
    // Gaps: days with the same times are listed together.
    const nachZeiten = new Map<string, string[]>();
    for (const tag of tage) {
      const luecken = zusammenfassen(tag, ergebnisSchluessel)
        .filter((a) => a.zustand.ebene === 'rueckfall')
        .map((a) => `${a.vonZeit}–${a.bisZeit}`);
      if (luecken.length === 0) continue;
      const schluessel = luecken.join(', ');
      const wt = WOCHENTAG_KURZ[new Date(`${tag.datum}T00:00:00Z`).getUTCDay()]!;
      const [, m, d] = tag.datum.split('-').map(Number);
      nachZeiten.set(schluessel, [...(nachZeiten.get(schluessel) ?? []), `${wt} ${d}.${m}.`]);
    }
    for (const [zeiten, tageListe] of nachZeiten) {
      const wann =
        tageListe.length === tage.length
          ? 'Jeden Tag'
          : tageListe.length > 3
            ? `An ${tageListe.length} Tagen (${tageListe.slice(0, 3).join(', ')} …)`
            : tageListe.join(', ');
      h.push({
        art: 'luecke',
        schwere: 'info',
        text: `${wann} ${zeiten} Uhr nur Rückfall (Logo, Uhr, Datum).`,
      });
    }
  }

  // Playlists: empty, wrong format, slides without a version.
  const gesehen = new Set<string>();
  for (const e of gp.eintraege) {
    const p = gp.playlists.get(e.playlist_id);
    if (!p || gesehen.has(p.id)) continue;
    gesehen.add(p.id);
    if (p.folien === 0) {
      h.push({
        art: 'playlist',
        schwere: 'warnung',
        text: `„${p.name}“ hat keine Folien. Solange sie läuft, zeigen die Bildschirme nur den Rückfall.`,
      });
      continue;
    }
    for (const format of ['hoch', 'quer'] as const) {
      const betroffen = gp.bildschirme.filter((b) => b.ausrichtung === format);
      if (betroffen.length === 0) continue;
      const namen = betroffen.map((b) => `${b.name} (${b.kuerzel})`).join(', ');
      const wort = format === 'hoch' ? 'Hochformat' : 'Querformat';
      if (p.ausrichtung !== 'beides' && p.ausrichtung !== format) {
        h.push({
          art: 'playlist',
          schwere: 'warnung',
          text: `„${p.name}“ ist nicht für das ${wort} gedacht. Auf ${namen} bleibt sie leer.`,
        });
      } else {
        const fehlen = format === 'hoch' ? p.ohne_hoch : p.ohne_quer;
        if (fehlen > 0) {
          h.push({
            art: 'playlist',
            schwere: 'info',
            text: `${fehlen === 1 ? '1 Folie' : `${fehlen} Folien`} von „${p.name}“ ${fehlen === 1 ? 'hat' : 'haben'} keine Fassung im ${wort}. Auf ${namen} ${fehlen === 1 ? 'wird sie' : 'werden sie'} übersprungen.`,
          });
        }
      }
    }
  }

  // Template slides skipped or empty in this group.
  for (const v of gp.vorlagen) h.push({ art: 'vorlage', schwere: v.schwere, text: v.text });

  // Entries from the performance schedule without performances.
  const ohneVorstellung = new Set<string>();
  for (const e of gp.eintraege.filter((x) => x.art === 'spielplan')) {
    if ((e.spielstaetten ?? []).length === 0) {
      ohneVorstellung.add(e.id);
      h.push({
        art: 'spielplan',
        schwere: 'warnung',
        text: `„${e.playlist}“ (Bei Vorstellung) läuft nie: Der Eintrag nennt keine Spielstätte. Wähle sie unter „Bearbeiten“.`,
      });
    } else if (!tage.some((t) => t.abschnitte.some((a) => a.zustand.spuren.spielplan === e.id))) {
      ohneVorstellung.add(e.id);
      h.push({
        art: 'spielplan',
        schwere: 'info',
        text: `„${e.playlist}“ (aus dem Spielplan): In den nächsten ${WOCHEN_VORAUS} Wochen gibt es keine passende Vorstellung.`,
      });
    }
  }

  // Entries that never take effect, with the reason.
  for (const e of gp.eintraege) {
    if (ohneVorstellung.has(e.id)) continue;
    const spur = (z: Zustand) =>
      e.art === 'sonder'
        ? z.spuren.sonder
        : e.art === 'spielplan'
          ? z.spuren.spielplan
          : z.spuren.fest;
    const teile = tage.flatMap((t) => t.abschnitte.filter((a) => spur(a.zustand) === e.id));
    if (teile.length === 0) {
      if (e.art === 'sonder') continue; // past or beyond the window: nothing to check
      h.push({
        art: 'nie',
        schwere: 'info',
        text: `„${e.playlist}“ (${eintragText(e)}) gilt in den nächsten ${WOCHEN_VORAUS} Wochen an keinem Tag.`,
      });
      continue;
    }
    if (
      teile.some(
        (a) =>
          a.zustand.ergebnis.art === 'playlist' &&
          'eintrag_id' in a.zustand.ergebnis &&
          a.zustand.ergebnis.eintrag_id === e.id,
      )
    ) {
      continue;
    }
    const gruende = [...new Set(teile.map((a) => EBENE_TEXT[a.zustand.ebene]))];
    h.push({
      art: 'nie',
      schwere: 'warnung',
      text: `„${e.playlist}“ (${eintragText(e)}) greift nie – verdeckt von: ${gruende.join(', ')}.`,
    });
  }
  return h;
}

// ---------------------------------------------------------------- Time travel

/** The moment of a local date and time (on the switch days the first fitting one). */
export function zeitpunkt(datum: string, uhrzeit: string): Date {
  const [h, m] = uhrzeit.split(':').map(Number) as [number, number];
  const ziel = h * 60 + m;
  const start = ortsMitternacht(datum, ZEITZONE).getTime();
  for (const versatz of [0, -60, 60]) {
    const t = new Date(start + (ziel + versatz) * 60_000);
    const o = ortszeit(t, ZEITZONE);
    if (o.datum === datum && o.minute === ziel) return t;
  }
  // A time that does not exist (spring switch): the moment after the gap.
  return new Date(start + ziel * 60_000);
}

export interface Zeitreise {
  datum: string;
  uhrzeit: string;
  ebene: Ebene;
  ebeneText: string;
  text: string;
  playlist_id: string | null;
  spuren: { ebene: SpurEbene; ebeneText: string; text: string | null }[];
}

export function zeitreise(gp: GruppenPlan, datum: string, uhrzeit: string): Zeitreise {
  const z = zustand({ ...gp.plan, notfall: null }, zeitpunkt(datum, uhrzeit));
  return {
    datum,
    uhrzeit,
    ebene: z.ebene,
    ebeneText: EBENE_TEXT[z.ebene],
    text: ergebnisText(gp, z),
    playlist_id: z.ergebnis.art === 'playlist' ? z.ergebnis.playlist_id : null,
    spuren: SPUR_EBENEN.map((ebene) => ({
      ebene,
      ebeneText: EBENE_TEXT[ebene],
      text: spurText(gp, ebene, z),
    })),
  };
}

/** Today and the last day of the window. */
export function fenster(jetzt = new Date()): { heute: string; ende: string } {
  const heute = heuteBerlin(jetzt);
  return { heute, ende: nachDatum(wochenStart(heute), WOCHEN_VORAUS * 7 - 1) };
}
