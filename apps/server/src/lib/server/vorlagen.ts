// Settings of the template slides (spec 7.4): what the editors choose in the admin UI.
// Checked here from the form; stored as JSON in folien.einstellungen and turned into the
// manifest slide by the manifest builder.
import {
  KARTE_KNOTEN_MAX,
  KARTE_NAME_MAX,
  KARTE_VERBINDUNGEN_MAX,
  ZABBIX_GRUPPEN_MAX,
  ZABBIX_ITEMS_MAX,
  ZABBIX_ZUORDNUNG_MAX,
  zuordnungSchema,
  ZABBIX_ZEITRAEUME,
} from '@infobildschirme/manifest';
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
/** „Karte“ (0.115.0): own map with hosts and their state. */
export const ZABBIX_KARTE = 'Zabbix-Karte';
export const ZABBIX_NAMEN = {
  uebersicht: ZABBIX_VORLAGE,
  statistik: ZABBIX_STATISTIK,
  karte: ZABBIX_KARTE,
  // network views from the firewalls' SNMP template (0.116.0 ff.)
  wan: 'Zabbix-WAN',
  firewalls: 'Zabbix-Firewalls',
  wlan: 'Zabbix-WLAN',
  // overviews of all hosts (0.119.0), optionally only some host groups
  gruppen: 'Zabbix-Host-Gruppen',
  engpaesse: 'Zabbix-Engpässe',
  standorte: 'Zabbix-Standorte',
  // switches and ports of chosen host groups (0.127.0)
  netz: 'Zabbix-Netzwerk',
} as const;
/** Views with an optional choice of host groups. */
export const ZABBIX_MIT_GRUPPEN = ['gruppen', 'engpaesse', 'netz'] as const;
export type ZabbixAnsicht = keyof typeof ZABBIX_NAMEN;
/** Views with no settings beyond source and title. */
export const ZABBIX_EINFACH = ['uebersicht', 'wan', 'firewalls', 'wlan'] as const;

const knotenId = z.string().regex(/^k[0-9]{1,4}$/, 'Ungültige Karte.');
const lage = z.number('Ungültige Karte.').min(0).max(100);

/** The map as the editor sends it (JSON in one field); names come from the host catalog. */
export const karteSchema = z
  .object({
    format: z.enum(['quer', 'hoch'], 'Wähle das Format der Karte.'),
    hintergrund: z.uuid('Unbekanntes Bild.').nullable(),
    knoten: z
      .array(
        z.object({
          id: knotenId,
          hostid: z.string().regex(/^[0-9]{1,20}$/, 'Unbekannter Host.'),
          beschriftung: z
            .string()
            .trim()
            .max(
              KARTE_NAME_MAX,
              `Eine Beschriftung darf höchstens ${KARTE_NAME_MAX} Zeichen haben.`,
            )
            .transform((v) => (v === '' ? null : v))
            .nullable(),
          x: lage,
          y: lage,
        }),
      )
      .min(1, 'Setze mindestens einen Host auf die Karte.')
      .max(KARTE_KNOTEN_MAX, `Höchstens ${KARTE_KNOTEN_MAX} Hosts je Karte.`),
    verbindungen: z
      .array(z.object({ von: knotenId, nach: knotenId }))
      .max(KARTE_VERBINDUNGEN_MAX, `Höchstens ${KARTE_VERBINDUNGEN_MAX} Verbindungen je Karte.`),
  })
  .superRefine((k, ctx) => {
    const ids = new Set(k.knoten.map((x) => x.id));
    if (ids.size !== k.knoten.length) ctx.addIssue({ code: 'custom', message: 'Ungültige Karte.' });
    const paare = new Set<string>();
    for (const v of k.verbindungen) {
      const paar = [v.von, v.nach].sort().join('-');
      if (!ids.has(v.von) || !ids.has(v.nach) || v.von === v.nach || paare.has(paar)) {
        ctx.addIssue({ code: 'custom', message: 'Ungültige Verbindung.' });
      }
      paare.add(paar);
    }
  });
