// Builds the manifest of every active screen (spec 6.5, 6.7). Runs in the worker with the
// jobs role, which reads all areas. A manifest gets a new version only when its content
// changes; the database then notifies the gateway (trigger manifest_melden).
import { createHash } from 'node:crypto';
import {
  kanonisch,
  manifestPruefen,
  MANIFEST_SCHEMA,
  type Datei,
  type Folie,
  type Manifest,
  type Playlist,
} from '@infobildschirme/manifest';
import type { Wochentag } from '@infobildschirme/schedule';
import type { Pool } from 'pg';
import { kuerzel } from '../bildschirme.ts';
import type { Signierer } from './signatur.ts';

export const ZEITZONE = 'Europe/Berlin';

interface BildschirmZeile {
  id: string;
  nummer: number;
  name: string;
  ausrichtung: 'quer' | 'hoch';
  aufloesung: string;
  gruppe_id: string;
  abschalt_von: string | null;
  abschalt_bis: string | null;
  abschalt_wochenende: boolean;
}

interface EintragZeile {
  id: string;
  gruppe_id: string;
  playlist_id: string;
  tage: number[];
  von: string;
  bis: string;
  gueltig_ab: string | null;
  gueltig_bis: string | null;
}

interface FolieZeile {
  playlist_id: string;
  id: string;
  art: 'bild' | 'video';
  dauer_ms: number | null;
  art_variante: 'quer' | 'hoch';
  sha256: string;
  mime: string;
  groesse: string;
  datei_dauer_ms: number | null;
}

interface PlaylistZeile {
  id: string;
  name: string;
  ausrichtung: 'quer' | 'hoch' | 'beides';
}

export interface Bestand {
  bildschirme: BildschirmZeile[];
  eintraege: EintragZeile[];
  playlists: PlaylistZeile[];
  folien: FolieZeile[];
}

export async function bestandLaden(pool: Pool): Promise<Bestand> {
  const bildschirme = await pool.query<BildschirmZeile>(
    `SELECT b.id, b.nummer, b.name, b.ausrichtung, b.aufloesung, b.gruppe_id,
            to_char(g.abschalt_von, 'HH24:MI') AS abschalt_von,
            to_char(g.abschalt_bis, 'HH24:MI') AS abschalt_bis,
            g.abschalt_wochenende
       FROM bildschirme b JOIN gruppen g ON g.id = b.gruppe_id
      WHERE b.ausgemustert_am IS NULL
      ORDER BY b.nummer`,
  );
  const eintraege = await pool.query<EintragZeile>(
    `SELECT id, gruppe_id, playlist_id, tage::int[] AS tage,
            to_char(von, 'HH24:MI') AS von, to_char(bis, 'HH24:MI') AS bis,
            gueltig_ab::text AS gueltig_ab, gueltig_bis::text AS gueltig_bis
       FROM zeitplan_eintraege
      WHERE gueltig_bis IS NULL OR gueltig_bis >= (now() AT TIME ZONE '${ZEITZONE}')::date - 1
      ORDER BY gruppe_id, von, id`,
  );
  const ids = [...new Set(eintraege.rows.map((e) => e.playlist_id))];
  const playlists = await pool.query<PlaylistZeile>(
    'SELECT id, name, ausrichtung FROM playlists WHERE id = ANY ($1::uuid[]) ORDER BY id',
    [ids],
  );
  const folien = await pool.query<FolieZeile>(
    `SELECT pf.playlist_id, f.id, f.art, f.dauer_ms, v.art AS art_variante, v.sha256, d.mime,
            d.groesse::text AS groesse, d.dauer_ms AS datei_dauer_ms
       FROM playlist_folien pf
       JOIN folien f ON f.id = pf.folie_id
       JOIN medien_varianten v ON v.medium_id = f.medium_id AND v.art IN ('quer', 'hoch')
       JOIN dateien d ON d.sha256 = v.sha256
      WHERE pf.playlist_id = ANY ($1::uuid[])
      ORDER BY pf.playlist_id, pf.position, v.art`,
    [ids],
  );
  return {
    bildschirme: bildschirme.rows,
    eintraege: eintraege.rows,
    playlists: playlists.rows,
    folien: folien.rows,
  };
}

