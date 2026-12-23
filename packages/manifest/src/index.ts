// Manifest types and schema shared by server and player (spec 6.7).
// The server builds one manifest per screen; the player computes from it what plays now.
import { istDatum, istUhrzeit, type Plan } from '@infobildschirme/schedule';
import { z } from 'zod';
import { mitnutzungSchema } from './mitnutzung.ts';

export * from './kampagne.ts';
export * from './mitnutzung.ts';
export * from './seite.ts';
export * from './fusstext.ts';
export * from './wegweiser.ts';
export * from './zabbix.ts';
import { fussleisteSchema, seiteFolieSchema } from './seite.ts';
import { SYMBOLE, wegweiserSchema } from './wegweiser.ts';
import { zabbixFolieSchema } from './zabbix.ts';

export const MANIFEST_SCHEMA = 1;

const id = z.uuid();
const sha256 = z.string().regex(/^[0-9a-f]{64}$/);
const uhrzeit = z.string().refine(istUhrzeit, 'Uhrzeit im Format HH:MM');
const uhrzeitEnde = z.string().refine((v) => v === '24:00' || istUhrzeit(v), 'HH:MM oder 24:00');
const datum = z.string().refine(istDatum, 'Datum im Format JJJJ-MM-TT');
const wochentag = z.union([1, 2, 3, 4, 5, 6, 7].map((t) => z.literal(t))) as z.ZodType<
  1 | 2 | 3 | 4 | 5 | 6 | 7
>;

/** Fonts (font/woff2) of `darstellung`. */
export const DATEI_MIME = ['image/webp', 'video/mp4', 'font/woff2'] as const;

export const dateiSchema = z.strictObject({
  sha256,
  groesse: z.int().positive(),
  mime: z.enum(DATEI_MIME),
});

const dauer_ms = z.int().min(1000).max(3_600_000);

export const medienFolieSchema = z.strictObject({
  id,
  art: z.enum(['bild', 'video']),
  /** Display time; for videos their length. */
  dauer_ms,
  /** File for the orientation of this screen. */
  datei: sha256,
});

/** Venues or divisions a slide or entry is limited to. */
const namen = z.array(z.string().min(1).max(200)).max(50);

/** Most performances on a "Fokus" slide; the player shows as many as fit and „+N“. */
export const TERMINE_MAX = 60;

/** Spec 7.4: "Produktion im Fokus" – one production with image and its next performances. */
export const fokusFolieSchema = z.strictObject({
  id,
  art: z.literal('vorlage'),
  vorlage: z.literal('fokus'),
  dauer_ms,
  /** Production in `spielplan.produktionen`; missing = no longer in the API, slide skipped. */
  produktion: id,
  /** How many upcoming performances (0 = none; up to 5 before 0.28.0, 60 = all). */
  termine: z.int().min(0).max(TERMINE_MAX),
  /** Show the cast (at most 4 lines). */
  besetzung: z.boolean().optional(),
  bild: z.boolean(),
  /** Without upcoming performances: skip the slide or show it without dates. */
  leer: z.enum(['ueberspringen', 'zeigen']),
  /** Own title and subtitle instead of the ones from the API. */
  titel: z.string().min(1).max(120).nullable(),
  untertitel: z.string().min(1).max(120).nullable(),
  /** Only performances in these venues; missing or empty = all. */
  spielstaetten: namen.optional(),
});

/** Spec 7.4: "Heute im Spielplan" – today's performances as a list. */
export const heuteFolieSchema = z.strictObject({
  id,
  art: z.literal('vorlage'),
  vorlage: z.literal('heute'),
  dauer_ms,
  /** Only this venue; null = all. */
  spielstaette: z.string().min(1).max(200).nullable(),
  /** Nothing (left) today: skip the slide or show a note. */
  leer: z.enum(['ueberspringen', 'hinweis']),
});

/**
 * Place of a campaign in a playlist (spec 7.5). The server puts it into the
 * standard playlists of the campaign's groups; the player shows it only while the campaign
 * plays (`kampagnen`) and skips it otherwise.
 */
