// Messages between player and gateway (spec 3.2), JSON text frames, version 1.
// Description for agent developers: docs/gateway-protokoll.md
import { z } from 'zod';

export const PROTOKOLL_VERSION = 1;
export const MAX_NACHRICHT_BYTES = 64 * 1024;

/** States of an image update on the player (spec 6.6). */
export const UPDATE_ZUSTAENDE = [
  'wartet',
  'laedt',
  'bereit',
  'einspielen',
  'aktuell',
  'fehler',
  'zurueckgesetzt',
] as const;

export const BEFEHLE = [
  'selbsttest',
  'neu_laden',
  'neu_starten',
  'identifizieren',
  'screenshot',
  'logs',
  'testbild',
  'display_aus',
  'display_an',
  'update_jetzt',
  'update_erneut',
  'prozesse',
  'display_pruefen',
] as const;
export type Befehl = (typeof BEFEHLE)[number];
/** Commands at the screen page (control right); screenshot and logs only in the diagnosis (IT). */
export const STEUER_BEFEHLE = ['neu_laden', 'neu_starten', 'identifizieren', 'testbild'] as const;

/** Upload of the player for a diagnosis command (spec 6.3): JSON of the log lines. */
export const logsSchema = z.strictObject({
  zeilen: z
    .array(
      z.strictObject({
        t: z.iso.datetime(),
        p: z.number().int().min(0).max(7),
        q: z.string().max(80),
        m: z.string().max(400),
      }),
    )
    .max(3000),
});
export type LogZeile = z.infer<typeof logsSchema>['zeilen'][number];

