// Media overview and details (from 0.85.0, spec 7.1): search, filters with counts, sorting
// and paging on the server, usage in playlists, pages and campaigns, file facts and hints.
import type { PoolClient } from 'pg';
import { medienKuerzel, type MedienStatus } from './inhalte.ts';

export const MEDIEN_FILTER = ['alle', 'bilder', 'videos', 'unbenutzt', 'pruefen'] as const;
export type MedienFilter = (typeof MEDIEN_FILTER)[number];
export const MEDIEN_SORT = ['neu', 'name', 'groesse', 'verwendet'] as const;
export type MedienSort = (typeof MEDIEN_SORT)[number];
/** Media per „page“; „Weitere anzeigen“ adds the same again. */
export const MEDIEN_SCHRITT = 40;

export interface MedienSuche {
  q: string;
  filter: MedienFilter;
  sort: MedienSort;
  anzahl: number;
  ansicht: 'raster' | 'liste';
}

const wahl = <T extends string>(liste: readonly T[], wert: string | null, vorgabe: T): T =>
  (liste as readonly string[]).includes(wert ?? '') ? (wert as T) : vorgabe;

/** Search parameters from the address, all checked (unknown values fall back). */
export function sucheLesen(p: URLSearchParams): MedienSuche {
  const n = Number(p.get('anzahl'));
  return {
    q: (p.get('q') ?? '').trim().slice(0, 100),
    filter: wahl(MEDIEN_FILTER, p.get('filter'), 'alle'),
    sort: wahl(MEDIEN_SORT, p.get('sort'), 'neu'),
    anzahl: Number.isInteger(n) && n > 0 ? Math.min(n, 2000) : MEDIEN_SCHRITT,
    ansicht: p.get('ansicht') === 'liste' ? 'liste' : 'raster',
  };
}

/** Number from „M-12“, „m12“ or „12“ for the search by short code. */
export function kuerzelNummer(q: string): number | null {
  const m = /^m?-?(\d{1,9})$/i.exec(q.trim());
  return m ? Number(m[1]) : null;
}

export interface MediumKachel {
  id: string;
  nummer: number;
  name: string;
  art: 'bild' | 'video';
  status: MedienStatus;
  fehler: string | null;
  bereich: string;
  erstellt_am: Date;
  erstellt_von: string | null;
  vorschau: boolean;
  quer: boolean;
  hoch: boolean;
  dauer_ms: number | null;
  groesse: string;
  breite: number | null;
  hoehe: number | null;
  nutzbar_bis: string | null;
  verwendet: number;
}

// One query for the overview: usage = playlists + pages + campaigns.
const BASIS = `
  WITH basis AS (
    SELECT m.id, m.nummer, m.name, m.art, m.status, m.fehler, b.name AS bereich, m.erstellt_am,
           u.anzeigename AS erstellt_von, d.groesse::text AS groesse, d.breite, d.hoehe,
           to_char(m.nutzbar_bis, 'YYYY-MM-DD') AS nutzbar_bis,
           EXISTS (SELECT 1 FROM medien_varianten v WHERE v.medium_id = m.id AND v.art = 'vorschau') AS vorschau,
           EXISTS (SELECT 1 FROM medien_varianten v WHERE v.medium_id = m.id AND v.art = 'quer') AS quer,
           EXISTS (SELECT 1 FROM medien_varianten v WHERE v.medium_id = m.id AND v.art = 'hoch') AS hoch,
           (SELECT vd.dauer_ms FROM medien_varianten v JOIN dateien vd ON vd.sha256 = v.sha256
             WHERE v.medium_id = m.id AND v.art IN ('quer', 'hoch') LIMIT 1) AS dauer_ms,
           (SELECT count(DISTINCT pf.playlist_id) FROM folien f
              JOIN playlist_folien pf ON pf.folie_id = f.id WHERE f.medium_id = m.id)::int
           + (SELECT count(*) FROM seiten s
               WHERE EXISTS (SELECT 1 FROM jsonb_array_elements(s.zonen) z
                              WHERE z ->> 'art' = 'medium' AND z ->> 'medium' = m.id::text))::int
           + (SELECT count(*) FROM kampagnen k
               WHERE m.id IN (k.quer_medium_id, k.hoch_medium_id))::int AS verwendet
      FROM medien m
      JOIN bereiche b ON b.id = m.bereich_id
      JOIN dateien d ON d.sha256 = m.original
      LEFT JOIN benutzer u ON u.id = m.erstellt_von
  )`;

const FILTER_SQL: Record<MedienFilter, string> = {
  alle: 'true',
  bilder: "art = 'bild'",
  videos: "art = 'video'",
  unbenutzt: 'verwendet = 0',
  pruefen: "status IN ('neu', 'in_arbeit', 'fehler')",
};
const SORT_SQL: Record<MedienSort, string> = {
  neu: 'erstellt_am DESC, nummer DESC',
  name: 'lower(name), nummer',
  groesse: 'groesse::bigint DESC, nummer DESC',
  verwendet: 'verwendet DESC, erstellt_am DESC',
};

