// Manifest types and schema shared by server and player (spec 6.7).
// The server builds one manifest per screen; the player computes from it what plays now.
import { istDatum, istUhrzeit, type Plan } from '@infobildschirme/schedule';
import { z } from 'zod';

export const MANIFEST_SCHEMA = 1;

const id = z.uuid();
const sha256 = z.string().regex(/^[0-9a-f]{64}$/);
const uhrzeit = z.string().refine(istUhrzeit, 'Uhrzeit im Format HH:MM');
const uhrzeitEnde = z.string().refine((v) => v === '24:00' || istUhrzeit(v), 'HH:MM oder 24:00');
const datum = z.string().refine(istDatum, 'Datum im Format JJJJ-MM-TT');
const wochentag = z.union([1, 2, 3, 4, 5, 6, 7].map((t) => z.literal(t))) as z.ZodType<
  1 | 2 | 3 | 4 | 5 | 6 | 7
>;

export const DATEI_MIME = ['image/webp', 'video/mp4'] as const;

export const dateiSchema = z.strictObject({
  sha256,
  groesse: z.int().positive(),
  mime: z.enum(DATEI_MIME),
});

export const folieSchema = z.strictObject({
  id,
  art: z.enum(['bild', 'video']),
  /** Display time; for videos their length. */
  dauer_ms: z.int().min(1000).max(3_600_000),
  /** File for the orientation of this screen. */
  datei: sha256,
});

export const playlistSchema = z.strictObject({
  id,
  name: z.string().min(1).max(80),
  folien: z.array(folieSchema).max(500),
});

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

export const abschaltzeitSchema = z.strictObject({
  aus_ab: uhrzeit,
  an_um: uhrzeit,
  wochenende: z.boolean(),
});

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
    }),
    // Layouts and zones follow in stage 2; until then one full-screen zone.
    layout: z.strictObject({
      art: z.literal('vollbild'),
      zonen: z.tuple([z.strictObject({ id: z.literal('haupt') })]),
    }),
    abschaltzeit: abschaltzeitSchema.nullable(),
    zeitplan: z.array(standardEintragSchema).max(500),
    playlists: z.array(playlistSchema).max(200),
    dateien: z.array(dateiSchema).max(5000),
  })
  .superRefine((m, ctx) => {
    const dateien = new Set(m.dateien.map((d) => d.sha256));
    if (dateien.size !== m.dateien.length) {
      ctx.addIssue({ code: 'custom', path: ['dateien'], message: 'Datei doppelt' });
    }
    const playlists = new Set(m.playlists.map((p) => p.id));
    if (playlists.size !== m.playlists.length) {
      ctx.addIssue({ code: 'custom', path: ['playlists'], message: 'Playlist doppelt' });
    }
    m.playlists.forEach((p, i) =>
      p.folien.forEach((f, j) => {
        if (!dateien.has(f.datei)) {
          ctx.addIssue({
            code: 'custom',
            path: ['playlists', i, 'folien', j, 'datei'],
            message: 'Datei fehlt in „dateien“',
          });
        }
      }),
    );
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
export type Playlist = z.infer<typeof playlistSchema>;
export type Manifest = z.infer<typeof manifestSchema>;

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
    abschaltzeit: m.abschaltzeit,
    eintraege: m.zeitplan,
  };
}