const messwerteSchema = z
  .object({
    temperatur_c: z.number().min(-40).max(150).optional(),
    speicher_belegt_prozent: z.number().min(0).max(100).optional(),
    signal_dbm: z.number().min(-120).max(0).optional(),
    laufzeit_s: z.number().int().min(0).optional(),
    // free storage, memory and CPU load (Flotte)
    speicher_frei_gb: z.number().min(0).max(100_000).optional(),
    ram_belegt_prozent: z.number().min(0).max(100).optional(),
    cpu_last_prozent: z.number().min(0).max(100).optional(),
    // size of the RAM and number of CPUs (absolute values in the diagnosis)
    ram_gesamt_mb: z.number().int().min(1).max(10_000_000).optional(),
    cpu_kerne: z.number().int().min(1).max(1024).optional(),
    manifest_version: z.string().max(64).optional(),
    // Network summary and what the UI plays (diagnosis, spec 6.4).
    netz: z
      .object({
        art: z.enum(['kabel', 'wlan']).optional(),
        schnittstelle: z
          .string()
          .regex(/^[A-Za-z0-9._-]{1,15}$/)
          .optional(),
        adresse: z
          .string()
          .regex(/^[0-9a-fA-F.:]{2,45}\/\d{1,3}$/)
          .optional(),
        router: z
          .string()
          .regex(/^[0-9a-fA-F.:]{2,45}$/)
          .optional(),
        geschwindigkeit: z
          .string()
          .regex(/^\d{1,6} [MG]bit\/s$/)
          .optional(),
        ssid: z.string().max(32).optional(),
        vpn: z
          .enum([
            'unbekannt',
            'dienst_aus',
            'anmeldung_fehler',
            'anmeldung',
            'getrennt',
            'verbunden',
          ])
          .optional(),
        vpn_adresse: z
          .string()
          .regex(/^[0-9a-fA-F.:/]{2,49}$/)
          .optional(),
      })
      .strict()
      .optional(),
    display: z
      .object({
        steuerbar: z.boolean(),
        aus: z.boolean(),
        // how the display can be controlled, from „Display prüfen“ (0.105.0)
        steuerung: z
          .strictObject({
            art: z.enum(['mdc', 'cec', 'keine']),
            modell: z
              .string()
              .regex(/^[A-Za-z0-9 ._-]{1,40}$/)
              .optional(),
            an: z.boolean().optional(),
            eingang: z
              .string()
              .regex(/^[A-Za-z0-9 ]{1,20}$/)
              .optional(),
            temperatur_c: z.number().int().min(-60).max(125).optional(),
            geprueft: z.iso.datetime({ offset: true }),
          })
          .optional(),
        // last correction of the display watch (0.110.0)
        korrektur: z
          .strictObject({
            zeit: z.iso.datetime({ offset: true }),
            art: z.enum(['an', 'standby', 'eingang']),
            eingang: z
              .string()
              .regex(/^[A-Za-z0-9 ]{1,20}$/)
              .optional(),
            vorher: z
              .string()
              .regex(/^[A-Za-z0-9 ]{1,20}$/)
              .optional(),
          })
          .optional(),
      })
      .strict()
      .optional(),
    // why and when it started, its clock, the HDMI output
    start: z
      .strictObject({
        grund: z.enum(['befehl', 'sauber', 'unerwartet', 'erststart', 'update', 'watchdog']),
        zeit: z.iso.datetime({ offset: true }),
      })
      .optional(),
    uhr_ms: z.number().int().min(0).optional(),
    hdmi: z
      .strictObject({
        verbunden: z.boolean(),
        modell: z
          .string()
          .regex(/^[A-Za-z0-9 ._-]{1,13}$/)
          .optional(),
        modus: z
          .string()
          .regex(/^[0-9a-zA-Z@x.]{1,20}$/)
          .optional(),
      })
      .optional(),
    wiedergabe: z
      .object({
        zustand: z.enum(['playlist', 'wegweiser', 'rueckfall', 'aus', 'koppeln', 'notfall']),
        playlist_id: z.uuid().optional(),
        playlist: z.string().max(80).optional(),
        folie: z.number().int().min(0).max(500).optional(),
        folien: z.number().int().min(0).max(500).optional(),
        // when the shown slide last changed
        folie_seit: z.iso.datetime({ offset: true }).optional(),
      })
      .strict()
      .optional(),
    // health of the UI since the agent started and the image check
    gesundheit: z
      .strictObject({
        ui_neustarts: z.number().int().min(0).max(1e6),
        ui_fehler: z.number().int().min(0).max(1e9),
        bilder_verworfen: z.number().int().min(0).max(1e12),
        bild: z
          .strictObject({
            zustand: z.enum(['ok', 'schwarz', 'haengt', 'kein_foto']),
            geprueft: z.iso.datetime({ offset: true }),
          })
          .optional(),
      })
      .optional(),
    // connection, hardware and synchronisation
    verbindung: z
      .strictObject({
        abbrueche_24h: z.number().int().min(0).max(100000),
        abbrueche_2h: z.number().int().min(0).max(100000).optional(),
        dns_ok: z.boolean().optional(),
        dns_ms: z.number().int().min(0).max(60000).optional(),
        wlan_kanal: z.number().int().min(1).max(233).optional(),
        wlan_mhz: z.number().int().min(2400).max(7200).optional(),
      })
      .optional(),
    hardware: z
      .strictObject({
        drosselungen: z.number().int().min(0).optional(),
        takt_prozent: z.number().min(0).max(200).optional(),
        dateisystem_fehler: z.number().int().min(0).optional(),
        io_fehler: z.number().int().min(0).optional(),
        wurzel_schreibgeschuetzt: z.boolean().optional(),
        secure_boot: z.enum(['an', 'aus', 'setup']).optional(),
        // Datenpartition (Stufe 3b, Agent 0.123.0): verschlüsselt mit dem TPM oder warum nicht.
        daten: z
          .strictObject({
            verschluesselt: z.boolean(),
            grund: z.string().max(160).optional(),
          })
          .optional(),
        ssd: z
          .strictObject({
            gesund: z.boolean(),
            verschleiss_prozent: z.number().int().min(0).max(255).optional(),
            medienfehler: z.number().int().min(0).optional(),
            geprueft: z.iso.datetime({ offset: true }).optional(),
          })
          .optional(),
      })
      .optional(),
    sync: z
      .strictObject({
        letzter_abgleich: z.iso.datetime({ offset: true }).optional(),
        offen_dateien: z.number().int().min(0).max(100000),
        offen_bytes: z.number().int().min(0),
        pruefsummenfehler: z.number().int().min(0).max(1e9),
        letzter_fehler: z
          .string()
          .regex(/^[0-9a-f]{12}$/)
          .optional(),
        // why the newest stand is not taken over (agent 0.119.1)
        problem: z.string().min(1).max(220).optional(),
      })
      .optional(),
    // the largest programs, once after a long high load
    prozesse: z.string().min(1).max(300).optional(),
    // last login at the maintenance console (0.101.0)
    wartung: z.strictObject({ anmeldung: z.iso.datetime({ offset: true }) }).optional(),
  })
  .strict();
