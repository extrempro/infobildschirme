// Production images of the Spielplan-API (spec 8.1): loaded once by the worker (through the
// SSRF-safe `holenDaten`), cut into the image areas of the template "Fokus" and stored as
// files. Reloaded only when the address in the API changes; a failure is retried later.
import type pg from 'pg';
import sharp, { type Metadata } from 'sharp';
import { speichern } from '../medien/ablage.ts';
import { holenDaten, HolenFehler } from './holen.ts';

/** Image areas of the template "Fokus" (design rules "Bildschirm"): 38 % / 40 %. */
export const FOKUS_BILD = {
  quer: { breite: 730, hoehe: 1080 },
  hoch: { breite: 1080, hoehe: 768 },
} as const;
export const BILD_MAX_BYTES = 20 * 1024 * 1024;
/** Images per run, so a first fetch with many productions does not block the worker. */
export const BILDER_JE_LAUF = 40;
const FORMATE = new Set(['jpeg', 'png', 'webp']);

/** Error with a fixed message for the admin UI. */
export class BildFehler extends Error {}

export interface Ausschnitt {
  sha256: string;
  groesse: number;
  breite: number;
  hoehe: number;
}

/**
 * Cuts both image areas from an image. Without a focal point from the API the crop follows
 * the most prominent part of the image (sharp "attention"), never distorted.
 */
export async function ausschnitteErzeugen(
  root: string,
  daten: Buffer,
): Promise<{ breite: number; hoehe: number; quer: Ausschnitt; hoch: Ausschnitt }> {
  let meta: Metadata;
  try {
    meta = await sharp(daten, { failOn: 'error', limitInputPixels: 100_000_000 })
      .autoOrient()
      .metadata();
  } catch {
    throw new BildFehler('Bild der API ist nicht lesbar');
  }
  if (!meta.format || !FORMATE.has(meta.format)) {
    throw new BildFehler('Bildformat der API wird nicht unterstützt (nur JPEG, PNG, WebP)');
  }
  const breite = meta.autoOrient?.width ?? meta.width;
  const hoehe = meta.autoOrient?.height ?? meta.height;
  if (!breite || !hoehe) throw new BildFehler('Bild der API hat keine Größe');
  const schneiden = async (ziel: { breite: number; hoehe: number }): Promise<Ausschnitt> => {
    const { data, info } = await sharp(daten, { limitInputPixels: 100_000_000 })
      .autoOrient()
      .resize(ziel.breite, ziel.hoehe, { fit: 'cover', position: sharp.strategy.attention })
      .webp({ quality: 82, effort: 4 })
      .toBuffer({ resolveWithObject: true });
    return {
      sha256: await speichern(root, data),
      groesse: data.length,
      breite: info.width,
      hoehe: info.height,
    };
  };
  return {
    breite,
    hoehe,
    quer: await schneiden(FOKUS_BILD.quer),
    hoch: await schneiden(FOKUS_BILD.hoch),
  };
}

export interface BilderOptionen {
  holen?: typeof holenDaten;
  loopback?: boolean;
  log?: (m: string) => void;
}

/**
 * Loads missing or changed images of active productions with upcoming performances.
 * Returns how many were stored and how many failed.
 */
export async function bilderAktualisieren(
  pool: pg.Pool,
  root: string,
  o: BilderOptionen = {},
): Promise<{ geladen: number; fehler: number }> {
  const offen = await pool.query<{ id: string; url: string }>(
    `SELECT p.id, p.bild_url AS url
       FROM spielplan_produktionen p
       LEFT JOIN spielplan_bilder b ON b.produktion_id = p.id
      WHERE p.aktiv AND p.bild_url IS NOT NULL
        AND EXISTS (SELECT 1 FROM spielplan_termine t
                     WHERE t.produktion_id = p.id AND t.beginn > now() - interval '1 day')
        AND (b.produktion_id IS NULL
             OR ((b.url <> p.bild_url OR b.status = 'fehler')
                 -- after a failure: try again after a while, not every 5 minutes
                 AND (b.fehler IS NULL OR b.geholt_am < now() - interval '6 hours')))
      ORDER BY p.erstmals_am
      LIMIT $1`,
    [BILDER_JE_LAUF],
  );
  let geladen = 0;
  let fehler = 0;
  for (const { id, url } of offen.rows) {
    try {
      const r = await (o.holen ?? holenDaten)(url, {
        timeoutMs: 30_000,
        maxBytes: BILD_MAX_BYTES,
        loopback: o.loopback,
        accept: 'image/jpeg, image/png, image/webp',
      });
      if (r.status < 200 || r.status >= 300) {
        throw new BildFehler(`Bild der API nicht abrufbar (Fehler ${r.status})`);
      }
      const a = await ausschnitteErzeugen(root, r.daten);
      for (const v of [a.quer, a.hoch]) {
        await pool.query(
          `INSERT INTO dateien (sha256, mime, groesse, breite, hoehe)
           VALUES ($1, 'image/webp', $2, $3, $4) ON CONFLICT (sha256) DO NOTHING`,
          [v.sha256, v.groesse, v.breite, v.hoehe],
        );
      }
      await pool.query(
        `INSERT INTO spielplan_bilder (produktion_id, url, status, quer, hoch, breite, hoehe, fehler, geholt_am)
         VALUES ($1, $2, 'ok', $3, $4, $5, $6, NULL, now())
         ON CONFLICT (produktion_id) DO UPDATE
           SET url = EXCLUDED.url, status = 'ok', quer = EXCLUDED.quer, hoch = EXCLUDED.hoch,
               breite = EXCLUDED.breite, hoehe = EXCLUDED.hoehe, fehler = NULL, geholt_am = now()`,
        [id, url, a.quer.sha256, a.hoch.sha256, a.breite, a.hoehe],
      );
      geladen += 1;
    } catch (err) {
      const meldung =
        err instanceof BildFehler || err instanceof HolenFehler
          ? err.message.replace('Antwort der API', 'Bild der API').slice(0, 300)
          : 'Bild der API nicht verarbeitet';
      if (!(err instanceof BildFehler || err instanceof HolenFehler)) {
        o.log?.(`Spielplan-Bild nicht verarbeitet: ${err instanceof Error ? err.message : err}`);
      }
      // Keep a working image of an earlier address until the new one works.
      await pool.query(
        `INSERT INTO spielplan_bilder (produktion_id, url, status, fehler, geholt_am)
         VALUES ($1, $2, 'fehler', $3, now())
         ON CONFLICT (produktion_id) DO UPDATE
           SET fehler = EXCLUDED.fehler, geholt_am = now(),
               url = CASE WHEN spielplan_bilder.status = 'ok' THEN spielplan_bilder.url ELSE EXCLUDED.url END,
               status = CASE WHEN spielplan_bilder.status = 'ok' THEN 'ok' ELSE 'fehler' END`,
        [id, url, meldung],
      );
      fehler += 1;
    }
  }
  return { geladen, fehler };
}
