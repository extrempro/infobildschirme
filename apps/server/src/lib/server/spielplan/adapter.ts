// Fixed mapping of the Spielplan-API onto our own data model (spec 8.2, decision 12/2026).
// Templates only know this model; when the API changes, only this file changes.
// The API answer is checked loosely: it does not always follow its own JSON schema (e.g.
// category_id comes as number), so ids are accepted as string or number, unknown fields are
// ignored, and a single broken production or performance is skipped and counted.
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { berlinZuUtc } from './zeit.ts';

/** One role with its names, e.g. { rolle: "Inszenierung", namen: ["…"] }. */
export interface Rolle {
  rolle: string;
  namen: string[];
}

export interface Termin {
  auffNr: string;
  beginn: Date;
  ende: Date | null;
  untertitel: string | null;
  terminartId: string | null;
  terminart: string | null;
  sparte: string | null;
  kartenstatus: string | null;
  kartenstatusId: number | null;
  spielstaette: string | null;
  hinweis: string | null;
  musikalischeLeitung: string | null;
  /** First series or festival of the performance. */
  reihe: string | null;
  /** Promotional line of the performance (shown as „Störer“). */
  werbezeile: string | null;
  /** Ticket prices in euros; null = none given (free admission, no sale). */
  preisMin: number | null;
  preisMax: number | null;
  /** Start of the first introduction and its kind. */
  einfuehrung: Date | null;
  einfuehrungArt: 'Einführung' | 'Familieneinführung' | null;
  anzeigegruppen: string[];
}

export interface Produktion {
  schluessel: string;
  titel: string;
  untertitel: string | null;
  kategorie: string | null;
  sparte: string | null;
  beschreibung: string | null;
  pause: string | null;
  bildUrl: string | null;
  bildnachweis: string | null;
  bildAlt: string | null;
  leitung: Rolle[];
  besetzung: Rolle[];
  termine: Termin[];
}

export interface Ergebnis {
  produktionen: Produktion[];
  /** Skipped because they could not be read (count only, no raw texts). */
  uebersprungen: { produktionen: number; termine: number };
}

export class AufbauFehler extends Error {}

const text = z
  .union([z.string(), z.number()])
  .nullish()
  .transform((v) => (v === null || v === undefined ? '' : String(v)));
const id = z.union([z.string(), z.number()]).transform((v) => String(v).trim());
const zahlOderLeer = z.union([z.number(), z.string()]).nullish();

/** Role list: [{ "Rolle": ["Name", { "Unterrolle": ["Name"] }] }] */
const rollenListe = z.array(z.record(z.string(), z.array(z.unknown()))).catch([]);

const terminSchema = z.object({
  auff_nr: id,
  start: z.string().regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/),
  end: text,
  duration: zahlOderLeer,
  subtitle: text,
  performance_type_id: text,
  performance_type: text,
  section: text,
  short_notice: text,
  status: text,
  status_id: z.union([z.number(), z.string()]).nullish(),
  location: text,
  show_in_display_groups: z.array(z.string()).catch([]),
  musical_direction: text,
  tagline: text,
  festivals: z.array(z.object({ title: text })).catch([]),
  price: z.object({ min_price: zahlOderLeer, max_price: zahlOderLeer }).nullish().catch(null),
  introductions: z.array(z.object({ start: text, description: text })).catch([]),
});

/** Price as given („7.00“ or 7); null for empty, zero or nonsense. */
export function preis(wert: unknown): number | null {
  const n = typeof wert === 'number' ? wert : typeof wert === 'string' ? Number(wert.trim()) : NaN;
  return Number.isFinite(n) && n > 0 && n < 1_000_000 ? Math.round(n * 100) / 100 : null;
}

const produktionSchema = z.object({
  title: text,
  subtitle: text,
  category_id: z.union([z.string(), z.number()]).nullish(),
  category_name: text,
  intermission: text,
  synopsis: text,
  picture: text,
  picture_copyright: text,
  picture_copyright_addition: text,
  picture_alt: text,
  production_team: rollenListe,
  cast: rollenListe,
  schedules: z.object({ schedule: z.array(z.unknown()) }),
});

const antwortSchema = z.object({
  dataset: z.object({ production: z.array(z.unknown()) }),
});

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  bdquo: '„',
  ldquo: '“',
  rdquo: '”',
  sbquo: '‚',
  lsquo: '‘',
  rsquo: '’',
  shy: '',
};

