// Slide „Seite“ (from 0.54.0, decision 12/2026): a fixed grid of zones, each with a medium,
// text or a live block from the performance schedule. Zones belong to the slide, not the group.
import { istDatum } from '@infobildschirme/schedule';
import { z } from 'zod';
import { SYMBOLE } from './wegweiser.ts';

const id = z.uuid();
const sha256 = z.string().regex(/^[0-9a-f]{64}$/);
const text = (max: number) => z.string().min(1).max(max);

/** Grids; the player stacks the zones on portrait screens. */
export const RASTER = ['vollbild', 'fuss', 'seite', 'halb', 'seite_fuss'] as const;
export type Raster = (typeof RASTER)[number];
/** Grids offered for new pages (from 0.88.0): the foot strip belongs to the playlist now. */
export const SEITEN_RASTER = ['vollbild', 'seite', 'halb'] as const satisfies readonly Raster[];
export type SeitenRaster = (typeof SEITEN_RASTER)[number];

/** Contents of a place of a foot strip (from 0.88.0), left to right; „text“ from 0.89.0. */
export const FUSS_INHALTE = ['logo', 'uhr', 'vorstellung', 'adresse', 'text', 'leer'] as const;
export type FussInhalt = (typeof FUSS_INHALTE)[number];
const fussInhalt = z.enum(FUSS_INHALTE);

/** Symbols of foot texts (from 0.89.0): those of the wayfinding view and eight more. */
export const FUSS_SYMBOLE = [
  'information',
  'achtung',
  'einlass',
  'beginn',
  'kasse',
  ...SYMBOLE.filter((s) => s !== 'information'),
  'treppe',
  'barrierefrei',
  'handy',
  'foto',
] as const;
export type FussSymbol = (typeof FUSS_SYMBOLE)[number];
/** Change of the texts by the clock, seconds (from 0.89.0). */
export const FUSS_TAKTE = [8, 10, 15, 20] as const;
export const FUSS_TEXT_MAX = 80;

/** A text of the foot strip; „wichtig“ shows it as a band over the whole strip until „bis“. */
export const fussTextSchema = z.strictObject({
  text: text(FUSS_TEXT_MAX),
  symbol: z.enum(FUSS_SYMBOLE).nullable(),
  wichtig: z.boolean(),
  /** Last day (inclusive, local date); null = no end. */
  bis: z.string().refine(istDatum, 'Datum im Format JJJJ-MM-TT').nullable(),
});
export type FussText = z.infer<typeof fussTextSchema>;

/** Foot strip of a playlist: under all its slides, standing still on a change. */
export const fussleisteSchema = z
  .strictObject({
    plaetze: z.tuple([fussInhalt, fussInhalt, fussInhalt]),
    /** From 0.89.0: „ganz“ = the texts take the whole strip, the clock stays small on the right. */
    aufteilung: z.enum(['plaetze', 'ganz']).optional(),
    texte: z.array(fussTextSchema).max(3).optional(),
    takt_s: z.union(FUSS_TAKTE.map((t) => z.literal(t))).optional(),
    /** Texts too long for the smallest size may run (indoor rooms; never „wichtig“). */
    lauftext: z.literal(true).optional(),
  })
  .refine((f) => f.texte === undefined || f.texte.filter((t) => t.wichtig).length <= 1, {
    message: 'Nur ein Text kann wichtig sein',
  });
export type Fussleiste = z.infer<typeof fussleisteSchema>;

/** Zones of each grid in order; „fuss“ is always a flat strip of small blocks. */
export const RASTER_ZONEN: Record<
  Raster,
  readonly ('haupt' | 'seite' | 'links' | 'rechts' | 'fuss')[]
> = {
  vollbild: ['haupt'],
  fuss: ['haupt', 'fuss'],
  seite: ['haupt', 'seite'],
  halb: ['links', 'rechts'],
  seite_fuss: ['haupt', 'seite', 'fuss'],
};
export type ZonenId = (typeof RASTER_ZONEN)[Raster][number];

/** Share of the screen per zone: [width, height] as fractions, landscape and portrait. */
const GROESSE: Record<'quer' | 'hoch', Record<Raster, [number, number][]>> = {
  quer: {
    vollbild: [[1, 1]],
    fuss: [
      [1, 0.88],
      [1, 0.12],
    ],
    seite: [
      [0.68, 1],
      [0.32, 1],
    ],
    halb: [
      [0.5, 1],
      [0.5, 1],
    ],
    seite_fuss: [
      [0.68, 0.88],
      [0.32, 0.88],
      [1, 0.12],
    ],
  },
  hoch: {
    vollbild: [[1, 1]],
    fuss: [
      [1, 0.91],
      [1, 0.09],
    ],
    seite: [
      [1, 0.6],
      [1, 0.4],
    ],
    halb: [
      [1, 0.5],
      [1, 0.5],
    ],
    seite_fuss: [
      [1, 0.55],
      [1, 0.36],
      [1, 0.09],
    ],
  },
};

/** Size of each zone in pixels of a 1920 × 1080 (or 1080 × 1920) screen. */
export function zonenGroesse(
  raster: Raster,
  ausrichtung: 'quer' | 'hoch',
): { breite: number; hoehe: number }[] {
  const [w, h] = ausrichtung === 'quer' ? [1920, 1080] : [1080, 1920];
  return GROESSE[ausrichtung][raster].map(([b, hh]) => ({
    breite: Math.round(b * w),
    hoehe: Math.round(hh * h),
  }));
}

/** Place of each zone as fractions of the screen (0–1): left, top, width, height. */
export interface ZonenLage {
  links: number;
  oben: number;
  breite: number;
  hoehe: number;
}