function aufloesung(text: string, ausrichtung: 'quer' | 'hoch') {
  const [a, b] = text.split('x').map(Number) as [number, number];
  // Stored as the panel's native resolution; portrait screens use it turned.
  const lang = Math.max(a, b);
  const kurz = Math.min(a, b);
  return ausrichtung === 'hoch' ? { breite: kurz, hoehe: lang } : { breite: lang, hoehe: kurz };
}

/** Manifest of one screen from the loaded data. Slides without a fitting variant are skipped. */
export function manifestFuer(b: BildschirmZeile, bestand: Bestand): Manifest {
  const eintraege = bestand.eintraege.filter((e) => e.gruppe_id === b.gruppe_id);
  const ids = new Set(eintraege.map((e) => e.playlist_id));
  const dateien = new Map<string, Datei>();
  const playlists: Playlist[] = bestand.playlists
    .filter((p) => ids.has(p.id))
    .map((p) => {
      const passt = p.ausrichtung === 'beides' || p.ausrichtung === b.ausrichtung;
      const folien: Folie[] = passt
        ? bestand.folien
            .filter((f) => f.playlist_id === p.id && f.art_variante === b.ausrichtung)
            .flatMap((f) => {
              const dauer = f.dauer_ms ?? f.datei_dauer_ms;
              if (!dauer || (f.mime !== 'image/webp' && f.mime !== 'video/mp4')) return [];
              dateien.set(f.sha256, { sha256: f.sha256, groesse: Number(f.groesse), mime: f.mime });
              return [
                {
                  id: f.id,
                  art: f.art,
                  dauer_ms: Math.min(Math.max(dauer, 1000), 3_600_000),
                  datei: f.sha256,
                },
              ];
            })
        : [];
      return { id: p.id, name: p.name, folien };
    });
  return {
    schema: MANIFEST_SCHEMA,
    bildschirm: {
      id: b.id,
      kuerzel: kuerzel(b.nummer),
      name: b.name,
      ausrichtung: b.ausrichtung,
      aufloesung: aufloesung(b.aufloesung, b.ausrichtung),
      zeitzone: ZEITZONE,
    },
    layout: { art: 'vollbild', zonen: [{ id: 'haupt' }] },
    abschaltzeit:
      b.abschalt_von && b.abschalt_bis
        ? { aus_ab: b.abschalt_von, an_um: b.abschalt_bis, wochenende: b.abschalt_wochenende }
        : null,
    zeitplan: eintraege
      .filter((e) => ids.has(e.playlist_id))
      .map((e) => ({
        id: e.id,
        art: 'standard' as const,
        modus: 'fest' as const,
        playlist_id: e.playlist_id,
        tage: e.tage as Wochentag[],
        von: e.von,
        bis: e.bis,
        gueltig_ab: e.gueltig_ab,
        gueltig_bis: e.gueltig_bis,
      })),
    playlists,
    dateien: [...dateien.values()].sort((x, y) => (x.sha256 < y.sha256 ? -1 : 1)),
  };
}

export function manifestVersion(inhalt: string): string {
  return createHash('sha256').update(inhalt, 'utf8').digest('hex').slice(0, 32);
}

export interface BauErgebnis {
  bildschirme: number;
  neu: number;
}

/** Builds and stores the manifests of all active screens; returns how many changed. */
export async function manifesteBauen(pool: Pool, signierer: Signierer): Promise<BauErgebnis> {
  const bestand = await bestandLaden(pool);
  let neu = 0;
  for (const b of bestand.bildschirme) {
    const manifest = manifestPruefen(manifestFuer(b, bestand));
    const inhalt = kanonisch(manifest);
    const version = manifestVersion(inhalt);
    const r = await pool.query(
      `INSERT INTO manifeste (bildschirm_id, version, inhalt, signatur, zertifikat)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (bildschirm_id) DO UPDATE
         SET version = EXCLUDED.version, inhalt = EXCLUDED.inhalt, signatur = EXCLUDED.signatur,
             zertifikat = EXCLUDED.zertifikat, erstellt_am = now()
         WHERE manifeste.version <> EXCLUDED.version OR manifeste.zertifikat <> EXCLUDED.zertifikat`,
      [b.id, version, inhalt, signierer.signieren(inhalt), signierer.zertifikat],
    );
    neu += r.rowCount ?? 0;
  }
  return { bildschirme: bestand.bildschirme.length, neu };
}
