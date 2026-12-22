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

/** Views of a Zabbix slide. */
export const ZABBIX_ANSICHTEN = [
  'uebersicht',
  'statistik',
  'karte',
  'wan',
  'firewalls',
  'wlan',
  'gruppen',
  'engpaesse',
  'standorte',
  'netz',
] as const;
/** Most host groups a „Host-Gruppen“, „Engpässe“ or „Netzwerk“ slide can choose (0.119.0). */
export const ZABBIX_GRUPPEN_MAX = 20;

/** Limits of a map (0.115.0). */
export const KARTE_KNOTEN_MAX = 60;
export const KARTE_VERBINDUNGEN_MAX = 120;
export const KARTE_NAME_MAX = 40;

const knotenId = z.string().regex(/^k[0-9]{1,4}$/);
const lage = z.number().min(0).max(100);

/**
 * A map of own making (spec 8.3, 0.115.0): hosts placed on a background (an image of the area's
 * media or none), positions in percent of the map box (aspect of `format`), lines between them.
 */
export const zabbixKarteSchema = z.strictObject({
  format: z.enum(['quer', 'hoch']),
  /** File (image/webp) in `dateien`, or null for the plain grid. */
  hintergrund: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .nullable(),
  knoten: z
    .array(
      z.strictObject({
        id: knotenId,
        hostid: z.string().regex(/^[0-9]{1,20}$/),
        name: z.string().min(1).max(KARTE_NAME_MAX),
        x: lage,
        y: lage,
      }),
    )
    .max(KARTE_KNOTEN_MAX),
  verbindungen: z
    .array(z.strictObject({ von: knotenId, nach: knotenId }))
    .max(KARTE_VERBINDUNGEN_MAX),
});

/** Periods of the „Statistik“ (0.114.0). */
export const ZABBIX_ZEITRAEUME = ['6h', '24h', '7d'] as const;
export const ZABBIX_ZEITRAUM_TEXT: Record<(typeof ZABBIX_ZEITRAEUME)[number], string> = {
  '6h': 'letzte 6 Stunden',
  '24h': 'letzte 24 Stunden',
  '7d': 'letzte 7 Tage',
};
/** Most values on one „Statistik“ slide. */
export const ZABBIX_ITEMS_MAX = 4;
/** Most points of one series. */
export const ZABBIX_PUNKTE_MAX = 120;

export const itemIdSchema = z.string().regex(/^[0-9]{1,20}$/);

/**
 * Spec 8.3: a slide with figures of a Zabbix source of the same area. „Statistik“ (0.114.0)
 * names its items and period; the overview has neither.
 */
export const zabbixFolieSchema = z.strictObject({
  id: z.uuid(),
  art: z.literal('vorlage'),
  vorlage: z.literal('zabbix'),
  dauer_ms: z.int().min(1000).max(3_600_000),
  quelle: z.uuid(),
  ansicht: z.enum(ZABBIX_ANSICHTEN),
  titel: z.string().min(1).max(120).nullable(),
  items: z.array(itemIdSchema).min(1).max(ZABBIX_ITEMS_MAX).optional(),
  zeitraum: z.enum(ZABBIX_ZEITRAEUME).optional(),
  /** „Karte“ (0.115.0) */
  karte: zabbixKarteSchema.optional(),
  /** „Host-Gruppen“, „Engpässe“ (0.119.0): chosen groups; missing = all. */
  gruppen: z.array(itemIdSchema).min(1).max(ZABBIX_GRUPPEN_MAX).optional(),
  /** „Standort-Verbindungen“ (0.120.0): tunnels assigned by hand. */
  zuordnung: z.lazy(() => z.array(zuordnungSchema).min(1).max(ZABBIX_ZUORDNUNG_MAX)).optional(),
});

const anzahl = z.int().min(0).max(10_000_000);

// Live data (stand and everything in it) ignores fields it does not know (0.121.0): so a newer
// server can add figures without older players rejecting the whole answer. The signed manifest
// stays strict.
export const zabbixProblemSchema = z.object({
  name: z.string().max(200),
  host: z.string().max(120),
  schweregrad: z.int().min(0).max(5),
  seit: z.iso.datetime({ offset: true }),
});

const messwert = z.number().nullable();
const kurz = (n: number) => z.string().max(n);

