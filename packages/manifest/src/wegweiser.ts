// Wayfinding view („Wegweiser“, from 0.57.0): levels of a building with symbols left, centre
// and right. Selected screens show it all the time (emergency and shutdown time still apply).
// The server resolves manual switching and differences per screen; schedules stay rules the
// player checks itself, so they also work without network.
import { istUhrzeit } from '@infobildschirme/schedule';
import { z } from 'zod';

export const SYMBOLE = ['garderobe', 'gastronomie', 'bar', 'information', 'wc', 'aufzug'] as const;
export type Symbol = (typeof SYMBOLE)[number];
export const SEITEN = ['links', 'mitte', 'rechts'] as const;
export type Seite = (typeof SEITEN)[number];

const uhrzeit = z.string().refine(istUhrzeit, 'Uhrzeit im Format HH:MM');
const uhrzeitEnde = z.string().refine((v) => v === '24:00' || istUhrzeit(v), 'HH:MM oder 24:00');
const text = (max: number) => z.string().min(1).max(max);

/** On at these times (days 1 = Monday … 7 = Sunday). */
export const zeitRegelSchema = z.strictObject({
  art: z.literal('zeit'),
  tage: z.array(z.int().min(1).max(7)).min(1).max(7),
  von: uhrzeit,
  bis: uhrzeitEnde,
});
/**
 * On in a time window. The server turns rules „around performances“ into windows for the
 * next days (from `vorlauf` minutes before the start to the end), so the player needs no
 * performance schedule for this.
 */
export const fensterRegelSchema = z.strictObject({
  art: z.literal('fenster'),
  von: z.iso.datetime({ offset: true }),
  bis: z.iso.datetime({ offset: true }),
});
export const regelSchema = z.discriminatedUnion('art', [zeitRegelSchema, fensterRegelSchema]);
export type WegweiserRegel = z.infer<typeof regelSchema>;

export const wegweiserSymbolSchema = z.strictObject({
  id: z.uuid(),
  art: z.enum(SYMBOLE),
  seite: z.enum(SEITEN),
  /** „an“/„aus“ by hand (or for this screen); „plan“: on while a rule applies. */
  zustand: z.enum(['an', 'aus', 'plan']),
  regeln: z.array(regelSchema).max(200),
});
export type WegweiserSymbol = z.infer<typeof wegweiserSymbolSchema>;

export const wegweiserSchema = z.strictObject({
  id: z.uuid(),
  /** Short texts in the head, left and right of the logo. */
  kopf_links: text(80).nullable(),
  kopf_rechts: text(80).nullable(),
  ebenen: z
    .array(
      z.strictObject({
        id: z.uuid(),
        titel: text(60),
        titel_en: text(60).nullable(),
        symbole: z.array(wegweiserSymbolSchema).max(18),
      }),
    )
    .min(1)
    .max(12),
});
export type Wegweiser = z.infer<typeof wegweiserSchema>;