export type KarteEinstellungen = z.infer<typeof karteSchema>;

export const zabbixSchema = z.discriminatedUnion('ansicht', [
  z.object({
    vorlage: z.literal('zabbix'),
    quelle: z.uuid('Wähle eine Datenquelle.'),
    ansicht: z.enum(ZABBIX_EINFACH),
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
  z.object({
    vorlage: z.literal('zabbix'),
    quelle: z.uuid('Wähle eine Datenquelle.'),
    ansicht: z.literal('karte'),
    titel: optionalText(120, 'Der eigene Titel'),
    karte: karteSchema,
  }),
  z.object({
    vorlage: z.literal('zabbix'),
    quelle: z.uuid('Wähle eine Datenquelle.'),
    ansicht: z.enum(ZABBIX_MIT_GRUPPEN),
    titel: optionalText(120, 'Der eigene Titel'),
    gruppen: z
      .array(z.string().regex(/^[0-9]{1,20}$/, 'Unbekannte Host-Gruppe.'))
      .transform((l) => [...new Set(l)])
      .pipe(
        z
          .array(z.string())
          .max(ZABBIX_GRUPPEN_MAX, `Höchstens ${ZABBIX_GRUPPEN_MAX} Host-Gruppen.`),
      ),
  }),
  z.object({
    vorlage: z.literal('zabbix'),
    quelle: z.uuid('Wähle eine Datenquelle.'),
    ansicht: z.literal('standorte'),
    titel: optionalText(120, 'Der eigene Titel'),
    zuordnung: z
      .array(zuordnungSchema, 'Unbekannte Zuordnung.')
      .max(ZABBIX_ZUORDNUNG_MAX, `Höchstens ${ZABBIX_ZUORDNUNG_MAX} Zuordnungen von Hand.`)
      .transform((l) => [...new Map(l.map((x) => [`${x.firewall}|${x.tunnel}`, x])).values()]),
  }),
]);
export type ZabbixEinstellungen = z.infer<typeof zabbixSchema>;

export const vorlageSchema = z.union([
  z.discriminatedUnion('vorlage', [fokusSchema, auswahlSchema, monatSchema]),
  zabbixSchema,
]);
export type VorlageEinstellungen = z.infer<typeof vorlageSchema>;

/** JSON of a form field; anything unreadable counts as null (the schema then says what is wrong). */
export function jsonLesen(wert: FormDataEntryValue | null): unknown {
  try {
    return JSON.parse(String(wert ?? 'null'));
  } catch {
    return null;
  }
}

/** Reads the settings of a Zabbix slide from its form. */
export function zabbixAusFormular(form: FormData): ZabbixEinstellungen {
  const a = String(form.get('ansicht') ?? '');
  const ansicht: ZabbixAnsicht = a in ZABBIX_NAMEN ? (a as ZabbixAnsicht) : 'uebersicht';
  if (ansicht === 'karte') {
    const karte = jsonLesen(form.get('karte'));
    return zabbixSchema.parse({
      vorlage: 'zabbix',
      quelle: String(form.get('quelle') ?? ''),
      titel: String(form.get('titel') ?? ''),
      ansicht,
      karte,
    });
  }
  const grund = {
    vorlage: 'zabbix',
    quelle: String(form.get('quelle') ?? ''),
    titel: String(form.get('titel') ?? ''),
  };
  if (ansicht === 'standorte') {
    return zabbixSchema.parse({
      ...grund,
      ansicht,
      zuordnung: jsonLesen(form.get('zuordnung')) ?? [],
    });
  }
  if ((ZABBIX_MIT_GRUPPEN as readonly string[]).includes(ansicht)) {
    return zabbixSchema.parse({
      ...grund,
      ansicht,
      gruppen: form
        .getAll('gruppe')
        .map(String)
        .filter((x) => x !== ''),
    });
  }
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