export type Messwerte = z.infer<typeof messwerteSchema>;

// Device details from the firmware (agent 0.107.0), sent once per connection with hello.
const geraetText = (max: number) =>
  z
    .string()
    .max(max)
    .regex(/^[A-Za-z0-9 ._+()/,:@-]*$/)
    .optional();
export const geraetSchema = z
  .object({
    hersteller: geraetText(60),
    modell: geraetText(60),
    version: geraetText(40),
    board: geraetText(80),
    bios: geraetText(40),
    bios_datum: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    cpu: geraetText(80),
    ram_mb: z.number().int().min(1).max(10_000_000).optional(),
    ssd_gb: z.number().int().min(1).max(1_000_000).optional(),
  })
  .strict();

export const eingehendSchema = z.discriminatedUnion('typ', [
  z.object({
    v: z.literal(PROTOKOLL_VERSION),
    typ: z.literal('hello'),
    version: z.string().max(40),
    image: z.string().max(80),
    geraet: geraetSchema.optional(),
  }),
  z.object({
    v: z.literal(PROTOKOLL_VERSION),
    typ: z.literal('heartbeat'),
    messwerte: messwerteSchema,
  }),
  // State of the image or agent update the manifest names (spec 6.6), on change and after connecting.
  z.object({
    v: z.literal(PROTOKOLL_VERSION),
    typ: z.literal('update_stand'),
    /** Missing = image; agent packages are reported by agents that know them. */
    art: z.enum(['image', 'agent']).default('image'),
    version: z.string().regex(/^[A-Za-z0-9._][A-Za-z0-9._-]{0,12}$/),
    zustand: z.enum(UPDATE_ZUSTAENDE),
    meldung: z.string().max(300).optional(),
    /** Progress while loading: bytes on disk of `gesamt`. */
    bytes: z.int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
    gesamt: z.int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
  }),
  z.object({
    v: z.literal(PROTOKOLL_VERSION),
    typ: z.literal('ack'),
    id: z.uuid(),
    ok: z.boolean(),
    meldung: z.string().max(300).optional(),
  }),
]);
export type Eingehend = z.infer<typeof eingehendSchema>;

/** Parses a frame; null for anything that does not match the schema. */
export function parseEingehend(raw: string): Eingehend | null {
  if (Buffer.byteLength(raw) > MAX_NACHRICHT_BYTES) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  const r = eingehendSchema.safeParse(data);
  return r.success ? r.data : null;
}

export function commandNachricht(id: string, befehl: Befehl): string {
  return JSON.stringify({ v: PROTOKOLL_VERSION, typ: 'command', id, befehl });
}

export function manifestNachricht(version: string): string {
  return JSON.stringify({ v: PROTOKOLL_VERSION, typ: 'manifest', version });
}

/** Close codes (4000–4999 are free for applications). */
export const SCHLIESSEN = {
  ersetzt: 4001,
  ungueltig: 4002,
  gesperrt: 4003,
  zeitueberschreitung: 4004,
  /** Server restarts (RFC 6455 „service restart“); the player does not count it as a break. */
  neustart: 1012,
} as const;