export const kampagneFolieSchema = z.strictObject({
  id,
  art: z.literal('kampagne'),
  kampagne: id,
  dauer_ms,
});

/**
 * Spec 7.4: "Monatsspielplan" – the performances from today to the end of the
 * month (in its last week up to the end of the next one), in columns, paged. `dauer_ms` is
 * the time per page; the slide stays as long as its pages need.
 */
export const monatFolieSchema = z.strictObject({
  id,
  art: z.literal('vorlage'),
  vorlage: z.literal('monat'),
  dauer_ms,
  /** Nothing to show: skip the slide or show a note. */
  leer: z.enum(['ueberspringen', 'hinweis']),
  /** Only these venues and divisions; missing or empty = all. */
  spielstaetten: namen.optional(),
  sparten: namen.optional(),
});

/** Longest title and text of a note (spec 7.4). */
export const HINWEIS_TITEL_MAX = 80;
export const HINWEIS_TEXT_MAX = 300;

/** How long a note shown as a slide stands; after how many slides it comes (spec 7.4). */
export const HINWEIS_DAUER_MS = 10_000;
export const HINWEIS_ABSTAND = 3;

/**
 * „Hinweis“ (from 0.98.0): a short text of the staff with an optional symbol for the screens of
 * a group, from `ab` until `bis`. `band`: a strip above the foot strip over every slide;
 * `folie`: a slide of its own after every HINWEIS_ABSTAND slides, whatever playlist runs. The
 * player decides by its own clock – also offline.
 */
export const hinweisSchema = z
  .strictObject({
    id,
    art: z.enum(['band', 'folie']),
    titel: z.string().min(1).max(HINWEIS_TITEL_MAX),
    text: z.string().min(1).max(HINWEIS_TEXT_MAX).nullable(),
    symbol: z.enum(SYMBOLE).nullable(),
    ab: z.iso.datetime({ offset: true }),
    bis: z.iso.datetime({ offset: true }),
  })
  .refine((h) => Date.parse(h.bis) > Date.parse(h.ab), {
    message: '„bis“ vor „ab“',
    path: ['bis'],
  });

/**
 * A note as a slide. Not in the manifest's playlists: the player builds it from `hinweise`
 * (art `folie`) and puts it between the slides.
 */
export const hinweisFolieSchema = z.strictObject({
  id,
  art: z.literal('vorlage'),
  vorlage: z.literal('hinweis'),
  dauer_ms,
  titel: z.string().min(1).max(HINWEIS_TITEL_MAX),
  text: z.string().min(1).max(HINWEIS_TEXT_MAX).nullable(),
  symbol: z.enum(SYMBOLE).nullable(),
  ab: z.iso.datetime({ offset: true }),
  bis: z.iso.datetime({ offset: true }),
});

export const vorlageFolieSchema = z.discriminatedUnion('vorlage', [
  fokusFolieSchema,
  heuteFolieSchema,
  monatFolieSchema,
  hinweisFolieSchema,
  zabbixFolieSchema,
]);
/** Slide „Seite“ with zones. */
export const folieSchema = z.union([
  medienFolieSchema,
  vorlageFolieSchema,
  kampagneFolieSchema,
  seiteFolieSchema,
]);

export const playlistSchema = z.strictObject({
  id,
  name: z.string().min(1).max(80),
  folien: z.array(folieSchema).max(500),
  /** Foot strip under all slides; missing = slides use the whole screen. */
  fuss: fussleisteSchema.optional(),
});

const text = (max: number) => z.string().min(1).max(max);

/**
 * Snapshot of the Spielplan for the templates (spec 6.7, 8.2): productions the slides need
 * and the performances of this screen's display groups from today on (30 days). The player
 * computes what is current itself, also offline.
 */