/** „Internet und WAN“ (0.116.0): per firewall with SD-WAN its links and health checks. */
export const zabbixWanSchema = z
  .array(
    z.object({
      name: kurz(120),
      standort: kurz(60).nullable(),
      leitungen: z
        .array(
          z.object({
            name: kurz(64),
            beschreibung: kurz(120),
            oben: z.boolean().nullable(),
            ein: messwert,
            aus: messwert,
            bandbreite: messwert,
          }),
        )
        .max(16),
      pruefungen: z
        .array(
          z.object({
            name: kurz(64),
            leitungen: z
              .array(
                z.object({
                  name: kurz(64),
                  lebt: z.boolean().nullable(),
                  latenz: messwert,
                  jitter: messwert,
                  verlust: messwert,
                }),
              )
              .max(16),
          }),
        )
        .max(24),
    }),
  )
  .max(20);

/** „Firewalls“ (0.117.0): state of each firewall of the source. */
export const zabbixFirewallsSchema = z
  .array(
    z.object({
      name: kurz(120),
      standort: kurz(60).nullable(),
      grad: z.number().int().min(-1).max(5).nullable(),
      cpu: z.number().min(0).max(100).nullable(),
      speicher: z.number().min(0).max(100).nullable(),
      platte: z.number().min(0).max(100).nullable(),
      sitzungen: messwert,
      laufzeit: messwert,
      ha: z
        .object({
          modus: z.enum(['einzeln', 'aktiv-aktiv', 'aktiv-passiv']).nullable(),
          mitglieder: z.number().int().min(0).max(64),
          synchron: z.number().int().min(0).max(64),
        })
        .nullable(),
    }),
  )
  .max(20);

/** „WLAN“ (0.118.0): access points per site and those that are down. */
const apZahl = z.number().int().min(0).max(100_000);
export const zabbixWlanSchema = z.object({
  standorte: z
    .array(
      z.object({
        name: kurz(60).nullable(),
        online: apZahl,
        gesamt: apZahl,
        unbekannt: apZahl,
        geraete: z.number().min(0).nullable(),
        // 0.121.0
        ein: z.number().min(0).nullable().optional(),
        aus: z.number().min(0).nullable().optional(),
        auffaellig: z
          .array(
            z.object({
              name: kurz(120),
              grund: z.enum(['unten', 'firmware', 'kritisch', 'hoch']),
              art: z.enum(['cpu', 'speicher']).optional(),
              wert: z.number().min(0).max(100).optional(),
            }),
          )
          .max(10)
          .optional(),
        auffaelligAnzahl: apZahl.optional(),
      }),
    )
    .max(30),
  unten: z
    .array(
      z.object({
        name: kurz(120),
        standort: kurz(60).nullable(),
        grund: z.enum(['unten', 'firmware']),
      }),
    )
    .max(30),
  online: apZahl,
  gesamt: apZahl,
  geraete: z.number().min(0).nullable(),
  // 0.121.0
  ein: z.number().min(0).nullable().optional(),
  aus: z.number().min(0).nullable().optional(),
  // 0.125.0: the APs with the most devices; devices over 24 hours [unix seconds, devices]
  top: z
    .array(
      z.object({
        name: kurz(120),
        standort: kurz(60).nullable(),
        geraete: z.number().min(0),
        ein: z.number().min(0).nullable(),
        aus: z.number().min(0).nullable(),
      }),
    )
    .max(5)
    .optional(),
  verlauf: z
    .array(z.tuple([z.number().int().min(0), z.number().min(0)]))
    .max(400)
    .optional(),
});

/** „Host-Gruppen“ (0.119.0): per group hosts, hosts without problem, hosts per worst severity. */
export const zabbixGruppenSchema = z
  .array(
    z.object({
      id: itemIdSchema,
      name: kurz(120),
      hosts: apZahl,
      ok: apZahl,
      schwere: z.array(apZahl).length(6),
    }),
  )
  .max(300);

/** „Engpässe“ (0.119.0): top 5 per CPU, memory, disk; per choice of groups ('' = all). */
const engpassZeile = z.object({ host: kurz(120), wert: z.number().min(0).max(100) });
export const zabbixEngpassSchema = z.object({
  cpu: z.array(engpassZeile).max(5),
  speicher: z.array(engpassZeile).max(5),
  platte: z
    .array(z.object({ host: kurz(120), fs: kurz(60), wert: z.number().min(0).max(100) }))
    .max(5),
});
export const zabbixEngpaesseSchema = z
  .record(z.string().regex(/^([0-9]{1,20}(,[0-9]{1,20})*)?$/), zabbixEngpassSchema)
  .refine((r) => Object.keys(r).length <= 20, 'zu viele Auswahlen');

