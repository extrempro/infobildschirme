// Slides „Seite“ in the manifest (from 0.54.0): zones with media in the version fitting the
// zone, text, live blocks from the performance schedule and the foot strip.
import {
  zonenAusrichtung,
  type Datei,
  type Folie,
  type SeiteFolie,
  type Zone,
} from '@infobildschirme/manifest';
import type { Pool } from 'pg';
import { zonenLesen, type Raster, type SeitenZone } from '../seiten.ts';

/** Same as ZEITZONE in bauen.ts (no import: bauen.ts imports this file). */
const ZEITZONE = 'Europe/Berlin';

export interface SeiteZeile {
  playlist_id: string;
  position: number;
  /** ID of the slide (folien.id) */
  id: string;
  raster: Raster;
  zonen: unknown;
  dauer_ms: number;
}

export interface SeitenMedium {
  medium_id: string;
  art: 'bild' | 'video';
  variante: 'quer' | 'hoch';
  sha256: string;
  mime: string;
  groesse: string;
  dauer_ms: number | null;
}

/** Upcoming premiere (any distance), for the block „Nächste Premiere“. */
export interface PremiereZeile {
  produktion: string;
  beginn: string;
  sparte: string | null;
}

export interface SeitenBestand {
  seiten: SeiteZeile[];
  medien: SeitenMedium[];
  premieren: PremiereZeile[];
}

/** Pages of the given playlists, the media of their zones and the next premieres. */
export async function seitenLaden(pool: Pool, playlists: string[]): Promise<SeitenBestand> {
  const seiten = (
    await pool.query<SeiteZeile>(
      `SELECT pf.playlist_id, pf.position, f.id, s.raster, s.zonen, s.dauer_ms
         FROM playlist_folien pf JOIN folien f ON f.id = pf.folie_id
         JOIN seiten s ON s.id = f.seite_id
        WHERE pf.playlist_id = ANY ($1::uuid[]) AND f.art = 'seite'
        ORDER BY pf.playlist_id, pf.position`,
      [playlists],
    )
  ).rows;
  return seitenLadenFuer(pool, seiten);
}

/** Media of the zones and the next premieres for the given pages. */
export async function seitenLadenFuer(pool: Pool, seiten: SeiteZeile[]): Promise<SeitenBestand> {
  const ids = [
    ...new Set(
      seiten.flatMap((s) =>
        (Array.isArray(s.zonen) ? (s.zonen as { art?: unknown; medium?: unknown }[]) : []).flatMap(
          (z) => (z?.art === 'medium' && typeof z.medium === 'string' ? [z.medium] : []),
        ),
      ),
    ),
  ];
  const medien =
    ids.length === 0
      ? []
      : (
          await pool.query<SeitenMedium>(
            `SELECT m.id AS medium_id, m.art, v.art AS variante, v.sha256, d.mime,
                    d.groesse::text AS groesse, d.dauer_ms
               FROM medien m JOIN medien_varianten v ON v.medium_id = m.id AND v.art IN ('quer', 'hoch')
               JOIN dateien d ON d.sha256 = v.sha256
              WHERE m.id = ANY ($1::uuid[]) AND m.status = 'fertig'
                AND (m.nutzbar_bis IS NULL
                     OR m.nutzbar_bis >= (now() AT TIME ZONE '${ZEITZONE}')::date)`,
            [ids],
          )
        ).rows;
  const premiere = seiten.some((s) =>
    (Array.isArray(s.zonen) ? (s.zonen as { baustein?: unknown }[]) : []).some(
      (z) => z?.baustein === 'premiere',
    ),
  );
  const premieren = premiere
    ? (
        await pool.query<PremiereZeile>(
          `SELECT t.produktion_id AS produktion,
                  to_char(t.beginn AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS beginn,
                  coalesce(t.sparte, p.sparte) AS sparte
             FROM spielplan_termine t JOIN spielplan_produktionen p ON p.id = t.produktion_id
            WHERE p.aktiv AND t.beginn > now()
              AND (t.terminart ILIKE '%premiere%' OR t.hinweis ILIKE '%premiere%')
            ORDER BY t.beginn, t.auff_nr
            LIMIT 200`,
        )
      ).rows
    : [];
  return { seiten, medien, premieren };
}

/** Productions whose upcoming dates the pages need beyond the window of 30 days. */
export function seitenProduktionen(b: SeitenBestand): string[] {
  const ids = new Set<string>();
  for (const s of b.seiten) {
    for (const z of zonenLesen(s.raster, s.zonen)) {
      if (
        z.art === 'baustein' &&
        z.produktion &&
        (z.baustein === 'produktion' || z.baustein === 'termine')
      ) {
        ids.add(z.produktion);
      }
    }
  }
  for (const p of b.premieren) ids.add(p.produktion);
  return [...ids];
}

const gleich = (a: string | null | undefined, b: string | null | undefined) =>
  (a ?? '').trim().toLocaleLowerCase('de') === (b ?? '').trim().toLocaleLowerCase('de');

/** Next premiere, optionally of one section (from 0.73.0 no longer per display group). */
export function naechstePremiere(
  premieren: readonly PremiereZeile[],
  sparte: string | null,
): PremiereZeile | null {
  return premieren.find((p) => !sparte || gleich(p.sparte, sparte)) ?? null;
}