export interface MedienSeite {
  medien: MediumKachel[];
  treffer: number;
  gesamt: number;
  bytes: number;
  anzahl: Record<MedienFilter, number>;
}

export async function medienSeite(c: PoolClient, s: MedienSuche): Promise<MedienSeite> {
  // Search in name or short code; the value goes in as a parameter, never into the SQL.
  const nummer = kuerzelNummer(s.q);
  const suche = `($1 = '' OR name ILIKE '%' || $1 || '%' OR nummer = $2)`;
  const werte = [s.q.replace(/[\\%_]/g, (x) => `\\${x}`), nummer ?? -1];
  const zahlen = await c.query<Record<MedienFilter | 'gesamt' | 'bytes', string>>(
    `${BASIS} SELECT
       (SELECT count(*) FROM basis) AS gesamt,
       (SELECT coalesce(sum(groesse::bigint), 0) FROM basis) AS bytes,
       ${MEDIEN_FILTER.map((f) => `count(*) FILTER (WHERE ${FILTER_SQL[f]}) AS ${f}`).join(', ')}
       FROM basis WHERE ${suche}`,
    werte,
  );
  const z = zahlen.rows[0]!;
  const { rows } = await c.query<MediumKachel>(
    `${BASIS} SELECT * FROM basis WHERE ${suche} AND ${FILTER_SQL[s.filter]}
      ORDER BY ${SORT_SQL[s.sort]} LIMIT $3`,
    [...werte, s.anzahl],
  );
  const anzahl = Object.fromEntries(MEDIEN_FILTER.map((f) => [f, Number(z[f])])) as Record<
    MedienFilter,
    number
  >;
  return {
    medien: rows,
    treffer: anzahl[s.filter],
    gesamt: Number(z.gesamt),
    bytes: Number(z.bytes),
    anzahl,
  };
}

export interface Verwendung {
  art: 'playlist' | 'seite' | 'kampagne';
  id: string;
  name: string;
  /** Where in it: „Folie 3“, „Zone 2“, „bis 31.1.2027“. */
  stelle: string;
}

const datumDe = (iso: string) => {
  const [j, m, t] = iso.split('-');
  return `${Number(t)}.${Number(m)}.${j}`;
};

/** Where a medium is used (playlists with slide numbers, pages with zones, campaigns). */
export async function mediumVerwendung(c: PoolClient, id: string): Promise<Verwendung[]> {
  const p = await c.query<{ id: string; name: string; positionen: number[] }>(
    `SELECT p.id, p.name, array_agg(pf.position + 1 ORDER BY pf.position) AS positionen
       FROM folien f JOIN playlist_folien pf ON pf.folie_id = f.id
       JOIN playlists p ON p.id = pf.playlist_id
      WHERE f.medium_id = $1 GROUP BY p.id, p.name ORDER BY p.name`,
    [id],
  );
  const s = await c.query<{ id: string; name: string; zonen: number[] }>(
    `SELECT s.id, s.name, array_agg(z.nr::int ORDER BY z.nr) AS zonen
       FROM seiten s, jsonb_array_elements(s.zonen) WITH ORDINALITY AS z(zone, nr)
      WHERE z.zone ->> 'art' = 'medium' AND z.zone ->> 'medium' = $1::text
      GROUP BY s.id, s.name ORDER BY s.name`,
    [id],
  );
  const k = await c.query<{ id: string; name: string; ende: string | null }>(
    `SELECT k.id, coalesce(pr.titel, 'Kampagne') AS name, to_char(k.ende, 'YYYY-MM-DD') AS ende
       FROM kampagnen k LEFT JOIN spielplan_produktionen pr ON pr.id = k.produktion_id
      WHERE $1 IN (k.quer_medium_id, k.hoch_medium_id) ORDER BY 2`,
    [id],
  );
  const folien = (n: number[]) => `${n.length === 1 ? 'Folie' : 'Folien'} ${n.join(', ')}`;
  return [
    ...p.rows.map((x) => ({
      art: 'playlist' as const,
      id: x.id,
      name: x.name,
      stelle: folien(x.positionen),
    })),
    ...s.rows.map((x) => ({
      art: 'seite' as const,
      id: x.id,
      name: x.name,
      stelle: `${x.zonen.length === 1 ? 'Zone' : 'Zonen'} ${x.zonen.join(', ')}`,
    })),
    ...k.rows.map((x) => ({
      art: 'kampagne' as const,
      id: x.id,
      name: x.name,
      stelle: x.ende ? `bis ${datumDe(x.ende)}` : 'bis zur letzten Vorstellung',
    })),
  ];
}

export interface DateiFakten {
  sha256: string;
  mime: string;
  groesse: number;
  breite: number | null;
  hoehe: number | null;
  dauer_ms: number | null;
  varianten: {
    art: 'quer' | 'hoch' | 'vorschau';
    breite: number | null;
    hoehe: number | null;
    groesse: number;
  }[];
  erstellt_von: string | null;
  nachweis: string | null;
  nutzbar_bis: string | null;
  kampagnen_ende: string[];
}