/** „Netzwerk“ (0.127.0): devices, uplinks per site, busiest ports; per choice of groups. */
const netzPort = z.object({
  geraet: kurz(120),
  port: kurz(120),
  prozent: z.number().min(0).max(100),
});
export const zabbixNetzSchema = z.object({
  geraete: anzahl,
  erreichbar: anzahl,
  ohneDaten: anzahl,
  unten: z.array(z.object({ name: kurz(120), standort: kurz(60).nullable() })).max(30),
  standorte: z
    .array(
      z.object({
        name: kurz(60).nullable(),
        geraete: anzahl,
        erreichbar: anzahl,
        unten: z.array(kurz(120)).max(3),
        uplink: netzPort.extend({ speed: z.number().min(0) }).nullable(),
      }),
    )
    .max(30),
  ports: z.array(netzPort).max(5),
  fehler: z.object({
    anzahl,
    liste: z.array(z.object({ geraet: kurz(120), port: kurz(120) })).max(10),
  }),
  betrieb: z.object({ oben: anzahl, gesamt: anzahl }),
});
export const zabbixNetzeSchema = z
  .record(z.string().regex(/^([0-9]{1,20}(,[0-9]{1,20})*)?$/), zabbixNetzSchema)
  .refine((r) => Object.keys(r).length <= 20, 'zu viele Auswahlen');

/** What the worker last fetched from Zabbix. */
export const zabbixStandSchema = z.object({
  version: z.string().max(20),
  hosts: anzahl,
  probleme: z.tuple([anzahl, anzahl, anzahl, anzahl, anzahl, anzahl]),
  top: z.array(zabbixProblemSchema).max(ZABBIX_TOP_MAX).optional(),
  /**
   * Worst open severity per monitored host (hostid → 0–5, -1 = no problem), only for sources
   * with maps (0.115.0). A host missing here no longer exists in Zabbix or is not monitored.
   */
  hoststatus: z
    .record(z.string().regex(/^[0-9]{1,20}$/), z.int().min(-1).max(5))
    .refine((r) => Object.keys(r).length <= 5000, 'zu viele Hosts')
    .optional(),
  /** Only for sources with a „WAN“ slide (0.116.0). */
  wan: zabbixWanSchema.optional(),
  /** Only for sources with a „Firewalls“ slide (0.117.0). */
  firewalls: zabbixFirewallsSchema.optional(),
  /** Only for sources with a „WLAN“ slide (0.118.0). */
  wlan: zabbixWlanSchema.optional(),
  /** Only for sources with a „Host-Gruppen“ slide (0.119.0). */
  gruppen: zabbixGruppenSchema.optional(),
  /** Only for sources with an „Engpässe“ slide (0.119.0). */
  engpaesse: zabbixEngpaesseSchema.optional(),
  /** Only for sources with a „Standort-Verbindungen“ slide (0.120.0). */
  standorte: z.lazy(() => zabbixStandorteSchema).optional(),
  /** Only for sources with a „Netzwerk“ slide (0.127.0). */
  netz: zabbixNetzeSchema.optional(),
});

/** History of one item for a period: points [Unix seconds, value]. */
export const zabbixReiheSchema = z.object({
  host: z.string().max(120),
  name: z.string().max(200),
  einheit: z.string().max(20),
  punkte: z.array(z.tuple([z.number(), z.number()])).max(ZABBIX_PUNKTE_MAX),
  stand_am: z.iso.datetime({ offset: true }),
});

/** One source in the live data: last good figures, when, and the last error (or null). */
export const liveQuelleSchema = z.object({
  name: z.string().max(200),
  stand: zabbixStandSchema.nullable(),
  stand_am: z.iso.datetime({ offset: true }).nullable(),
  fehler: z.string().max(500).nullable(),
  /** Series of the „Statistik“ slides, key `<itemid>|<zeitraum>` (0.114.0). */
  reihen: z.record(z.string().max(40), zabbixReiheSchema).optional(),
});

/** Answer of `/v1/live` and `/api/live`: the sources the manifest of this screen names. */
export const liveSchema = z.object({
  abgerufen_am: z.iso.datetime({ offset: true }),
  quellen: z.record(z.uuid(), liveQuelleSchema),
});

/** From when the figures count as old on the screen (two missed fetches and some slack). */
export const LIVE_ALT_MS = 5 * 60_000;