/**
 * Where the zones sit (the editor marks them on its preview). Upright, and with the foot
 * only, the zones are stacked; „Haupt + Seite + Fuß“ has the two upper zones side by side.
 */
export function zonenLage(raster: Raster, ausrichtung: 'quer' | 'hoch'): ZonenLage[] {
  const g = GROESSE[ausrichtung][raster];
  const gestapelt = ausrichtung === 'hoch' || raster === 'fuss' || raster === 'vollbild';
  let x = 0;
  let y = 0;
  return g.map(([breite, hoehe], i) => {
    let l: ZonenLage;
    if (gestapelt) {
      l = { links: 0, oben: y, breite, hoehe };
      y += hoehe;
    } else if (raster === 'seite_fuss' && i === 2) {
      l = { links: 0, oben: g[0]![1], breite, hoehe };
    } else {
      l = { links: x, oben: 0, breite, hoehe };
      x += breite;
    }
    return l;
  });
}

/** Orientation of a zone: which version of a medium fits it. */
export function zonenAusrichtung(
  raster: Raster,
  ausrichtung: 'quer' | 'hoch',
  index: number,
): 'quer' | 'hoch' {
  const g = zonenGroesse(raster, ausrichtung)[index];
  return g && g.breite >= g.hoehe ? 'quer' : 'hoch';
}

/** Alignment of a text block (from 0.86.0): across and from top to bottom. */
export const AUSRICHTUNGEN = ['links', 'mitte', 'rechts'] as const;
export type Ausrichtung = (typeof AUSRICHTUNGEN)[number];
export const SENKRECHT = ['oben', 'mitte', 'unten'] as const;
export type Senkrecht = (typeof SENKRECHT)[number];
/** Arrangement of the foot strip (from 0.86.0); „verteilt“ spreads the parts over the width. */
export const VERTEILUNGEN = ['links', 'mitte', 'rechts', 'verteilt'] as const;
export type Verteilung = (typeof VERTEILUNGEN)[number];

export const textZone = z.strictObject({
  art: z.literal('text'),
  oberzeile: text(60).nullable(),
  titel: text(120),
  text: text(400).nullable(),
  hinweis: text(120).nullable(),
  /** From 0.86.0; missing = left, centred vertically (as before). */
  ausrichtung: z.enum(AUSRICHTUNGEN).optional(),
  senkrecht: z.enum(SENKRECHT).optional(),
});

export const mediumZone = z.strictObject({
  art: z.literal('medium'),
  medium: z.enum(['bild', 'video']),
  /** Version for the orientation of this zone. */
  datei: sha256,
});

/** Live blocks from the performance schedule (`spielplan` of the manifest). */
export const bausteinZone = z.discriminatedUnion('baustein', [
  /** One production: image, title, next dates. */
  z.strictObject({ art: z.literal('baustein'), baustein: z.literal('produktion'), produktion: id }),
  /** Upcoming performances, filtered. */
  z.strictObject({
    art: z.literal('baustein'),
    baustein: z.literal('termine'),
    spielstaette: text(200).nullable(),
    sparte: text(60).nullable(),
    produktion: id.nullable(),
    kartenstatus: z.boolean(),
  }),
  /** Next premiere: the server picks the production; null = none known. */
  z.strictObject({
    art: z.literal('baustein'),
    baustein: z.literal('premiere'),
    produktion: id.nullable(),
    beginn: z.iso.datetime({ offset: true }).nullable(),
  }),
  /** Today's performances; „ueberspringen“: the slide is skipped when nothing is left. */
  z.strictObject({
    art: z.literal('baustein'),
    baustein: z.literal('heute'),
    spielstaette: text(200).nullable(),
    leer: z.enum(['ueberspringen', 'hinweis']),
  }),
  /** This or next week (Monday to Sunday). */
  z.strictObject({
    art: z.literal('baustein'),
    baustein: z.literal('woche'),
    woche: z.enum(['diese', 'naechste']),
  }),
]);

/** Flat strip: any of next performance today, clock and date, web address (with QR), logo. */
export const fussZone = z.strictObject({
  art: z.literal('fuss'),
  vorstellung: z.boolean(),
  uhr: z.boolean(),
  adresse: z.boolean(),
  logo: z.boolean(),
  /** From 0.86.0; missing = left (as before). */
  verteilung: z.enum(VERTEILUNGEN).optional(),
});

export const zoneSchema = z.union([textZone, mediumZone, bausteinZone, fussZone]);
export type Zone = z.infer<typeof zoneSchema>;
export type BausteinZone = z.infer<typeof bausteinZone>;
export type FussZone = z.infer<typeof fussZone>;

export const seiteFolieSchema = z
  .strictObject({
    id,
    art: z.literal('seite'),
    /** Display time; with a video in a zone its length. */
    dauer_ms: z.int().min(1000).max(3_600_000),
    raster: z.enum(RASTER),
    zonen: z.array(zoneSchema).min(1).max(3),
  })
  .superRefine((f, ctx) => {
    const ids = RASTER_ZONEN[f.raster];
    if (f.zonen.length !== ids.length) {
      ctx.addIssue({ code: 'custom', path: ['zonen'], message: 'Zonen passen nicht zum Raster' });
      return;
    }
    f.zonen.forEach((z, i) => {
      if ((ids[i] === 'fuss') !== (z.art === 'fuss')) {
        ctx.addIssue({
          code: 'custom',
          path: ['zonen', i],
          message: 'Die Fußleiste nimmt nur kleine Bausteine auf',
        });
      }
    });
  });
export type SeiteFolie = z.infer<typeof seiteFolieSchema>;
