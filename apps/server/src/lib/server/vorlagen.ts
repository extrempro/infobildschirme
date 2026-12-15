// Settings of the template slides (spec 7.4): what the editors choose in the admin UI.
// Checked here from the form; stored as JSON in folien.einstellungen and turned into the
// manifest slide by the manifest builder.
import { ZABBIX_ITEMS_MAX, ZABBIX_ZEITRAEUME } from '@infobildschirme/manifest';
import { z } from 'zod';

/** „Alle“ kommenden Termine: so viele passen, dann „+N“ (manifest TERMINE_MAX). */
export const TERMINE_ALLE = 60;

export const VORLAGEN = {
  fokus: 'Produktion im Fokus',
  auswahl: 'Produktionen im Fokus (automatisch)',
  monat: 'Monatsspielplan',
} as const;

/** Window of the automatic selection in days (the manifest's snapshot has 30). */
export const AUSWAHL_TAGE = [7, 14, 30] as const;
export const AUSWAHL_MAX = 20;
export type VorlageArt = keyof typeof VORLAGEN;

const optionalText = (max: number, name: string) =>
  z
    .string()
    .trim()
    .max(max, `${name} darf höchstens ${max} Zeichen haben.`)
    .transform((v) => (v === '' ? null : v.replace(/\s+/g, ' ')));

/** Lists of the form: trimmed, without empties and doubles. */
function listeSchema(max: number, name: string) {
  return z
    .array(z.string().trim().max(200, `${name}: höchstens 200 Zeichen.`))
    .max(max, `${name}: höchstens ${max}.`)
    .transform((l) => [...new Set(l.filter((x) => x !== ''))]);
}

export const fokusSchema = z.object({
  vorlage: z.literal('fokus'),
  produktion: z.uuid('Wähle eine Produktion.'),
  termine: z.coerce
    .number()
    .int()
    .refine((n) => (n >= 0 && n <= 5) || n === TERMINE_ALLE, 'Wähle 0 bis 5 Termine oder „alle“.'),
  bild: z.boolean(),
  besetzung: z.boolean(),
  leer: z.enum(['ueberspringen', 'zeigen'], 'Wähle, was ohne Termine geschieht.'),
  titel: optionalText(120, 'Der eigene Titel'),
  untertitel: optionalText(120, 'Der eigene Untertitel'),
  /** Only dates in these venues; empty or missing = all. */
  spielstaetten: listeSchema(50, 'Spielstätten').optional(),
});

const termineSchema = z.coerce
  .number()
  .int()
  .refine((n) => (n >= 0 && n <= 5) || n === TERMINE_ALLE, 'Wähle 0 bis 5 Termine oder „alle“.');

const liste = listeSchema;

/**
 * Automatic selection (spec 7.4): the next productions that match venue and division in the
 * window, one "Fokus" slide each, built with the manifest.
 */
export const auswahlSchema = z.object({
  vorlage: z.literal('auswahl'),
  spielstaetten: liste(50, 'Spielstätten'),
  sparten: liste(50, 'Sparten'),
  anzahl: z.coerce
    .number()
    .int('Wähle eine ganze Zahl.')
    .min(1, 'Wähle mindestens 1 Produktion.')
    .max(AUSWAHL_MAX, `Höchstens ${AUSWAHL_MAX} Produktionen.`),
  tage: z.coerce
    .number()
    .refine((n) => (AUSWAHL_TAGE as readonly number[]).includes(n), 'Wähle einen Zeitraum.'),
  ausschliessen: z.array(z.uuid('Unbekannte Produktion.')).max(200),
  termine: termineSchema,
  bild: z.boolean(),
  besetzung: z.boolean(),
});

/**
 * „Monatsspielplan“ (spec 7.4): performances in the chosen venues and divisions to the end of
 * the month.
 * The display time of the slide counts per page.
 */
export const monatSchema = z.object({
  vorlage: z.literal('monat'),
  leer: z.enum(['hinweis', 'ueberspringen'], 'Wähle, was ohne Vorstellungen geschieht.'),
  /** Only these venues and divisions; empty or missing = all. */
  spielstaetten: liste(50, 'Spielstätten').optional(),
  sparten: liste(50, 'Sparten').optional(),
});

/**
 * „Zabbix“ (0.113.0, spec 8.3): figures of a data source of the same area. Own page
 * (inhalte/playlists/[id]/zabbix), not among the programme templates.
 */
export const ZABBIX_VORLAGE = 'Zabbix-Übersicht';
/** „Statistik“ (0.114.0): history of up to four values as lines. */
export const ZABBIX_STATISTIK = 'Zabbix-Statistik';
export const ZABBIX_NAMEN = { uebersicht: ZABBIX_VORLAGE, statistik: ZABBIX_STATISTIK } as const;