export type ZabbixFolie = z.infer<typeof zabbixFolieSchema>;
export type ZabbixZeitraum = (typeof ZABBIX_ZEITRAEUME)[number];
export type ZabbixKarte = z.infer<typeof zabbixKarteSchema>;
export type ZabbixWan = z.infer<typeof zabbixWanSchema>;
export type ZabbixFirewalls = z.infer<typeof zabbixFirewallsSchema>;
export type ZabbixWlan = z.infer<typeof zabbixWlanSchema>;
export type ZabbixGruppen = z.infer<typeof zabbixGruppenSchema>;
export type ZabbixEngpass = z.infer<typeof zabbixEngpassSchema>;
export type ZabbixNetz = z.infer<typeof zabbixNetzSchema>;

/** Key of a choice of groups in `stand.engpaesse`: sorted IDs, '' = all hosts. */
export function engpassSchluessel(gruppen: readonly string[] | undefined): string {
  return [...new Set(gruppen ?? [])].sort().join(',');
}
export type ZabbixReihe = z.infer<typeof zabbixReiheSchema>;
export type ZabbixStand = z.infer<typeof zabbixStandSchema>;
export type ZabbixProblem = z.infer<typeof zabbixProblemSchema>;
export type LiveQuelle = z.infer<typeof liveQuelleSchema>;
export type Live = z.infer<typeof liveSchema>;

/** Checks live data; anything wrong counts as none (the slide then says so). */
export function livePruefen(daten: unknown): Live | null {
  const r = liveSchema.safeParse(daten);
  return r.success ? r.data : null;
}

// ---------- „Standort-Verbindungen“ (0.120.0) ----------

/** Most manual assignments of tunnels on one slide. */
export const ZABBIX_ZUORDNUNG_MAX = 200;

const tunnelSchema = z.object({
  firewall: z.string().min(1).max(120),
  /** Site of the firewall (host tag „standort“), null = without tag. */
  standort: z.string().max(60).nullable(),
  tunnel: z.string().min(1).max(120),
  /** true up, false down, null without current value. */
  oben: z.boolean().nullable(),
  /** Minutes down per hour of the last 24 hours, oldest first (0.125.0). */
  stunden: z.array(z.number().min(0).max(60).nullable()).length(24).optional(),
  /** Interface of the tunnel whose traffic counts (0.125.0). */
  schnittstelle: z.string().min(1).max(120).optional(),
  /** Minutes down per hour of the last 7 days, 168 hours (0.133.0). */
  woche: z.array(z.number().min(0).max(60).nullable()).length(168).optional(),
});
const stundenwerte = z.array(z.number().min(0).nullable()).length(24);
const wochenwerte = z.array(z.number().min(0).nullable()).length(168);
export const zabbixStandorteSchema = z.object({
  tunnel: z.array(tunnelSchema).max(2000),
  /** All sites known from the host tags of the firewalls. */
  orte: z.array(z.string().min(1).max(60)).max(200),
  /** Start of the first of the 24 hours (0.125.0). */
  stundenAb: z.iso.datetime({ offset: true }).optional(),
  /** Start of the first of the 168 hours of the week (0.133.0). */
  wocheAb: z.iso.datetime({ offset: true }).optional(),
  /** Traffic of the tunnel interfaces in bit/s, now and per hour (0.125.0). */
  schnittstellen: z
    .array(
      z.object({
        firewall: z.string().min(1).max(120),
        name: z.string().min(1).max(120),
        ein: z.number().min(0).nullable(),
        aus: z.number().min(0).nullable(),
        verlaufEin: stundenwerte,
        verlaufAus: stundenwerte,
        /** Per hour of the last 7 days (0.133.0). */
        wocheEin: wochenwerte.optional(),
        wocheAus: wochenwerte.optional(),
      }),
    )
    .max(400)
    .optional(),
});
export type ZabbixStandorte = z.infer<typeof zabbixStandorteSchema>;

export const zuordnungSchema = z.strictObject({
  firewall: z.string().min(1).max(120),
  tunnel: z.string().min(1).max(120),
  /** Site the tunnel leads to; null = do not show this tunnel. */
  ziel: z.string().min(1).max(60).nullable(),
});
export type Zuordnung = z.infer<typeof zuordnungSchema>;

const normal = (s: string) => s.toLocaleLowerCase('de').replace(/[\s_\-.]+/g, '');

/**
 * Site a tunnel leads to by its name: the longest known site (other than its own) whose name is
 * part of the tunnel name, ignoring case, spaces, „-“, „_“ and „.“. null = no match.
 */
export function tunnelZiel(
  tunnel: string,
  orte: readonly string[],
  eigener: string | null,
): string | null {
  const t = normal(tunnel);
  let best: string | null = null;
  for (const o of orte) {
    const n = normal(o);
    if (!n || o === eigener || !t.includes(n)) continue;
    if (!best || n.length > normal(best).length) best = o;
  }
  return best;
}