/** Zone for the manifest; null = the slide cannot be shown (medium missing). */
function zoneFuer(
  z: SeitenZone,
  index: number,
  raster: Raster,
  ausrichtung: 'quer' | 'hoch',
  bestand: SeitenBestand,
  dateien: Map<string, Datei>,
  kann: { ausrichtung?: boolean } = {},
  /** The page lists today's performances in another zone („Heute“, „Woche“). */
  mitTagesliste = false,
): { zone: Zone; video_ms?: number } | null {
  switch (z.art) {
    case 'text':
      return {
        zone: {
          art: 'text',
          oberzeile: z.oberzeile,
          titel: z.titel,
          text: z.text,
          hinweis: z.hinweis,
          ...(kann.ausrichtung ? { ausrichtung: z.ausrichtung, senkrecht: z.senkrecht } : {}),
        },
      };
    case 'fuss':
      return {
        zone: {
          art: 'fuss',
          // from 0.86.0: left out when another zone lists today's performances anyway
          vorstellung: z.vorstellung && !mitTagesliste,
          uhr: z.uhr,
          adresse: z.adresse,
          logo: z.logo,
          ...(kann.ausrichtung ? { verteilung: z.verteilung } : {}),
        },
      };
    case 'medium': {
      const passend = zonenAusrichtung(raster, ausrichtung, index);
      const varianten = bestand.medien.filter((m) => m.medium_id === z.medium);
      const v =
        varianten.find((m) => m.variante === passend) ??
        varianten.find((m) => m.variante !== passend);
      if (!v || (v.mime !== 'image/webp' && v.mime !== 'video/mp4')) return null;
      dateien.set(v.sha256, { sha256: v.sha256, groesse: Number(v.groesse), mime: v.mime });
      return {
        zone: { art: 'medium', medium: v.art, datei: v.sha256 },
        ...(v.art === 'video' && v.dauer_ms ? { video_ms: v.dauer_ms } : {}),
      };
    }
    case 'baustein':
      switch (z.baustein) {
        case 'produktion':
          return z.produktion
            ? { zone: { art: 'baustein', baustein: 'produktion', produktion: z.produktion } }
            : null;
        case 'termine':
          return {
            zone: {
              art: 'baustein',
              baustein: 'termine',
              spielstaette: z.spielstaette,
              sparte: z.sparte,
              produktion: z.produktion,
              kartenstatus: z.kartenstatus,
            },
          };
        case 'premiere': {
          const p = naechstePremiere(bestand.premieren, z.sparte);
          return {
            zone: {
              art: 'baustein',
              baustein: 'premiere',
              produktion: p?.produktion ?? null,
              beginn: p?.beginn ?? null,
            },
          };
        }
        case 'heute':
          return {
            zone: {
              art: 'baustein',
              baustein: 'heute',
              spielstaette: z.spielstaette,
              leer: z.leer,
            },
          };
        case 'woche':
          return { zone: { art: 'baustein', baustein: 'woche', woche: z.woche } };
      }
  }
}

/**
 * The slide of a page for one screen; null when a medium is missing. Older players (before
 * 0.54.0) get a page with only „Heute“ as the former template, everything else is left out.
 */
export function seiteFolie(
  s: SeiteZeile,
  bestand: SeitenBestand,
  b: { ausrichtung: 'quer' | 'hoch' },
  dateien: Map<string, Datei>,
  kann: { seiten: boolean; vorlagen: boolean; ausrichtung?: boolean },
): Folie | null {
  const zonen = zonenLesen(s.raster, s.zonen);
  if (!kann.seiten) {
    const z = zonen[0];
    if (
      kann.vorlagen &&
      s.raster === 'vollbild' &&
      z?.art === 'baustein' &&
      z.baustein === 'heute'
    ) {
      return {
        id: s.id,
        art: 'vorlage',
        vorlage: 'heute',
        dauer_ms: s.dauer_ms,
        spielstaette: z.spielstaette,
        leer: z.leer,
      };
    }
    return null;
  }
  const mitTagesliste = zonen.some(
    (z) => z.art === 'baustein' && (z.baustein === 'heute' || z.baustein === 'woche'),
  );
  const neu = new Map<string, Datei>();
  const fertig: Zone[] = [];
  let video = 0;
  for (const [i, z] of zonen.entries()) {
    const r = zoneFuer(z, i, s.raster, b.ausrichtung, bestand, neu, kann, mitTagesliste);
    if (!r) return null;
    fertig.push(r.zone);
    video = Math.max(video, r.video_ms ?? 0);
  }
  for (const [k, v] of neu) dateien.set(k, v);
  const folie: SeiteFolie = {
    id: s.id,
    art: 'seite',
    dauer_ms: Math.min(Math.max(video || s.dauer_ms, 1000), 3_600_000),
    raster: s.raster,
    zonen: fertig,
  };
  return folie;
}

/** Whether a slide needs the performance schedule (blocks or the next performance). */
export function seiteBrauchtSpielplan(f: Folie): boolean {
  return (
    f.art === 'seite' &&
    f.zonen.some((z) => z.art === 'baustein' || (z.art === 'fuss' && (z.vorstellung || z.adresse)))
  );
}

/** Productions of a page slide whose image is shown (block „Produktion“). */
export function seiteBilder(f: Folie): string[] {
  if (f.art !== 'seite') return [];
  return f.zonen.flatMap((z) =>
    z.art === 'baustein' && z.baustein === 'produktion' ? [z.produktion] : [],
  );
}

/** Productions of a page slide that need all upcoming dates. */
export function seiteAlleTermine(f: Folie): string[] {
  if (f.art !== 'seite') return [];
  return f.zonen.flatMap((z) => {
    if (z.art !== 'baustein') return [];
    if (z.baustein === 'produktion') return [z.produktion];
    if (z.baustein === 'termine' && z.produktion) return [z.produktion];
    if (z.baustein === 'premiere' && z.produktion) return [z.produktion];
    return [];
  });
}