export const spielplanSchema = z.strictObject({
  /** Last change of the data in the API; null = unknown. */
  stand: z.iso.datetime({ offset: true }).nullable(),
  produktionen: z
    .array(
      z.strictObject({
        id,
        titel: text(300),
        untertitel: text(300).nullable(),
        /** Leading team, at most 4 roles. */
        leitung: z
          .array(z.strictObject({ rolle: text(120), namen: z.array(text(200)).min(1).max(10) }))
          .max(4),
        /** Section of the production: picks the brand line in the head. */
        sparte: text(60).nullable().optional(),
        /** Cast as one line „Mit …“. */
        besetzung: text(3000).nullable().optional(),
        /** Series of the next performance that has one: line above the title. */
        reihe: text(200).nullable().optional(),
        /** „Störer“: promotional line of the next performance with one, else
         *  its note; the player then leaves that note out at the date. */
        stoerer: text(300).nullable().optional(),
        /** Image cut for this screen's orientation. */
        bild: z
          .strictObject({
            datei: sha256,
            nachweis: text(300).nullable(),
            alt: text(500).nullable(),
          })
          .nullable(),
      }),
    )
    .max(1000),
  termine: z
    .array(
      z.strictObject({
        id: z.string().regex(/^[A-Za-z0-9_.-]{1,40}$/),
        produktion: id,
        beginn: z.iso.datetime({ offset: true }),
        ende: z.iso.datetime({ offset: true }).nullable(),
        spielstaette: text(200).nullable(),
        /** "Ausverkauft" or "Restkarten"; other states are not shown. */
        kartenstatus: z.enum(['Ausverkauft', 'Restkarten']).nullable(),
        /** Short note of the API or the kind of performance (e.g. "Premiere"). */
        hinweis: text(300).nullable(),
        /** From 0.40.0 (Monatsspielplan): section of the performance („Sparte A“). */
        sparte: text(60).nullable().optional(),
        /** Line above the title: series, else promotional line, else note. */
        oberzeile: text(300).nullable().optional(),
        /** Ticket prices in euros (min ≤ max); null = none. */
        preis: z
          .strictObject({ min: z.number().positive(), max: z.number().positive() })
          .refine((p) => p.min <= p.max, 'Preis: min über max')
          .nullable()
          .optional(),
        /** Introduction before the performance. */
        einfuehrung: z
          .strictObject({
            beginn: z.iso.datetime({ offset: true }),
            art: z.enum(['Einführung', 'Familieneinführung']),
          })
          .nullable()
          .optional(),
      }),
    )
    .max(5000),
});

/**
 * Campaign for this screen (spec 7.5): what it shows in this screen's
 * orientation, when it plays and the strip below the picture. The player decides at every
 * moment whether it plays (`kampagneLaeuft`).
 */
export const kampagneSchema = z.strictObject({
  id,
  /** Plays from (publishing, or the night after). */
  ab: z.iso.datetime({ offset: true }),
  /** First and last day (local); `bis` null = open. */
  von: datum,
  bis: datum.nullable(),
  tageszeit: z.enum(['ganztags', 'ab16', 'vor_vorstellung']),
  /** Trailer or poster for this orientation, or the "Fokus" template of the production. */
  inhalt: z.discriminatedUnion('art', [
    z.strictObject({ art: z.literal('bild'), datei: sha256 }),
    z.strictObject({ art: z.literal('video'), datei: sha256 }),
    z.strictObject({ art: z.literal('fokus'), folie: fokusFolieSchema }),
  ]),
  /** Strip below the picture: own text, from the dates, or none. */
  einblendung: z
    .discriminatedUnion('art', [
      z.strictObject({ art: z.literal('text'), text: z.string().min(1).max(60) }),
      z.strictObject({ art: z.literal('termine'), kartenstatus: z.boolean() }),
    ])
    .nullable(),
  /** Upcoming performances of the production (for the strip and „vor der Vorstellung“). */
  termine: z
    .array(
      z.strictObject({
        beginn: z.iso.datetime({ offset: true }),
        terminart: z.string().min(1).max(120).nullable(),
        kartenstatus: z.enum(['Ausverkauft', 'Restkarten']).nullable(),
      }),
    )
    .max(TERMINE_MAX),
});

