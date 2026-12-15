// Live data of external sources (0.113.0, spec 8.3): the slide in the manifest names its source;
// the figures come separately every minute (gateway `/v1/live`, agent `/api/live`), because the
// manifest is signed and changes only with the content.
import { z } from 'zod';

/** Severities of Zabbix, 0 = not classified … 5 = disaster. */
export const ZABBIX_SCHWEREGRADE = [
  'Nicht klassifiziert',
  'Information',
  'Warnung',
  'Mittel',
  'Hoch',
  'Katastrophe',
] as const;

/** Most problems in the list of the overview. */
export const ZABBIX_TOP_MAX = 20;

/** Views of a Zabbix slide; more come with the next stages. */
export const ZABBIX_ANSICHTEN = ['uebersicht'] as const;

/** Spec 8.3: a slide with figures of a Zabbix source of the same area. */
export const zabbixFolieSchema = z.strictObject({
  id: z.uuid(),
  art: z.literal('vorlage'),
  vorlage: z.literal('zabbix'),
  dauer_ms: z.int().min(1000).max(3_600_000),
  quelle: z.uuid(),
  ansicht: z.enum(ZABBIX_ANSICHTEN),
  titel: z.string().min(1).max(120).nullable(),
});

const anzahl = z.int().min(0).max(10_000_000);

export const zabbixProblemSchema = z.strictObject({
  name: z.string().max(200),
  host: z.string().max(120),
  schweregrad: z.int().min(0).max(5),
  seit: z.iso.datetime({ offset: true }),
});

/** What the worker last fetched from Zabbix. */
export const zabbixStandSchema = z.strictObject({
  version: z.string().max(20),
  hosts: anzahl,
  probleme: z.tuple([anzahl, anzahl, anzahl, anzahl, anzahl, anzahl]),
  top: z.array(zabbixProblemSchema).max(ZABBIX_TOP_MAX).optional(),
});

/** One source in the live data: last good figures, when, and the last error (or null). */
export const liveQuelleSchema = z.strictObject({
  name: z.string().max(200),
  stand: zabbixStandSchema.nullable(),
  stand_am: z.iso.datetime({ offset: true }).nullable(),
  fehler: z.string().max(500).nullable(),
});

/** Answer of `/v1/live` and `/api/live`: the sources the manifest of this screen names. */
export const liveSchema = z.strictObject({
  abgerufen_am: z.iso.datetime({ offset: true }),
  quellen: z.record(z.uuid(), liveQuelleSchema),
});

/** From when the figures count as old on the screen (two missed fetches and some slack). */
export const LIVE_ALT_MS = 5 * 60_000;

export type ZabbixFolie = z.infer<typeof zabbixFolieSchema>;
export type ZabbixStand = z.infer<typeof zabbixStandSchema>;
export type ZabbixProblem = z.infer<typeof zabbixProblemSchema>;
export type LiveQuelle = z.infer<typeof liveQuelleSchema>;
export type Live = z.infer<typeof liveSchema>;

/** Checks live data; anything wrong counts as none (the slide then says so). */
export function livePruefen(daten: unknown): Live | null {
  const r = liveSchema.safeParse(daten);
  return r.success ? r.data : null;
}
