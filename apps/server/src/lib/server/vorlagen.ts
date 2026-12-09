// Settings of the template slides (spec 7.4): what the editors choose in the admin UI.
// Checked here from the form; stored as JSON in folien.einstellungen and turned into the
// manifest slide by the manifest builder.
import { z } from 'zod';

export const VORLAGEN = {
  fokus: 'Produktion im Fokus',
  heute: 'Heute im Spielplan',
} as const;
export type VorlageArt = keyof typeof VORLAGEN;

const optionalText = (max: number, name: string) =>
  z
    .string()
    .trim()
    .max(max, `${name} darf höchstens ${max} Zeichen haben.`)
    .transform((v) => (v === '' ? null : v.replace(/\s+/g, ' ')));

export const fokusSchema = z.object({
  vorlage: z.literal('fokus'),
  produktion: z.uuid('Wähle eine Produktion.'),
  termine: z.coerce
    .number()
    .int()
    .min(0, 'Wähle, wie viele Termine erscheinen.')
    .max(5, 'Höchstens 5 Termine.'),
  bild: z.boolean(),
  leer: z.enum(['ueberspringen', 'zeigen'], 'Wähle, was ohne Termine geschieht.'),
  titel: optionalText(120, 'Der eigene Titel'),
  untertitel: optionalText(120, 'Der eigene Untertitel'),
});

export const heuteSchema = z.object({
  vorlage: z.literal('heute'),
  spielstaette: optionalText(200, 'Die Spielstätte'),
  leer: z.enum(['hinweis', 'ueberspringen'], 'Wähle, was ohne Vorstellungen geschieht.'),
});

export const vorlageSchema = z.discriminatedUnion('vorlage', [fokusSchema, heuteSchema]);
export type VorlageEinstellungen = z.infer<typeof vorlageSchema>;

/** Reads the settings from the form of the template page. */
export function ausFormular(art: VorlageArt, form: FormData): VorlageEinstellungen {
  const wert = (n: string) => String(form.get(n) ?? '');
  if (art === 'fokus') {
    return fokusSchema.parse({
      vorlage: 'fokus',
      produktion: wert('produktion'),
      termine: wert('termine'),
      bild: form.get('bild') === 'ja',
      leer: wert('leer'),
      titel: wert('titel'),
      untertitel: wert('untertitel'),
    });
  }
  return heuteSchema.parse({
    vorlage: 'heute',
    spielstaette: wert('spielstaette'),
    leer: wert('leer'),
  });
}

/** Stored settings as form values (with defaults for missing ones). */
export function formularWerte(art: VorlageArt, e: Record<string, unknown> = {}) {
  const text = (x: unknown) => (typeof x === 'string' ? x : '');
  return art === 'fokus'
    ? {
        produktion: text(e.produktion),
        termine: typeof e.termine === 'number' ? e.termine : 3,
        bild: e.bild !== false,
        leer: e.leer === 'zeigen' ? 'zeigen' : 'ueberspringen',
        titel: text(e.titel),
        untertitel: text(e.untertitel),
        spielstaette: '',
      }
    : {
        produktion: '',
        termine: 3,
        bild: true,
        leer: e.leer === 'ueberspringen' ? 'ueberspringen' : 'hinweis',
        titel: '',
        untertitel: '',
        spielstaette: text(e.spielstaette),
      };
}