export const zabbixSchema = z.discriminatedUnion('ansicht', [
  z.object({
    vorlage: z.literal('zabbix'),
    quelle: z.uuid('Wähle eine Datenquelle.'),
    ansicht: z.literal('uebersicht'),
    titel: optionalText(120, 'Der eigene Titel'),
  }),
  z.object({
    vorlage: z.literal('zabbix'),
    quelle: z.uuid('Wähle eine Datenquelle.'),
    ansicht: z.literal('statistik'),
    titel: optionalText(120, 'Der eigene Titel'),
    items: z
      .array(z.string().regex(/^[0-9]{1,20}$/, 'Unbekannter Wert.'))
      .transform((l) => [...new Set(l)])
      .pipe(
        z
          .array(z.string())
          .min(1, 'Wähle mindestens einen Wert.')
          .max(ZABBIX_ITEMS_MAX, `Höchstens ${ZABBIX_ITEMS_MAX} Werte.`),
      ),
    zeitraum: z.enum(ZABBIX_ZEITRAEUME, 'Wähle einen Zeitraum.'),
  }),
]);
export type ZabbixEinstellungen = z.infer<typeof zabbixSchema>;

export const vorlageSchema = z.union([
  z.discriminatedUnion('vorlage', [fokusSchema, auswahlSchema, monatSchema]),
  zabbixSchema,
]);
export type VorlageEinstellungen = z.infer<typeof vorlageSchema>;

/** Reads the settings of a Zabbix slide from its form. */
export function zabbixAusFormular(form: FormData): ZabbixEinstellungen {
  const ansicht = form.get('ansicht') === 'statistik' ? 'statistik' : 'uebersicht';
  const grund = {
    vorlage: 'zabbix',
    quelle: String(form.get('quelle') ?? ''),
    titel: String(form.get('titel') ?? ''),
  };
  return zabbixSchema.parse(
    ansicht === 'statistik'
      ? {
          ...grund,
          ansicht,
          items: form
            .getAll('item')
            .map(String)
            .filter((x) => x !== ''),
          zeitraum: String(form.get('zeitraum') ?? ''),
        }
      : { ...grund, ansicht },
  );
}

/** Reads the settings from the form of the template page. */
export function ausFormular(art: VorlageArt, form: FormData): VorlageEinstellungen {
  const wert = (n: string) => String(form.get(n) ?? '');
  const alle = (n: string) => form.getAll(n).map((x) => String(x));
  if (art === 'fokus') {
    return fokusSchema.parse({
      vorlage: 'fokus',
      produktion: wert('produktion'),
      termine: wert('termine'),
      bild: form.get('bild') === 'ja',
      besetzung: form.get('besetzung') === 'ja',
      leer: wert('leer'),
      titel: wert('titel'),
      untertitel: wert('untertitel'),
      spielstaetten: alle('spielstaetten'),
    });
  }
  if (art === 'auswahl') {
    return auswahlSchema.parse({
      vorlage: 'auswahl',
      spielstaetten: alle('spielstaetten'),
      sparten: alle('sparten'),
      anzahl: wert('anzahl'),
      tage: wert('tage'),
      ausschliessen: alle('ausschliessen'),
      termine: wert('termine'),
      bild: form.get('bild') === 'ja',
      besetzung: form.get('besetzung') === 'ja',
    });
  }
  return monatSchema.parse({
    vorlage: 'monat',
    leer: wert('leer'),
    spielstaetten: alle('spielstaetten'),
    sparten: alle('sparten'),
  });
}

/** Stored settings as form values (with defaults for missing ones). */
export function formularWerte(art: VorlageArt, e: Record<string, unknown> = {}) {
  const text = (x: unknown) => (typeof x === 'string' ? x : '');
  const texte = (x: unknown) =>
    Array.isArray(x) ? x.filter((y): y is string => typeof y === 'string') : [];
  const grund = {
    produktion: '',
    // New slides show all dates (decision 12/2026); older ones keep their number.
    termine: typeof e.termine === 'number' ? e.termine : TERMINE_ALLE,
    bild: e.bild !== false,
    besetzung: e.besetzung !== false,
    leer: 'ueberspringen',
    titel: '',
    untertitel: '',
    spielstaette: '',
    spielstaetten: [] as string[],
    sparten: [] as string[],
    anzahl: 10,
    tage: 30,
    ausschliessen: [] as string[],
  };
  if (art === 'fokus') {
    return {
      ...grund,
      produktion: text(e.produktion),
      leer: e.leer === 'zeigen' ? 'zeigen' : 'ueberspringen',
      titel: text(e.titel),
      untertitel: text(e.untertitel),
      spielstaetten: texte(e.spielstaetten),
    };
  }
  if (art === 'auswahl') {
    return {
      ...grund,
      spielstaetten: texte(e.spielstaetten),
      sparten: texte(e.sparten),
      anzahl: typeof e.anzahl === 'number' ? e.anzahl : 10,
      tage: typeof e.tage === 'number' ? e.tage : 30,
      ausschliessen: texte(e.ausschliessen),
    };
  }
  if (art === 'monat') {
    return {
      ...grund,
      leer: e.leer === 'ueberspringen' ? 'ueberspringen' : 'hinweis',
      spielstaetten: texte(e.spielstaetten),
      sparten: texte(e.sparten),
    };
  }
  return {
    ...grund,
    termine: TERMINE_ALLE,
    bild: true,
    besetzung: true,
    leer: e.leer === 'ueberspringen' ? 'ueberspringen' : 'hinweis',
    spielstaette: text(e.spielstaette),
  };
}