export async function dateiFakten(c: PoolClient, id: string): Promise<DateiFakten | null> {
  const { rows } = await c.query<
    Omit<DateiFakten, 'varianten' | 'kampagnen_ende' | 'groesse'> & { groesse: string }
  >(
    `SELECT d.sha256, d.mime, d.groesse::text, d.breite, d.hoehe, d.dauer_ms, u.anzeigename AS erstellt_von,
            m.nachweis, to_char(m.nutzbar_bis, 'YYYY-MM-DD') AS nutzbar_bis
       FROM medien m JOIN dateien d ON d.sha256 = m.original
       LEFT JOIN benutzer u ON u.id = m.erstellt_von
      WHERE m.id = $1`,
    [id],
  );
  const f = rows[0];
  if (!f) return null;
  const v = await c.query<{
    art: 'quer' | 'hoch' | 'vorschau';
    breite: number | null;
    hoehe: number | null;
    groesse: string;
  }>(
    `SELECT v.art, d.breite, d.hoehe, d.groesse::text FROM medien_varianten v
       JOIN dateien d ON d.sha256 = v.sha256 WHERE v.medium_id = $1
      ORDER BY array_position(ARRAY['quer', 'hoch', 'vorschau'], v.art)`,
    [id],
  );
  const k = await c.query<{ ende: string }>(
    `SELECT to_char(ende, 'YYYY-MM-DD') AS ende FROM kampagnen
      WHERE $1 IN (quer_medium_id, hoch_medium_id) AND ende IS NOT NULL`,
    [id],
  );
  return {
    ...f,
    groesse: Number(f.groesse),
    varianten: v.rows.map((x) => ({ ...x, groesse: Number(x.groesse) })),
    kampagnen_ende: k.rows.map((x) => x.ende),
  };
}

/** Share of the picture that falls away for a format (0…1) and on which sides. */
export function zuschnitt(
  breite: number,
  hoehe: number,
  format: 'quer' | 'hoch',
): { anteil: number; seiten: 'links und rechts' | 'oben und unten' | null } {
  const ziel = format === 'quer' ? 16 / 9 : 9 / 16;
  const r = breite / hoehe;
  if (Math.abs(r - ziel) < 0.01) return { anteil: 0, seiten: null };
  return r > ziel
    ? { anteil: 1 - ziel / r, seiten: 'links und rechts' }
    : { anteil: 1 - r / ziel, seiten: 'oben und unten' };
}

/** Hints on the detail page: strong crops, small originals, rights ending (heute: YYYY-MM-DD). */
export function medienHinweise(
  m: { art: 'bild' | 'video' },
  f: Pick<DateiFakten, 'breite' | 'hoehe' | 'nutzbar_bis' | 'kampagnen_ende'>,
  heute: string,
): string[] {
  const h: string[] = [];
  if (m.art === 'bild' && f.breite && f.hoehe) {
    for (const format of ['quer', 'hoch'] as const) {
      const z = zuschnitt(f.breite, f.hoehe, format);
      if (z.anteil >= 0.3) {
        h.push(
          `Im ${format === 'quer' ? 'Querformat' : 'Hochformat'} fällt ${Math.round(z.anteil * 100)} % des Bildes weg (${z.seiten}) – Fokuspunkt prüfen.`,
        );
      }
    }
    const lang = Math.max(f.breite, f.hoehe);
    if (lang < 1920) {
      h.push(
        `Das Original ist mit ${lang} Pixeln kleiner als ein Bildschirm (1920) und wird vergrößert – es kann unscharf wirken.`,
      );
    }
  }
  if (f.nutzbar_bis) {
    const tage = Math.round((Date.parse(f.nutzbar_bis) - Date.parse(heute)) / 864e5);
    if (tage < 0)
      h.push(
        `Nutzbar bis ${datumDe(f.nutzbar_bis)} ist vorbei – die Bildschirme zeigen das Medium nicht mehr.`,
      );
    else if (tage <= 14)
      h.push(
        `Nutzbar nur noch bis ${datumDe(f.nutzbar_bis)} (${tage === 0 ? 'heute' : `${tage} Tage`}).`,
      );
    for (const ende of f.kampagnen_ende) {
      if (ende > f.nutzbar_bis) {
        h.push(
          `Eine Kampagne läuft bis ${datumDe(ende)}, das Medium ist aber nur bis ${datumDe(f.nutzbar_bis)} nutzbar.`,
        );
      }
    }
  }
  return h;
}

export { medienKuerzel };

const ENDUNG: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
};

/** File name from the medium's name: letters, digits, space, dot, minus, underscore. */
export function dateiname(name: string, mime: string): string {
  const basis =
    name
      .replace(/[^\p{L}\p{N} ._-]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim() || 'medium';
  return `${basis.slice(0, 100)}.${ENDUNG[mime] ?? 'bin'}`;
}