/**
 * Plain text from the API's HTML snippets: entities decoded, <br> and paragraphs as line
 * breaks, tags removed until none is left (also tags that only appear after decoding or
 * after removing an inner one). The result is text, never HTML.
 */
export function klartext(wert: string): string {
  const entschluesselt = wert.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (ganz, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
    }
    return ENTITIES[e.toLowerCase()] ?? ganz;
  });
  let text = entschluesselt.replace(/<\s*br\s*\/?>/gi, '\n').replace(/<\/\s*p\s*>/gi, '\n');
  for (let vorher = ''; vorher !== text;) {
    vorher = text;
    text = text.replace(/<\/?[a-z!?][^<>]*>/gi, '');
  }
  // What is left of a tag (an opening "<" without end) goes too.
  text = text.replace(/<(?=[a-z/!?])/gi, '');
  return (
    text
      // control characters except line breaks
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '')
      .split('\n')
      .map((z) => z.replace(/\s+/g, ' ').trim())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  );
}

function oderNull(wert: string, max: number): string | null {
  const t = klartext(wert);
  return t === '' ? null : t.slice(0, max);
}

function namenAus(liste: unknown[]): string[] {
  const out: string[] = [];
  for (const n of liste) {
    if (typeof n === 'string') {
      const t = klartext(n);
      if (t) out.push(t.slice(0, 200));
    }
  }
  return out;
}

/** Roles from a list; nested entries ({ Rolle: [Namen] }) count as roles of their own. */
function rollenAus(liste: Record<string, unknown[]>[], ohne: ReadonlySet<string>): Rolle[] {
  const out: Rolle[] = [];
  for (const eintrag of liste) {
    for (const [rolle, inhalt] of Object.entries(eintrag)) {
      if (ohne.has(rolle)) continue;
      const namen = namenAus(inhalt);
      if (namen.length > 0) out.push({ rolle: klartext(rolle).slice(0, 120), namen });
      for (const teil of inhalt) {
        if (teil && typeof teil === 'object' && !Array.isArray(teil)) {
          for (const [unterrolle, unternamen] of Object.entries(teil as Record<string, unknown>)) {
            if (!Array.isArray(unternamen)) continue;
            const n = namenAus(unternamen);
            if (n.length > 0) out.push({ rolle: klartext(unterrolle).slice(0, 120), namen: n });
          }
        }
      }
    }
  }
  return out;
}

/** The cast sits in "cast"; some productions only have it under production_team → "Cast". */
function besetzungAus(p: z.infer<typeof produktionSchema>): Rolle[] {
  const eigene = rollenAus(p.cast, new Set());
  if (eigene.length > 0) return eigene;
  const imTeam = p.production_team
    .flatMap((e) => (Array.isArray(e.Cast) ? e.Cast : []))
    .filter(
      (x): x is Record<string, unknown[]> =>
        !!x &&
        typeof x === 'object' &&
        !Array.isArray(x) &&
        Object.values(x).every((v) => Array.isArray(v)),
    );
  return rollenAus(imTeam, new Set());
}

export function schluessel(titel: string, untertitel: string | null, kategorie: string): string {
  return createHash('md5')
    .update(JSON.stringify([titel, untertitel ?? '', kategorie]))
    .digest('hex');
}

function termin(roh: unknown): Termin | null {
  const t = terminSchema.safeParse(roh);
  if (!t.success) return null;
  const d = t.data;
  if (!/^[A-Za-z0-9_.-]{1,40}$/.test(d.auff_nr)) return null;
  const beginn = berlinZuUtc(d.start);
  if (!beginn) return null;
  let ende = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(d.end) ? berlinZuUtc(d.end) : null;
  if (ende && ende <= beginn) ende = null;
  const statusId =
    typeof d.status_id === 'number'
      ? d.status_id
      : d.status_id && /^\d+$/.test(d.status_id)
        ? Number(d.status_id)
        : null;
  return {
    auffNr: d.auff_nr,
    beginn,
    ende,
    untertitel: oderNull(d.subtitle, 300),
    terminartId: d.performance_type_id.trim() || null,
    terminart: oderNull(d.performance_type, 120),
    sparte: oderNull(d.section, 60),
    kartenstatus: oderNull(d.status, 300),
    kartenstatusId: statusId,
    spielstaette: oderNull(d.location, 200),
    hinweis: oderNull(d.short_notice, 300),
    musikalischeLeitung: oderNull(d.musical_direction, 300),
    reihe: d.festivals.map((f) => oderNull(f.title, 200)).find((x) => x !== null) ?? null,
    werbezeile: oderNull(d.tagline, 300),
    ...preise(d.price),
    ...einfuehrungAus(d.introductions, beginn),
    anzeigegruppen: [...new Set(d.show_in_display_groups.map((g) => klartext(g).slice(0, 120)))]
      .filter((g) => g !== '')
      .sort(),
  };
}