const farbe = z.string().regex(/^#[0-9a-f]{6}$/);

/**
 * Look of the template slides, set by the IT: accent colours (one per
 * production, picked at random but fixed), brand line in the head per section, web address
 * at the foot, own fonts (files in `dateien`).
 */
export const darstellungSchema = z.strictObject({
  farben: z.array(farbe).min(1).max(8),
  /** Brand line per section; `sparte` null = the general one. */
  kopf: z
    .array(z.strictObject({ sparte: text(60).nullable(), links: text(60), rechts: text(120) }))
    .max(20),
  fuss: text(120).nullable(),
  /** QR code beside the web address on „Fokus“ and „Monatsspielplan“. */
  qr: z.literal(true).optional(),
  schriften: z.strictObject({ titel: sha256.nullable(), text: sha256.nullable() }),
  /** Logo from Verwaltung › Darstellung as lossless WebP; without it the device's logo. */
  logo: sha256.optional(),
  /** Band of important foot texts; without it the token screen-important. */
  wichtig: farbe.optional(),
});
export type Darstellung = z.infer<typeof darstellungSchema>;

export const standardEintragSchema = z.strictObject({
  id,
  art: z.literal('standard'),
  modus: z.literal('fest'),
  playlist_id: id,
  tage: z
    .array(wochentag)
    .min(1)
    .max(7)
    .refine((t) => new Set(t).size === t.length, 'Tage doppelt'),
  von: uhrzeit,
  bis: uhrzeitEnde,
  gueltig_ab: datum.nullable(),
  gueltig_bis: datum.nullable(),
});

/** Entry „aus dem Spielplan“: from admission to the end of a performance. */
export const spielplanEintragSchema = z.strictObject({
  id,
  art: z.literal('standard'),
  modus: z.literal('spielplan'),
  playlist_id: id,
  tage: z
    .array(wochentag)
    .min(1)
    .max(7)
    .refine((t) => new Set(t).size === t.length, 'Tage doppelt'),
  gueltig_ab: datum.nullable(),
  gueltig_bis: datum.nullable(),
  /** Only performances in these venues count; missing = all. */
  spielstaetten: namen.optional(),
});

/** Special entry on one date, also in the shutdown time. */
export const sonderEintragSchema = z.strictObject({
  id,
  art: z.literal('sonder'),
  playlist_id: id,
  datum,
  von: uhrzeit,
  bis: uhrzeitEnde,
});

export const eintragSchema = z.union([
  standardEintragSchema,
  spielplanEintragSchema,
  sonderEintragSchema,
]);

/** Performance of the group's display groups. */
export const vorstellungSchema = z.strictObject({
  beginn: z.iso.datetime({ offset: true }),
  ende: z.iso.datetime({ offset: true }),
  /** Venue, for entries and shutdown times limited to venues. */
  spielstaette: z.string().min(1).max(200).nullable().optional(),
});

/** Exception on whole days: closing day entered by hand. */
export const ausnahmeSchema = z
  .strictObject({
    id,
    von: datum,
    bis: datum,
    wirkung: z.enum(['wochenplan', 'rueckfall', 'aus']),
    /** Only for this screen's group (beats one for the whole area). */
    gruppe: z.boolean(),
  })
  .refine((a) => a.von <= a.bis, 'Ausnahme endet vor dem Beginn');

export const abschaltzeitSchema = z.strictObject({
  aus_ab: uhrzeit,
  an_um: uhrzeit,
  wochenende: z.boolean(),
  /** On during performances until 30 minutes after the end. */
  verlaengern: z.boolean().optional(),
  /** Only performances in these venues extend it; missing = all. */
  spielstaetten: namen.optional(),
});

/** Active emergency for the screen (spec 10). */
export const notfallSchema = z.strictObject({
  id,
  text: z.string().min(1).max(300),
  /** Since when (ISO 8601). */
  seit: z.iso.datetime({ offset: true }),
});
export type ManifestNotfall = z.infer<typeof notfallSchema>;

/**
 * Signed envelope as delivered to the player. `inhalt` is the manifest as JSON text; the
 * signature covers exactly these bytes (UTF-8), and `version` is the first 32 hex digits
 * of their SHA-256, so an unchanged manifest keeps its version.
 */
export const umschlagSchema = z.strictObject({
  version: z.string().regex(/^[0-9a-f]{32}$/),
  erstellt_am: z.iso.datetime({ offset: true }),
  inhalt: z.string().min(2).max(5_000_000),
  /** ECDSA P-256 with SHA-256, DER, base64. */
  signatur: z.base64(),
  /** Signing certificate and intermediate CA, PEM; trust anchor is the root CA. */
  zertifikat: z.string().startsWith('-----BEGIN CERTIFICATE-----'),
});
export type Umschlag = z.infer<typeof umschlagSchema>;

export const manifestSchema = z
  .strictObject({
    schema: z.literal(MANIFEST_SCHEMA),
    bildschirm: z.strictObject({
      id,
      kuerzel: z.string().regex(/^S-\d{2,}$/),
      name: z.string().min(1).max(80),
      ausrichtung: z.enum(['quer', 'hoch']),
      aufloesung: z.strictObject({
        breite: z.int().min(320).max(7680),
        hoehe: z.int().min(320).max(7680),
      }),
      zeitzone: z.string().min(1).max(64),
      /**
       * Rotation of the picture in degrees, as the display is mounted; only when not 0
       * (older players know no rotation). The player rotates its output; the contents follow
       * `ausrichtung`.
       */
      drehung: z.union([z.literal(90), z.literal(180), z.literal(270)]).optional(),
      /**
       * Only in a group that plays offset: position of the screen in the group (from 0). The
       * player aligns the slides to the clock and starts this many slides further on.
       */
      versatz: z.int().min(0).max(199).optional(),
      /**
       * Input the display should show („HDMI 1“); the player corrects it over RS232 (Samsung
       * MDC) every 5 minutes. Missing = do not correct (0.110.0).
       */
      display_eingang: z
        .string()
        .regex(/^[A-Za-z0-9 ]{1,20}$/)
        .optional(),
    }),
    abschaltzeit: abschaltzeitSchema.nullable(),
    /** Active emergency; only present while one applies to this screen. */
    notfall: notfallSchema.optional(),
    zeitplan: z.array(eintragSchema).max(500),
    /** Performances for entries „aus dem Spielplan“ and the extended shutdown. */
    vorstellungen: z.array(vorstellungSchema).max(500).optional(),
    /** Admission in minutes before the start. */
    einlass_minuten: z.int().min(0).max(240).optional(),
    /** Exceptions of the area and the group. */
    ausnahmen: z.array(ausnahmeSchema).max(200).optional(),
    playlists: z.array(playlistSchema).max(200),
    dateien: z.array(dateiSchema).max(5000),
    /** Only present when a template slide needs it (older players know no templates). */
    spielplan: spielplanSchema.optional(),
    /** Look of the template slides. */
    darstellung: darstellungSchema.optional(),
    /** Campaigns with places in this screen's playlists. */
    kampagnen: z.array(kampagneSchema).max(50).optional(),
    /**
     * Image update for this screen (spec 6.6): the signed update package envelope; the agent
     * checks it against the root CA in its image. Only for players that know updates.
     */
    update: umschlagSchema.optional(),
    /**
     * Agent package for this screen (agent and player UI without the operating system, spec
     * 6.6). Older player UIs refuse a manifest with it: only for images that know it.
     */
    agent_update: umschlagSchema.optional(),
    /** Wayfinding view shown instead of the playlists. */
    wegweiser: wegweiserSchema.optional(),
    /** Other areas sharing the screen; their playlists are in `playlists`. */
    mitnutzung: z.array(mitnutzungSchema).max(20).optional(),
    /** Notes for this screen's group (from 0.98.0); ended ones are left out. */
    hinweise: z.array(hinweisSchema).max(50).optional(),
  })
  .superRefine((m, ctx) => {
    const dateien = new Set(m.dateien.map((d) => d.sha256));
    if (dateien.size !== m.dateien.length) {
      ctx.addIssue({ code: 'custom', path: ['dateien'], message: 'Datei doppelt' });
    }
    const playlists = new Set(m.playlists.map((p) => p.id));
    const kampagnen = new Set((m.kampagnen ?? []).map((k) => k.id));
    (m.kampagnen ?? []).forEach((k, i) => {
      if (k.inhalt.art === 'fokus') {
        if (!m.spielplan) {
          ctx.addIssue({
            code: 'custom',
            path: ['kampagnen', i, 'inhalt'],
            message: 'Vorlage ohne „spielplan“',
          });
        }
      } else if (!dateien.has(k.inhalt.datei)) {
        ctx.addIssue({
          code: 'custom',
          path: ['kampagnen', i, 'inhalt', 'datei'],
          message: 'Datei fehlt in „dateien“',
        });
      }
    });
    if (playlists.size !== m.playlists.length) {
      ctx.addIssue({ code: 'custom', path: ['playlists'], message: 'Playlist doppelt' });
    }
    (m.mitnutzung ?? []).forEach((x, i) => {
      if (!playlists.has(x.playlist)) {
        ctx.addIssue({
          code: 'custom',
          path: ['mitnutzung', i, 'playlist'],
          message: 'Playlist fehlt in „playlists“',
        });
      }
    });
    m.playlists.forEach((p, i) =>
      p.folien.forEach((f, j) => {
        if (f.art === 'kampagne') {
          if (!kampagnen.has(f.kampagne)) {
            ctx.addIssue({
              code: 'custom',
              path: ['playlists', i, 'folien', j, 'kampagne'],
              message: 'Kampagne fehlt in „kampagnen“',
            });
          }
          return;
        }
        if (f.art === 'seite') {
          f.zonen.forEach((z, k) => {
            if (z.art === 'medium' && !dateien.has(z.datei)) {
              ctx.addIssue({
                code: 'custom',
                path: ['playlists', i, 'folien', j, 'zonen', k, 'datei'],
                message: 'Datei fehlt in „dateien“',
              });
            }
            if (z.art === 'baustein' && !m.spielplan) {
              ctx.addIssue({
                code: 'custom',
                path: ['playlists', i, 'folien', j, 'zonen', k],
                message: 'Baustein ohne „spielplan“',
              });
            }
          });
          return;
        }
        if (f.art === 'vorlage') {
          if (f.vorlage === 'hinweis') {
            ctx.addIssue({
              code: 'custom',
              path: ['playlists', i, 'folien', j],
              message: 'Hinweise stehen in „hinweise“, nicht in Playlists',
            });
          } else if (f.vorlage !== 'zabbix' && !m.spielplan) {
            ctx.addIssue({
              code: 'custom',
              path: ['playlists', i, 'folien', j],
              message: 'Vorlage ohne „spielplan“',
            });
          } else if (f.vorlage === 'zabbix' && f.karte) {
            const k = f.karte;
            if (
              k.hintergrund &&
              !m.dateien.some((d) => d.sha256 === k.hintergrund && d.mime === 'image/webp')
            ) {
              ctx.addIssue({
                code: 'custom',
                path: ['playlists', i, 'folien', j, 'karte', 'hintergrund'],
                message: 'Datei fehlt in „dateien“',
              });
            }
            const ids = new Set(k.knoten.map((x) => x.id));
            if (
              ids.size !== k.knoten.length ||
              k.verbindungen.some((v) => !ids.has(v.von) || !ids.has(v.nach))
            ) {
              ctx.addIssue({
                code: 'custom',
                path: ['playlists', i, 'folien', j, 'karte'],
                message: 'Knoten doppelt oder Verbindung ohne Knoten',
              });
            }
          }
          return;
        }
        if (!dateien.has(f.datei)) {
          ctx.addIssue({
            code: 'custom',
            path: ['playlists', i, 'folien', j, 'datei'],
            message: 'Datei fehlt in „dateien“',
          });
        }
      }),
    );
    if (m.darstellung) {
      const logo = m.darstellung.logo;
      if (logo && !m.dateien.some((d) => d.sha256 === logo && d.mime === 'image/webp')) {
        ctx.addIssue({
          code: 'custom',
          path: ['darstellung', 'logo'],
          message: 'Logo fehlt in „dateien“',
        });
      }
      for (const art of ['titel', 'text'] as const) {
        const sha = m.darstellung.schriften[art];
        if (sha && !m.dateien.some((d) => d.sha256 === sha && d.mime === 'font/woff2')) {
          ctx.addIssue({
            code: 'custom',
            path: ['darstellung', 'schriften', art],
            message: 'Schrift fehlt in „dateien“',
          });
        }
      }
    }
    if (m.spielplan) {
      const produktionen = new Set(m.spielplan.produktionen.map((p) => p.id));
      if (produktionen.size !== m.spielplan.produktionen.length) {
        ctx.addIssue({ code: 'custom', path: ['spielplan', 'produktionen'], message: 'doppelt' });
      }
      m.spielplan.produktionen.forEach((p, i) => {
        if (p.bild && !dateien.has(p.bild.datei)) {
          ctx.addIssue({
            code: 'custom',
            path: ['spielplan', 'produktionen', i, 'bild', 'datei'],
            message: 'Datei fehlt in „dateien“',
          });
        }
      });
      m.spielplan.termine.forEach((t, i) => {
        if (!produktionen.has(t.produktion)) {
          ctx.addIssue({
            code: 'custom',
            path: ['spielplan', 'termine', i, 'produktion'],
            message: 'Produktion fehlt in „spielplan.produktionen“',
          });
        }
      });
    }
    m.zeitplan.forEach((e, i) => {
      if (!playlists.has(e.playlist_id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['zeitplan', i, 'playlist_id'],
          message: 'Playlist fehlt in „playlists“',
        });
      }
    });
  });