function preise(p: { min_price?: unknown; max_price?: unknown } | null | undefined) {
  let min = preis(p?.min_price);
  let max = preis(p?.max_price);
  if (min === null) min = max;
  if (max === null) max = min;
  if (min !== null && max !== null && max < min) [min, max] = [max, min];
  return { preisMin: min, preisMax: max };
}

/** First introduction with a start before the performance (decision 12/2026). */
function einfuehrungAus(liste: { start: string; description: string }[], beginn: Date) {
  for (const e of liste) {
    if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(e.start)) continue;
    const zeit = berlinZuUtc(e.start);
    if (!zeit || zeit >= beginn || beginn.getTime() - zeit.getTime() > 6 * 3_600_000) continue;
    const art = /^\s*familien/i.test(klartext(e.description)) ? 'Familieneinführung' : 'Einführung';
    return { einfuehrung: zeit, einfuehrungArt: art as 'Einführung' | 'Familieneinführung' };
  }
  return { einfuehrung: null, einfuehrungArt: null };
}

/** Reads the API answer; throws AufbauFehler when its basic structure is not there. */
export function auslesen(antwort: unknown): Ergebnis {
  const a = antwortSchema.safeParse(antwort);
  if (!a.success) throw new AufbauFehler('Aufbau der Antwort unbekannt (dataset.production fehlt)');
  const nachSchluessel = new Map<string, Produktion>();
  const gesehen = new Set<string>();
  const uebersprungen = { produktionen: 0, termine: 0 };
  for (const roh of a.data.dataset.production) {
    const p = produktionSchema.safeParse(roh);
    const titel = p.success ? klartext(p.data.title).slice(0, 300) : '';
    if (!p.success || titel === '') {
      uebersprungen.produktionen += 1;
      continue;
    }
    const d = p.data;
    const untertitel = oderNull(d.subtitle, 300);
    const kategorieId =
      d.category_id === null || d.category_id === undefined ? '' : String(d.category_id);
    const key = schluessel(titel, untertitel, kategorieId);
    const termine: Termin[] = [];
    for (const t of d.schedules.schedule) {
      const gelesen = termin(t);
      if (!gelesen || gesehen.has(gelesen.auffNr)) {
        uebersprungen.termine += 1;
        continue;
      }
      gesehen.add(gelesen.auffNr);
      termine.push(gelesen);
    }
    const bild = /^https?:\/\/\S+$/.test(d.picture.trim()) ? d.picture.trim().slice(0, 1000) : null;
    const nachweis = [d.picture_copyright, d.picture_copyright_addition]
      .map((x) => klartext(x))
      .filter((x) => x !== '')
      .join(' ');
    const vorhanden = nachSchluessel.get(key);
    if (vorhanden) {
      // Same title, subtitle and category twice: one production with all performances.
      vorhanden.termine.push(...termine);
      continue;
    }
    const sparten = new Set(termine.map((t) => t.sparte).filter((s): s is string => !!s));
    nachSchluessel.set(key, {
      schluessel: key,
      titel,
      untertitel,
      kategorie: oderNull(d.category_name, 120),
      sparte: sparten.size === 1 ? [...sparten][0]! : null,
      beschreibung: oderNull(d.synopsis, 20000),
      pause: oderNull(d.intermission, 200),
      bildUrl: bild,
      bildnachweis: bild && nachweis ? nachweis.slice(0, 300) : null,
      bildAlt: bild ? oderNull(d.picture_alt, 500) : null,
      leitung: rollenAus(d.production_team, new Set(['Cast'])),
      besetzung: besetzungAus(d),
      termine,
    });
  }
  const produktionen = [...nachSchluessel.values()];
  for (const p of produktionen) p.termine.sort((x, y) => x.beginn.getTime() - y.beginn.getTime());
  return { produktionen, uebersprungen };
}

export function anzahlTermine(e: Ergebnis): number {
  return e.produktionen.reduce((n, p) => n + p.termine.length, 0);
}