export type Datei = z.infer<typeof dateiSchema>;
export type Folie = z.infer<typeof folieSchema>;
export type MedienFolie = z.infer<typeof medienFolieSchema>;
export type VorlageFolie = z.infer<typeof vorlageFolieSchema>;
export type HinweisFolie = z.infer<typeof hinweisFolieSchema>;
export type Hinweis = z.infer<typeof hinweisSchema>;
export type FokusFolie = z.infer<typeof fokusFolieSchema>;
export type HeuteFolie = z.infer<typeof heuteFolieSchema>;
export type MonatFolie = z.infer<typeof monatFolieSchema>;
export type KampagneFolie = z.infer<typeof kampagneFolieSchema>;
export type ManifestKampagne = z.infer<typeof kampagneSchema>;
export type Spielplan = z.infer<typeof spielplanSchema>;
export type SpielplanProduktion = Spielplan['produktionen'][number];
export type SpielplanTermin = Spielplan['termine'][number];
export type Playlist = z.infer<typeof playlistSchema>;
export type Manifest = z.infer<typeof manifestSchema>;

/** Checks a manifest (parsed JSON) against the schema; throws a ZodError. */
export function manifestPruefen(daten: unknown): Manifest {
  return manifestSchema.parse(daten);
}

/** JSON with keys in sorted order, so equal manifests give equal bytes. */
export function kanonisch(wert: unknown): string {
  return JSON.stringify(sortiert(wert));
}

function sortiert(wert: unknown): unknown {
  if (Array.isArray(wert)) return wert.map(sortiert);
  if (wert && typeof wert === 'object') {
    return Object.fromEntries(
      Object.keys(wert)
        .sort()
        .map((k) => [k, sortiert((wert as Record<string, unknown>)[k])]),
    );
  }
  return wert;
}

/** Input for the schedule resolution (packages/schedule). */
export function planAus(m: Manifest): Plan {
  return {
    zeitzone: m.bildschirm.zeitzone,
    notfall: m.notfall ? { id: m.notfall.id, text: m.notfall.text } : null,
    abschaltzeit: m.abschaltzeit,
    eintraege: m.zeitplan,
    vorstellungen: m.vorstellungen ?? [],
    ...(m.einlass_minuten !== undefined ? { einlass_minuten: m.einlass_minuten } : {}),
    ausnahmen: m.ausnahmen ?? [],
  };
}
