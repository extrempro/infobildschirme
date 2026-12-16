// Contents of an area (spec 7.1, 7.2, 9.1): media, playlists with slides, schedule entries.
// All functions run inside withContext with the content context (inhaltsKontext), so Row
// Level Security limits them to the areas the person edits.
import {
  ALLE_TAGE,
  sonderUeberschneiden,
  teilweiseInAbschaltzeit,
  ueberschneiden,
  type Abschaltzeit,
  type StandardEintrag,
  type Wochentag,
} from '@infobildschirme/schedule';
import { zuordnungSchema, type Zuordnung } from '@infobildschirme/manifest';
import type { PoolClient } from 'pg';
import { tageText } from '../inhalte-text.ts';
import { writeAudit } from './audit.ts';
import type { Handelnd } from './auth/einladungen.ts';
import {
  karteSchema,
  ZABBIX_NAMEN,
  type KarteEinstellungen,
  type ZabbixAnsicht,
  type VorlageArt,
  type VorlageEinstellungen,
  type ZabbixEinstellungen,
} from './vorlagen.ts';

/** Error with a message for the editors. */
export class InhaltFehler extends Error {}

export const BILD_DAUER_MS = 10_000;
export const DAUER_MIN_S = 3;
export const DAUER_MAX_S = 600;

export function medienKuerzel(nummer: number): string {
  return `M-${String(nummer).padStart(2, '0')}`;
}

export function playlistKuerzel(nummer: number): string {
  return `P-${String(nummer).padStart(2, '0')}`;
}

// ---------------------------------------------------------------- Medien

export type MedienStatus = 'neu' | 'in_arbeit' | 'fertig' | 'fehler';

export interface MediumZeile {
  id: string;
  nummer: number;
  name: string;
  art: 'bild' | 'video';
  status: MedienStatus;
  fehler: string | null;
  bereich_id: string;
  bereich: string;
  erstellt_am: Date;
  vorschau: boolean;
  hochformat: boolean;
  querformat: boolean;
  dauer_ms: number | null;
  verwendet: number;
}

const SELECT_MEDIUM = `
  SELECT m.id, m.nummer, m.name, m.art, m.status, m.fehler, m.bereich_id, b.name AS bereich,
         m.erstellt_am,
         EXISTS (SELECT 1 FROM medien_varianten v WHERE v.medium_id = m.id AND v.art = 'vorschau') AS vorschau,
         EXISTS (SELECT 1 FROM medien_varianten v WHERE v.medium_id = m.id AND v.art = 'hoch') AS hochformat,
         EXISTS (SELECT 1 FROM medien_varianten v WHERE v.medium_id = m.id AND v.art = 'quer') AS querformat,
         (SELECT d.dauer_ms FROM medien_varianten v JOIN dateien d ON d.sha256 = v.sha256
           WHERE v.medium_id = m.id AND v.art IN ('quer', 'hoch') LIMIT 1) AS dauer_ms,
         (SELECT count(*)::int FROM folien f WHERE f.medium_id = m.id) AS verwendet
    FROM medien m JOIN bereiche b ON b.id = m.bereich_id`;

export async function listMedien(c: PoolClient): Promise<MediumZeile[]> {
  const r = await c.query<MediumZeile>(
    `${SELECT_MEDIUM} ORDER BY m.erstellt_am DESC, m.nummer DESC`,
  );
  return r.rows;
}

export interface MediumDetail extends MediumZeile {
  fokus_x: number;
  fokus_y: number;
  original_breite: number | null;
  original_hoehe: number | null;
  varianten: { art: 'quer' | 'hoch' | 'vorschau'; breite: number | null; hoehe: number | null }[];
  playlists: { id: string; name: string }[];
}

export async function getMedium(c: PoolClient, id: string): Promise<MediumDetail | null> {
  const r = await c.query<MediumZeile & { fokus_x: number; fokus_y: number }>(
    `${SELECT_MEDIUM.replace('m.erstellt_am,', 'm.erstellt_am, m.fokus_x, m.fokus_y,')} WHERE m.id = $1`,
    [id],
  );
  const m = r.rows[0];
  if (!m) return null;
  const v = await c.query<MediumDetail['varianten'][number]>(
    `SELECT v.art, d.breite, d.hoehe FROM medien_varianten v JOIN dateien d ON d.sha256 = v.sha256
      WHERE v.medium_id = $1 ORDER BY v.art`,
    [id],
  );
  const o = await c.query<{ breite: number | null; hoehe: number | null }>(
    `SELECT d.breite, d.hoehe FROM medien m JOIN dateien d ON d.sha256 = m.original WHERE m.id = $1`,
    [id],
  );
  const p = await c.query<{ id: string; name: string }>(
    `SELECT DISTINCT p.id, p.name FROM folien f
       JOIN playlist_folien pf ON pf.folie_id = f.id JOIN playlists p ON p.id = pf.playlist_id
      WHERE f.medium_id = $1 ORDER BY p.name`,
    [id],
  );
  return {
    ...m,
    original_breite: o.rows[0]?.breite ?? null,
    original_hoehe: o.rows[0]?.hoehe ?? null,
    varianten: v.rows,
    playlists: p.rows,
  };
}

/** sha256 of a variant (or the preview), for delivery to the browser. */
export async function variantenDatei(
  c: PoolClient,
  id: string,
  art: 'quer' | 'hoch' | 'vorschau',
): Promise<{ sha256: string; mime: string; groesse: number } | null> {
  const r = await c.query<{ sha256: string; mime: string; groesse: string }>(
    `SELECT d.sha256, d.mime, d.groesse::text FROM medien m
       JOIN medien_varianten v ON v.medium_id = m.id AND v.art = $2
       JOIN dateien d ON d.sha256 = v.sha256
      WHERE m.id = $1`,
    [id, art],
  );
  const z = r.rows[0];
  return z ? { sha256: z.sha256, mime: z.mime, groesse: Number(z.groesse) } : null;
}

const FUNKTION_NAME: Record<string, string> = {
  seiten: 'Seiten',
  wegweiser: 'Wegweiser',
  kampagnen: 'Kampagnen',
  fokus: '„Produktion im Fokus“',
  auswahl: '„Produktionen im Fokus (automatisch)“',
  monat: 'den Monatsspielplan',
  hinweise: 'Hinweise',
};

/** Refuses a function that is switched off for the area (Verwaltung › Bereiche). */
export async function funktionPruefen(c: PoolClient, bereichId: string, f: string): Promise<void> {
  const r = await c.query<{ name: string; funktionen: string[] }>(
    'SELECT name, funktionen FROM bereiche WHERE id = $1',
    [bereichId],
  );
  const b = r.rows[0];
  if (!b) throw new InhaltFehler('Diesen Bereich gibt es nicht.');
  if (!b.funktionen.includes(f)) {
    throw new InhaltFehler(
      `Im Bereich „${b.name}“ gibt es ${FUNKTION_NAME[f] ?? f} nicht. Die IT schaltet das unter Verwaltung › Bereiche ein.`,
    );
  }
}

export function namePruefen(name: string, max: number): string {
  const n = name.trim().replace(/\s+/g, ' ');
  if (n.length === 0) throw new InhaltFehler('Gib einen Namen ein.');
  if (n.length > max) throw new InhaltFehler(`Der Name darf höchstens ${max} Zeichen haben.`);
  return n;
}

/**
 * Medium of the area with the same original file (spec 7.1: no duplicates). Only media the
 * person sees (RLS); the same file in another area is not a duplicate there.
 */
export async function vorhandenesMedium(
  c: PoolClient,
  bereichId: string,
  sha256: string,
): Promise<{ id: string; name: string } | null> {
  const r = await c.query<{ id: string; name: string }>(
    `SELECT id, name FROM medien WHERE bereich_id = $1 AND original = $2
      ORDER BY erstellt_am LIMIT 1`,
    [bereichId, sha256],
  );
  return r.rows[0] ?? null;
}

export async function createMedium(
  c: PoolClient,
  e: {
    bereichId: string;
    name: string;
    art: 'bild' | 'video';
    datei: { sha256: string; mime: string; groesse: number };
  },
  von: Handelnd,
  ip: string | null,
): Promise<{ id: string; nummer: number }> {
  const name = namePruefen(e.name, 120);
  await c.query(
    `INSERT INTO dateien (sha256, mime, groesse) VALUES ($1, $2, $3) ON CONFLICT (sha256) DO NOTHING`,
    [e.datei.sha256, e.datei.mime, e.datei.groesse],
  );
  const r = await c.query<{ id: string; nummer: number }>(
    `INSERT INTO medien (bereich_id, name, art, original, erstellt_von)
     VALUES ($1, $2, $3, $4, $5) RETURNING id, nummer`,
    [e.bereichId, name, e.art, e.datei.sha256, von.id],
  );
  const m = r.rows[0]!;
  await writeAudit(c, {
    benutzer: von,
    bereichId: e.bereichId,
    modul: 'inhalte',
    aktion: 'medium_hochgeladen',
    objekt: medienKuerzel(m.nummer),
    ergebnis: 'ok',
    details: { name, art: e.art, groesse: e.datei.groesse },
    ip,
  });
  return m;
}

async function mediumZeile(c: PoolClient, id: string) {
  const r = await c.query<{ nummer: number; name: string; art: string; bereich_id: string }>(
    'SELECT nummer, name, art, bereich_id FROM medien WHERE id = $1',
    [id],
  );
  const m = r.rows[0];
  if (!m) throw new InhaltFehler('Dieses Medium gibt es nicht mehr.');
  return m;
}

export async function updateMedium(
  c: PoolClient,
  id: string,
  e: {
    name: string;
    fokus?: { x: number; y: number };
    /** credit and „usable until“ (YYYY-MM-DD); undefined = unchanged. */
    nachweis?: string | null;
    nutzbarBis?: string | null;
  },
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const m = await mediumZeile(c, id);
  const name = namePruefen(e.name, 120);
  const nachweis = e.nachweis?.trim().replace(/\s+/g, ' ') || null;
  if (nachweis && nachweis.length > 200) {
    throw new InhaltFehler('Der Bildnachweis darf höchstens 200 Zeichen haben.');
  }
  if (e.nutzbarBis && !/^\d{4}-\d{2}-\d{2}$/.test(e.nutzbarBis)) {
    throw new InhaltFehler('Gib ein Datum ein, bis zu dem das Medium genutzt werden darf.');
  }
  const angaben = e.nachweis !== undefined || e.nutzbarBis !== undefined;
  const fokus = m.art === 'bild' ? e.fokus : undefined;
  if (fokus && ![fokus.x, fokus.y].every((v) => Number.isFinite(v) && v >= 0 && v <= 1)) {
    throw new InhaltFehler('Der Fokuspunkt muss zwischen 0 und 100 % liegen.');
  }
  // A new focal point needs new crops: back to „neu“, the worker recomputes.
  await c.query(
    `UPDATE medien SET name = $2, geaendert_am = now(),
            fokus_x = coalesce($3, fokus_x), fokus_y = coalesce($4, fokus_y),
            status = CASE WHEN $3::real IS NOT NULL
                           AND ($3::real <> fokus_x OR $4::real <> fokus_y)
                           AND status <> 'fehler' THEN 'neu' ELSE status END
      WHERE id = $1`,
    [id, name, fokus?.x ?? null, fokus?.y ?? null],
  );
  if (angaben) {
    await c.query('UPDATE medien SET nachweis = $2, nutzbar_bis = $3::date WHERE id = $1', [
      id,
      nachweis,
      e.nutzbarBis || null,
    ]);
  }
  await writeAudit(c, {
    benutzer: von,
    bereichId: m.bereich_id,
    modul: 'inhalte',
    aktion: 'medium_geaendert',
    objekt: medienKuerzel(m.nummer),
    ergebnis: 'ok',
    details: {
      name,
      ...(fokus ? { fokus } : {}),
      ...(angaben ? { nachweis, nutzbar_bis: e.nutzbarBis || null } : {}),
    },
    ip,
  });
}

/**
 * Replaces the file of a medium: same kind only, usages stay; the worker makes
 * new versions (status „neu“), the focal point goes back to the middle.
 */
export async function mediumErsetzen(
  c: PoolClient,
  id: string,
  datei: { sha256: string; mime: string; groesse: number; art: 'bild' | 'video' },
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const m = await mediumZeile(c, id);
  if (m.art !== datei.art) {
    throw new InhaltFehler(
      m.art === 'bild'
        ? 'Ein Bild lässt sich nur durch ein Bild ersetzen.'
        : 'Ein Video lässt sich nur durch ein Video ersetzen.',
    );
  }
  const r = await c.query<{ original: string }>('SELECT original FROM medien WHERE id = $1', [id]);
  if (r.rows[0]?.original === datei.sha256) {
    throw new InhaltFehler('Das ist dieselbe Datei wie bisher.');
  }
  await c.query(
    `INSERT INTO dateien (sha256, mime, groesse) VALUES ($1, $2, $3) ON CONFLICT (sha256) DO NOTHING`,
    [datei.sha256, datei.mime, datei.groesse],
  );
  await c.query(
    `UPDATE medien SET original = $2, status = 'neu', fehler = NULL, fokus_x = 0.5, fokus_y = 0.5,
            geaendert_am = now()
      WHERE id = $1`,
    [id, datei.sha256],
  );
  await writeAudit(c, {
    benutzer: von,
    bereichId: m.bereich_id,
    modul: 'inhalte',
    aktion: 'medium_ersetzt',
    objekt: medienKuerzel(m.nummer),
    ergebnis: 'ok',
    details: { name: m.name, groesse: datei.groesse },
    ip,
  });
}

/** Original file of a medium (download for the editors). */
export async function originalDatei(
  c: PoolClient,
  id: string,
): Promise<{ sha256: string; mime: string; groesse: number; name: string } | null> {
  const r = await c.query<{ sha256: string; mime: string; groesse: string; name: string }>(
    `SELECT d.sha256, d.mime, d.groesse::text, m.name FROM medien m
       JOIN dateien d ON d.sha256 = m.original WHERE m.id = $1`,
    [id],
  );
  const z = r.rows[0];
  return z ? { ...z, groesse: Number(z.groesse) } : null;
}

export async function deleteMedium(
  c: PoolClient,
  id: string,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const m = await mediumZeile(c, id);
  const p = await c.query<{ name: string }>(
    `SELECT DISTINCT p.name FROM folien f
       JOIN playlist_folien pf ON pf.folie_id = f.id JOIN playlists p ON p.id = pf.playlist_id
      WHERE f.medium_id = $1 ORDER BY p.name`,
    [id],
  );
  if (p.rows.length > 0) {
    const namen = p.rows.map((r) => `„${r.name}“`).join(', ');
    throw new InhaltFehler(
      `Das Medium wird in ${namen} verwendet. Nimm es zuerst aus der Playlist.`,
    );
  }
  const s = await c.query<{ name: string }>(
    `SELECT s.name FROM seiten s
      WHERE EXISTS (SELECT 1 FROM jsonb_array_elements(s.zonen) z
                     WHERE z ->> 'art' = 'medium' AND z ->> 'medium' = $1)
      ORDER BY s.name`,
    [id],
  );
  if (s.rows.length > 0) {
    const namen = s.rows.map((r) => `„${r.name}“`).join(', ');
    throw new InhaltFehler(`Das Medium steht auf der Seite ${namen}. Ersetze es dort zuerst.`);
  }
  const k = await c.query(
    'SELECT 1 FROM kampagnen WHERE $1 IN (quer_medium_id, hoch_medium_id) LIMIT 1',
    [id],
  );
  if (k.rowCount) {
    throw new InhaltFehler('Das Medium gehört zu einer Kampagne. Wähle dort zuerst ein anderes.');
  }
  await c.query('DELETE FROM folien WHERE medium_id = $1', [id]);
  await c.query('DELETE FROM medien WHERE id = $1', [id]);
  await writeAudit(c, {
    benutzer: von,
    bereichId: m.bereich_id,
    modul: 'inhalte',
    aktion: 'medium_geloescht',
    objekt: medienKuerzel(m.nummer),
    ergebnis: 'ok',
    details: { name: m.name },
    ip,
  });
}

// ---------------------------------------------------------------- Playlists

export type Ausrichtung = 'quer' | 'hoch' | 'beides';
export const AUSRICHTUNGEN: Ausrichtung[] = ['quer', 'hoch', 'beides'];
export const AUSRICHTUNG_TEXT: Record<Ausrichtung, string> = {
  quer: 'Querformat',
  hoch: 'Hochformat',
  beides: 'Quer- und Hochformat',
};

export interface PlaylistZeile {
  id: string;
  nummer: number;
  name: string;
  ausrichtung: Ausrichtung;
  bereich_id: string;
  bereich: string;
  folien: number;
  dauer_ms: number;
  zuweisungen: number;
  /** Foot strip under all slides and whether the update asks to check it. */
  fussleiste_id: string | null;
}

const SELECT_PLAYLIST = `
  SELECT p.id, p.nummer, p.name, p.ausrichtung, p.bereich_id, b.name AS bereich,
         p.fussleiste_id,
         (SELECT count(*)::int FROM playlist_folien pf WHERE pf.playlist_id = p.id) AS folien,
         (SELECT coalesce(sum(coalesce(f.dauer_ms, (SELECT s.dauer_ms FROM seiten s WHERE s.id = f.seite_id), (
                   SELECT d.dauer_ms FROM medien_varianten v JOIN dateien d ON d.sha256 = v.sha256
                    WHERE v.medium_id = f.medium_id AND v.art IN ('quer', 'hoch') LIMIT 1), 0)), 0)::int
            FROM playlist_folien pf JOIN folien f ON f.id = pf.folie_id
           WHERE pf.playlist_id = p.id) AS dauer_ms,
         (SELECT count(*)::int FROM zeitplan_eintraege z WHERE z.playlist_id = p.id) AS zuweisungen
    FROM playlists p JOIN bereiche b ON b.id = p.bereich_id`;

export async function listPlaylists(c: PoolClient): Promise<PlaylistZeile[]> {
  const r = await c.query<PlaylistZeile>(`${SELECT_PLAYLIST} ORDER BY p.name`);
  return r.rows;
}

export interface FolieZeile {
  id: string;
  position: number;
  art: 'bild' | 'video' | 'vorlage' | 'seite';
  dauer_ms: number | null;
  /** Slide „Seite“: the page, its grid and number. */
  seite_id: string | null;
  seite: string | null;
  seite_nummer: number | null;
  seite_raster: string | null;
  /** null for template slides */
  medium_id: string | null;
  medium_nummer: number | null;
  medium: string | null;
  status: MedienStatus | null;
  vorschau: boolean;
  hochformat: boolean;
  querformat: boolean;
  video_dauer_ms: number | null;
  vorlage: 'fokus' | 'heute' | 'auswahl' | 'monat' | 'zabbix' | null;
  einstellungen: Record<string, unknown>;
  /** Template "Zabbix": name of the data source. */
  datenquelle: string | null;
  /** Template "Fokus": title of the production; null = no longer in the API. */
  produktion: string | null;
  /** Template "Fokus": upcoming performances of the production. */
  produktion_termine: number;
  /** Template "Fokus": an image of the API is ready. */
  produktion_bild: boolean;
  /** Template "Fokus": since when the production has no dates (removed after a while). */
  ohne_termine_seit: Date | null;
}

export interface PlaylistDetail extends PlaylistZeile {
  folienliste: FolieZeile[];
  eintraege: (EintragZeile & { gruppe: string })[];
}

export async function getPlaylist(c: PoolClient, id: string): Promise<PlaylistDetail | null> {
  const r = await c.query<PlaylistZeile>(`${SELECT_PLAYLIST} WHERE p.id = $1`, [id]);
  const p = r.rows[0];
  if (!p) return null;
  const f = await c.query<FolieZeile>(
    `SELECT f.id, pf.position, f.art, coalesce(f.dauer_ms, se.dauer_ms) AS dauer_ms,
            se.id AS seite_id, se.name AS seite, se.nummer AS seite_nummer, se.raster AS seite_raster,
            m.id AS medium_id, m.nummer AS medium_nummer,
            m.name AS medium, m.status, f.vorlage, f.einstellungen, f.ohne_termine_seit,
            EXISTS (SELECT 1 FROM medien_varianten v WHERE v.medium_id = m.id AND v.art = 'vorschau') AS vorschau,
            (f.art IN ('vorlage', 'seite') OR EXISTS (SELECT 1 FROM medien_varianten v WHERE v.medium_id = m.id AND v.art = 'hoch')) AS hochformat,
            (f.art IN ('vorlage', 'seite') OR EXISTS (SELECT 1 FROM medien_varianten v WHERE v.medium_id = m.id AND v.art = 'quer')) AS querformat,
            (SELECT d.dauer_ms FROM medien_varianten v JOIN dateien d ON d.sha256 = v.sha256
              WHERE v.medium_id = m.id AND v.art IN ('quer', 'hoch') LIMIT 1) AS video_dauer_ms,
            sp.titel AS produktion,
            (SELECT count(*)::int FROM spielplan_termine t
              WHERE t.produktion_id = sp.id AND t.beginn > now()) AS produktion_termine,
            EXISTS (SELECT 1 FROM spielplan_bilder b
                     WHERE b.produktion_id = sp.id AND b.status = 'ok') AS produktion_bild,
            dq.name AS datenquelle
       FROM playlist_folien pf JOIN folien f ON f.id = pf.folie_id
       LEFT JOIN medien m ON m.id = f.medium_id
       LEFT JOIN datenquellen dq ON dq.id = f.datenquelle_id
       LEFT JOIN seiten se ON se.id = f.seite_id
       LEFT JOIN spielplan_produktionen sp
              ON f.vorlage = 'fokus' AND sp.aktiv AND sp.id::text = f.einstellungen ->> 'produktion'
      WHERE pf.playlist_id = $1 ORDER BY pf.position`,
    [id],
  );
  const e = await c.query<PlaylistDetail['eintraege'][number]>(
    `SELECT ${EINTRAG_SPALTEN}, g.name AS gruppe
       FROM zeitplan_eintraege z JOIN gruppen g ON g.id = z.gruppe_id
       JOIN playlists p ON p.id = z.playlist_id
      WHERE z.playlist_id = $1
        AND (z.datum IS NULL OR z.datum >= (now() AT TIME ZONE 'Europe/Berlin')::date)
      ORDER BY g.name, z.art, z.datum NULLS FIRST, z.von NULLS FIRST`,
    [id],
  );
  return { ...p, folienliste: f.rows, eintraege: e.rows };
}

async function playlistZeile(c: PoolClient, id: string) {
  const r = await c.query<{
    nummer: number;
    name: string;
    bereich_id: string;
    fussleiste_id: string | null;
  }>('SELECT nummer, name, bereich_id, fussleiste_id FROM playlists WHERE id = $1', [id]);
  const p = r.rows[0];
  if (!p) throw new InhaltFehler('Diese Playlist gibt es nicht mehr.');
  return p;
}

function eindeutig(err: unknown): boolean {
  return (err as { code?: string }).code === '23505';
}

/**
 * New playlist, empty or as a copy of the slides of another playlist of the same area
 * (assistant, spec 7.2). Slides are copied, so later changes do not affect the original.
 */
export async function createPlaylist(
  c: PoolClient,
  e: { bereichId: string; name: string; ausrichtung: Ausrichtung; kopieVon?: string | null },
  von: Handelnd,
  ip: string | null,
): Promise<{ id: string }> {
  const name = namePruefen(e.name, 80);
  if (!AUSRICHTUNGEN.includes(e.ausrichtung)) throw new InhaltFehler('Wähle eine Ausrichtung.');
  let quelle: { id: string; nummer: number; fussleiste: string | null } | null = null;
  if (e.kopieVon) {
    const q = await playlistZeile(c, e.kopieVon);
    if (q.bereich_id !== e.bereichId) {
      throw new InhaltFehler('Die Playlist zum Kopieren gehört zu einem anderen Bereich.');
    }
    quelle = { id: e.kopieVon, nummer: q.nummer, fussleiste: q.fussleiste_id };
  }
  try {
    await c.query('SAVEPOINT playlist_neu');
    const r = await c.query<{ id: string; nummer: number }>(
      `INSERT INTO playlists (bereich_id, name, ausrichtung, erstellt_von, fussleiste_id)
       VALUES ($1, $2, $3, $4, $5) RETURNING id, nummer`,
      [e.bereichId, name, e.ausrichtung, von.id, quelle?.fussleiste ?? null],
    );
    const p = r.rows[0]!;
    if (quelle) {
      const folien = await c.query<{
        art: string;
        medium_id: string | null;
        dauer_ms: number | null;
        vorlage: string | null;
        einstellungen: unknown;
        seite_id: string | null;
        position: number;
      }>(
        `SELECT f.art, f.medium_id, f.dauer_ms, f.vorlage, f.einstellungen, f.seite_id, pf.position
           FROM playlist_folien pf JOIN folien f ON f.id = pf.folie_id
          WHERE pf.playlist_id = $1 ORDER BY pf.position`,
        [quelle.id],
      );
      for (const f of folien.rows) {
        const neu = await c.query<{ id: string }>(
          `INSERT INTO folien (bereich_id, art, medium_id, dauer_ms, vorlage, einstellungen, seite_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
          [
            e.bereichId,
            f.art,
            f.medium_id,
            f.dauer_ms,
            f.vorlage,
            JSON.stringify(f.einstellungen),
            f.seite_id,
          ],
        );
        await c.query(
          `INSERT INTO playlist_folien (playlist_id, folie_id, bereich_id, position)
           VALUES ($1, $2, $3, $4)`,
          [p.id, neu.rows[0]!.id, e.bereichId, f.position],
        );
      }
    }
    await writeAudit(c, {
      benutzer: von,
      bereichId: e.bereichId,
      modul: 'inhalte',
      aktion: 'playlist_angelegt',
      objekt: playlistKuerzel(p.nummer),
      ergebnis: 'ok',
      details: {
        name,
        ausrichtung: e.ausrichtung,
        ...(quelle ? { kopie_von: playlistKuerzel(quelle.nummer) } : {}),
      },
      ip,
    });
    return { id: p.id };
  } catch (err) {
    if (eindeutig(err)) {
      await c.query('ROLLBACK TO SAVEPOINT playlist_neu');
      throw new InhaltFehler(`Eine Playlist „${name}“ gibt es in diesem Bereich schon.`);
    }
    throw err;
  }
}

export async function updatePlaylist(
  c: PoolClient,
  id: string,
  e: { name: string; ausrichtung: Ausrichtung },
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const p = await playlistZeile(c, id);
  const name = namePruefen(e.name, 80);
  if (!AUSRICHTUNGEN.includes(e.ausrichtung)) throw new InhaltFehler('Wähle eine Ausrichtung.');
  try {
    await c.query('SAVEPOINT playlist_aendern');
    await c.query(
      `UPDATE playlists SET name = $2, ausrichtung = $3, geaendert_am = now() WHERE id = $1`,
      [id, name, e.ausrichtung],
    );
  } catch (err) {
    if (eindeutig(err)) {
      await c.query('ROLLBACK TO SAVEPOINT playlist_aendern');
      throw new InhaltFehler(`Eine Playlist „${name}“ gibt es in diesem Bereich schon.`);
    }
    throw err;
  }
  await writeAudit(c, {
    benutzer: von,
    bereichId: p.bereich_id,
    modul: 'inhalte',
    aktion: 'playlist_geaendert',
    objekt: playlistKuerzel(p.nummer),
    ergebnis: 'ok',
    details: {
      vorher: { name: p.name },
      nachher: { name, ausrichtung: e.ausrichtung },
    },
    ip,
  });
}

export async function deletePlaylist(
  c: PoolClient,
  id: string,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const p = await playlistZeile(c, id);
  const z = await c.query<{ gruppe: string }>(
    `SELECT DISTINCT g.name AS gruppe FROM zeitplan_eintraege z JOIN gruppen g ON g.id = z.gruppe_id
      WHERE z.playlist_id = $1 ORDER BY g.name`,
    [id],
  );
  if (z.rows.length > 0) {
    const namen = z.rows.map((r) => `„${r.gruppe}“`).join(', ');
    throw new InhaltFehler(
      `Die Playlist ist ${namen} zugewiesen. Beende zuerst die Einträge im Zeitplan.`,
    );
  }
  await c.query(
    'DELETE FROM folien WHERE id IN (SELECT folie_id FROM playlist_folien WHERE playlist_id = $1)',
    [id],
  );
  await c.query('DELETE FROM playlists WHERE id = $1', [id]);
  await writeAudit(c, {
    benutzer: von,
    bereichId: p.bereich_id,
    modul: 'inhalte',
    aktion: 'playlist_geloescht',
    objekt: playlistKuerzel(p.nummer),
    ergebnis: 'ok',
    details: { name: p.name },
    ip,
  });
}

/** Adds a medium as a new slide at the end. */
export async function addFolie(
  c: PoolClient,
  playlistId: string,
  mediumId: string,
  von: Handelnd,
  ip: string | null,
): Promise<{ id: string }> {
  const p = await playlistZeile(c, playlistId);
  const m = await mediumZeile(c, mediumId);
  if (m.bereich_id !== p.bereich_id) {
    throw new InhaltFehler('Das Medium gehört zu einem anderen Bereich als die Playlist.');
  }
  const f = await c.query<{ id: string }>(
    'INSERT INTO folien (bereich_id, art, medium_id, dauer_ms) VALUES ($1, $2, $3, $4) RETURNING id',
    [p.bereich_id, m.art, mediumId, m.art === 'bild' ? BILD_DAUER_MS : null],
  );
  await c.query(
    `INSERT INTO playlist_folien (playlist_id, folie_id, bereich_id, position)
     SELECT $1, $2, $3, coalesce(max(position) + 1, 0) FROM playlist_folien WHERE playlist_id = $1`,
    [playlistId, f.rows[0]!.id, p.bereich_id],
  );
  await c.query('UPDATE playlists SET geaendert_am = now() WHERE id = $1', [playlistId]);
  await writeAudit(c, {
    benutzer: von,
    bereichId: p.bereich_id,
    modul: 'inhalte',
    aktion: 'folie_hinzugefuegt',
    objekt: playlistKuerzel(p.nummer),
    ergebnis: 'ok',
    details: { medium: medienKuerzel(m.nummer) },
    ip,
  });
  return { id: f.rows[0]!.id };
}

/** Moves a slide one place up or down (arrow buttons, spec 7.2). */
export const VORLAGE_DAUER_MS = 12_000;

/** Adds a template slide (spec 7.4) at the end; settings checked by `vorlageEinstellungen`. */
export async function addVorlage(
  c: PoolClient,
  playlistId: string,
  e: VorlageEinstellungen,
  von: Handelnd,
  ip: string | null,
): Promise<{ id: string }> {
  const p = await playlistZeile(c, playlistId);
  if (e.vorlage === 'zabbix') await quellePruefen(c, p.bereich_id, e);
  else await funktionPruefen(c, p.bereich_id, e.vorlage);
  await produktionPruefen(c, e);
  const f = await c.query<{ id: string }>(
    `INSERT INTO folien (bereich_id, art, vorlage, einstellungen, dauer_ms, datenquelle_id)
     VALUES ($1, 'vorlage', $2, $3, $4, $5) RETURNING id`,
    [
      p.bereich_id,
      e.vorlage,
      JSON.stringify(einstellungenOhneArt(e)),
      VORLAGE_DAUER_MS,
      e.vorlage === 'zabbix' ? e.quelle : null,
    ],
  );
  await c.query(
    `INSERT INTO playlist_folien (playlist_id, folie_id, bereich_id, position)
     SELECT $1, $2, $3, coalesce(max(position) + 1, 0) FROM playlist_folien WHERE playlist_id = $1`,
    [playlistId, f.rows[0]!.id, p.bereich_id],
  );
  await c.query('UPDATE playlists SET geaendert_am = now() WHERE id = $1', [playlistId]);
  await writeAudit(c, {
    benutzer: von,
    bereichId: p.bereich_id,
    modul: 'inhalte',
    aktion: 'folie_hinzugefuegt',
    objekt: playlistKuerzel(p.nummer),
    ergebnis: 'ok',
    details: { vorlage: e.vorlage },
    ip,
  });
  return { id: f.rows[0]!.id };
}

/** Changes the settings of a template slide; the kind of template stays. */
export async function updateVorlage(
  c: PoolClient,
  playlistId: string,
  folieId: string,
  e: VorlageEinstellungen,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const p = await playlistZeile(c, playlistId);
  if (e.vorlage === 'zabbix') await quellePruefen(c, p.bereich_id, e);
  await produktionPruefen(c, e);
  const r = await c.query(
    `UPDATE folien SET einstellungen = $3, datenquelle_id = $5
      WHERE id = $2 AND art = 'vorlage' AND vorlage = $4
        AND id IN (SELECT folie_id FROM playlist_folien WHERE playlist_id = $1)`,
    [
      playlistId,
      folieId,
      JSON.stringify(einstellungenOhneArt(e)),
      e.vorlage,
      e.vorlage === 'zabbix' ? e.quelle : null,
    ],
  );
  if (r.rowCount === 0) throw new InhaltFehler('Diese Folie gibt es nicht mehr.');
  await c.query('UPDATE playlists SET geaendert_am = now() WHERE id = $1', [playlistId]);
  await writeAudit(c, {
    benutzer: von,
    bereichId: p.bereich_id,
    modul: 'inhalte',
    aktion: 'folie_geaendert',
    objekt: playlistKuerzel(p.nummer),
    ergebnis: 'ok',
    details: { vorlage: e.vorlage },
    ip,
  });
}

/** One template slide of a playlist, for the edit page. */
export async function getVorlage(
  c: PoolClient,
  playlistId: string,
  folieId: string,
): Promise<{ vorlage: VorlageArt | 'zabbix'; einstellungen: Record<string, unknown> } | null> {
  const r = await c.query<{
    vorlage: VorlageArt | 'zabbix';
    einstellungen: Record<string, unknown>;
  }>(
    `SELECT f.vorlage, f.einstellungen FROM folien f
       JOIN playlist_folien pf ON pf.folie_id = f.id AND pf.playlist_id = $1
      WHERE f.id = $2 AND f.art = 'vorlage'`,
    [playlistId, folieId],
  );
  return r.rows[0] ?? null;
}

function einstellungenOhneArt(e: VorlageEinstellungen): Record<string, unknown> {
  const rest: Record<string, unknown> = { ...e };
  delete rest.vorlage;
  // the source of a Zabbix slide is a column (foreign key), not a setting
  delete rest.quelle;
  return rest;
}

/**
 * A Zabbix slide takes only a Zabbix source of the playlist's area, a „Statistik“ only items of
 * its catalog.
 */
async function quellePruefen(
  c: PoolClient,
  bereichId: string,
  e: ZabbixEinstellungen,
): Promise<void> {
  const r = await c.query(
    `SELECT 1 FROM datenquellen WHERE id = $1 AND bereich_id = $2 AND art = 'zabbix'`,
    [e.quelle, bereichId],
  );
  if (r.rowCount === 0) {
    throw new InhaltFehler('Diese Datenquelle gibt es in diesem Bereich nicht. Wähle eine andere.');
  }
  if (e.ansicht === 'statistik') {
    const n = await c.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM datenquellen_items
        WHERE datenquelle_id = $1 AND itemid = ANY ($2::text[])`,
      [e.quelle, e.items],
    );
    if (n.rows[0]!.n !== e.items.length) {
      throw new InhaltFehler('Einen der Werte gibt es in Zabbix nicht mehr. Wähle ihn neu.');
    }
    // new values: wake the worker so the series are there in seconds, not at the next minute
    await c.query('SELECT datenquelle_abruf_anfordern()');
  }
  if (e.ansicht === 'gruppen' || e.ansicht === 'engpaesse' || e.ansicht === 'netz') {
    if (e.gruppen.length > 0) {
      const n = await c.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM datenquellen_gruppen
          WHERE datenquelle_id = $1 AND groupid = ANY ($2::text[])`,
        [e.quelle, e.gruppen],
      );
      if (n.rows[0]!.n !== e.gruppen.length) {
        throw new InhaltFehler(
          'Eine der Host-Gruppen gibt es in Zabbix nicht mehr. Wähle sie neu.',
        );
      }
    }
    await c.query('SELECT datenquelle_abruf_anfordern()');
  }
  if (
    e.ansicht === 'wan' ||
    e.ansicht === 'firewalls' ||
    e.ansicht === 'wlan' ||
    e.ansicht === 'standorte'
  ) {
    // the network data comes with the next fetch
    await c.query('SELECT datenquelle_abruf_anfordern()');
  }
  if (e.ansicht === 'karte') {
    // the background: an image of the same area with the version of the map's format
    if (e.karte.hintergrund) {
      const b = await c.query(
        `SELECT 1 FROM medien m JOIN medien_varianten v ON v.medium_id = m.id AND v.art = $3
          WHERE m.id = $1 AND m.bereich_id = $2 AND m.art = 'bild' AND m.status = 'fertig'`,
        [e.karte.hintergrund, bereichId, e.karte.format],
      );
      if (b.rowCount === 0) {
        throw new InhaltFehler(
          `Dieses Bild gibt es nicht im Format „${e.karte.format === 'quer' ? 'Quer' : 'Hoch'}“. Wähle ein anderes.`,
        );
      }
    }
    // the state per host comes with the next fetch
    await c.query('SELECT datenquelle_abruf_anfordern()');
  }
}

/** One Zabbix slide of a playlist, for its page. */
export async function getZabbixFolie(
  c: PoolClient,
  playlistId: string,
  folieId: string,
): Promise<{
  quelle: string;
  titel: string;
  ansicht: ZabbixAnsicht;
  items: string[];
  zeitraum: string;
  karte: KarteEinstellungen | null;
  gruppen: string[];
  zuordnung: Zuordnung[];
} | null> {
  const r = await c.query<{
    quelle: string;
    titel: string | null;
    ansicht: string | null;
    items: string[] | null;
    zeitraum: string | null;
    karte: unknown;
    gruppen: string[] | null;
    zuordnung: unknown;
  }>(
    `SELECT f.datenquelle_id AS quelle, f.einstellungen ->> 'titel' AS titel,
            f.einstellungen ->> 'ansicht' AS ansicht, f.einstellungen -> 'karte' AS karte,
            ARRAY(SELECT jsonb_array_elements_text(coalesce(f.einstellungen -> 'items', '[]'::jsonb))) AS items,
            f.einstellungen ->> 'zeitraum' AS zeitraum,
            ARRAY(SELECT jsonb_array_elements_text(coalesce(f.einstellungen -> 'gruppen', '[]'::jsonb))) AS gruppen,
            f.einstellungen -> 'zuordnung' AS zuordnung
       FROM folien f
       JOIN playlist_folien pf ON pf.folie_id = f.id AND pf.playlist_id = $1
      WHERE f.id = $2 AND f.art = 'vorlage' AND f.vorlage = 'zabbix'`,
    [playlistId, folieId],
  );
  const z = r.rows[0];
  return z
    ? {
        quelle: z.quelle,
        titel: z.titel ?? '',
        ansicht:
          z.ansicht && z.ansicht in ZABBIX_NAMEN ? (z.ansicht as ZabbixAnsicht) : 'uebersicht',
        items: z.items ?? [],
        zeitraum: z.zeitraum ?? '24h',
        karte: z.ansicht === 'karte' ? (karteSchema.safeParse(z.karte).data ?? null) : null,
        gruppen: z.gruppen ?? [],
        zuordnung: Array.isArray(z.zuordnung)
          ? z.zuordnung.flatMap((x) => zuordnungSchema.safeParse(x).data ?? [])
          : [],
      }
    : null;
}

async function produktionPruefen(c: PoolClient, e: VorlageEinstellungen): Promise<void> {
  if (e.vorlage !== 'fokus') return;
  const r = await c.query('SELECT 1 FROM spielplan_produktionen WHERE id = $1 AND aktiv', [
    e.produktion,
  ]);
  if (r.rowCount === 0) {
    throw new InhaltFehler('Diese Produktion gibt es im Spielplan nicht mehr. Wähle eine andere.');
  }
}

export async function removeFolie(
  c: PoolClient,
  playlistId: string,
  folieId: string,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const p = await playlistZeile(c, playlistId);
  const r = await c.query(
    `DELETE FROM folien WHERE id = $2
        AND id IN (SELECT folie_id FROM playlist_folien WHERE playlist_id = $1)`,
    [playlistId, folieId],
  );
  if (r.rowCount === 0) throw new InhaltFehler('Diese Folie gibt es nicht mehr.');
  // Close the gap so the positions stay 0, 1, 2 …
  await c.query('SET CONSTRAINTS playlist_folien_position_key DEFERRED');
  await c.query(
    `UPDATE playlist_folien pf SET position = n.neu
       FROM (SELECT folie_id, row_number() OVER (ORDER BY position) - 1 AS neu
               FROM playlist_folien WHERE playlist_id = $1) n
      WHERE pf.playlist_id = $1 AND pf.folie_id = n.folie_id AND pf.position <> n.neu`,
    [playlistId],
  );
  await c.query('UPDATE playlists SET geaendert_am = now() WHERE id = $1', [playlistId]);
  await writeAudit(c, {
    benutzer: von,
    bereichId: p.bereich_id,
    modul: 'inhalte',
    aktion: 'folie_entfernt',
    objekt: playlistKuerzel(p.nummer),
    ergebnis: 'ok',
    ip,
  });
}

/** Slides of a playlist in their order. */
async function folienReihe(c: PoolClient, playlistId: string) {
  const r = await c.query<{ folie_id: string; art: string; dauer_ms: number | null }>(
    `SELECT pf.folie_id, f.art, f.dauer_ms FROM playlist_folien pf JOIN folien f ON f.id = pf.folie_id
      WHERE pf.playlist_id = $1 ORDER BY pf.position`,
    [playlistId],
  );
  return r.rows;
}

async function positionenSetzen(c: PoolClient, playlistId: string, ids: readonly string[]) {
  await c.query('SET CONSTRAINTS playlist_folien_position_key DEFERRED');
  await c.query(
    `UPDATE playlist_folien pf SET position = n.pos - 1
       FROM unnest($2::uuid[]) WITH ORDINALITY AS n (folie_id, pos)
      WHERE pf.playlist_id = $1 AND pf.folie_id = n.folie_id AND pf.position <> n.pos - 1`,
    [playlistId, ids],
  );
}

/** A slide whose input failed: its id, so the page marks the field. */
export class FolienFehler extends InhaltFehler {
  readonly folie: string;
  constructor(message: string, folie: string) {
    super(message);
    this.folie = folie;
  }
}

/**
 * Order and display times of a playlist in one step (one „Speichern“ on the
 * page): `reihenfolge` holds every slide once; `dauern` the seconds of images and templates.
 */
export async function folienOrdnen(
  c: PoolClient,
  playlistId: string,
  reihenfolge: readonly string[],
  dauern: ReadonlyMap<string, number>,
  von: Handelnd,
  ip: string | null,
): Promise<{ geaendert: number }> {
  const p = await playlistZeile(c, playlistId);
  const jetzt = await folienReihe(c, playlistId);
  const ids = new Set(jetzt.map((f) => f.folie_id));
  if (
    reihenfolge.length !== ids.size ||
    new Set(reihenfolge).size !== reihenfolge.length ||
    !reihenfolge.every((id) => ids.has(id))
  ) {
    throw new InhaltFehler(
      'Die Playlist hat sich inzwischen geändert. Lade die Seite neu und ordne noch einmal.',
    );
  }
  let geaendert = 0;
  for (const f of jetzt) {
    const s = dauern.get(f.folie_id);
    if (s === undefined) continue;
    if (f.art !== 'bild' && f.art !== 'vorlage') continue;
    if (!Number.isInteger(s) || s < DAUER_MIN_S || s > DAUER_MAX_S) {
      throw new FolienFehler(
        `Die Dauer muss eine ganze Zahl zwischen ${DAUER_MIN_S} und ${DAUER_MAX_S} Sekunden sein.`,
        f.folie_id,
      );
    }
    if (f.dauer_ms !== s * 1000) {
      await c.query('UPDATE folien SET dauer_ms = $2 WHERE id = $1', [f.folie_id, s * 1000]);
      geaendert += 1;
    }
  }
  const neueReihe = jetzt.some((f, i) => f.folie_id !== reihenfolge[i]);
  if (neueReihe) {
    await positionenSetzen(c, playlistId, reihenfolge);
    geaendert += 1;
  }
  if (geaendert === 0) return { geaendert };
  await c.query('UPDATE playlists SET geaendert_am = now() WHERE id = $1', [playlistId]);
  await writeAudit(c, {
    benutzer: von,
    bereichId: p.bereich_id,
    modul: 'inhalte',
    aktion: 'folien_geordnet',
    objekt: playlistKuerzel(p.nummer),
    ergebnis: 'ok',
    details: { reihenfolge: neueReihe, dauern: geaendert - (neueReihe ? 1 : 0) },
    ip,
  });
  return { geaendert };
}

/** Moves slides just added (at the end) to a place: 0 = at the start, n = after slide n. */
export async function folienVerschieben(
  c: PoolClient,
  playlistId: string,
  neue: readonly string[],
  nach: number,
): Promise<void> {
  const rest = (await folienReihe(c, playlistId))
    .map((f) => f.folie_id)
    .filter((id) => !neue.includes(id));
  const stelle = Math.max(0, Math.min(nach, rest.length));
  await positionenSetzen(c, playlistId, [...rest.slice(0, stelle), ...neue, ...rest.slice(stelle)]);
}

// ---------------------------------------------------------------- Zeitpläne

export type EintragArt = 'fest' | 'spielplan' | 'sonder';

export interface EintragZeile {
  id: string;
  gruppe_id: string;
  playlist_id: string;
  playlist: string;
  /** Fixed times, from the performance schedule, or special entry on one date. */
  art: EintragArt;
  /** Null for special entries. */
  tage: Wochentag[] | null;
  /** Null for entries from the performance schedule. */
  von: string | null;
  bis: string | null;
  /** Only for special entries. */
  datum: string | null;
  gueltig_ab: string | null;
  gueltig_bis: string | null;
  /** Entries „Bei Vorstellung“: venues whose performances count. */
  spielstaetten: string[];
}

export const EINTRAG_SPALTEN = `z.id, z.gruppe_id, z.playlist_id, p.name AS playlist,
            CASE WHEN z.art = 'sonder' THEN 'sonder' ELSE z.modus END AS art,
            z.tage::int[] AS tage, to_char(z.von, 'HH24:MI') AS von,
            to_char(z.bis, 'HH24:MI') AS bis, z.datum::text AS datum,
            z.gueltig_ab::text AS gueltig_ab, z.gueltig_bis::text AS gueltig_bis,
            z.spielstaetten`;

export interface GruppePlan {
  id: string;
  name: string;
  bereich_id: string;
  bereich: string;
  bildschirme: number;
  /** Screens of the group as „Name (S-01)“, so the schedule shows where it plays. */
  bildschirmNamen: string[];
  abschaltzeit: Abschaltzeit | null;
  eintraege: EintragZeile[];
}

export async function listZeitplaene(c: PoolClient): Promise<GruppePlan[]> {
  const g = await c.query<{
    id: string;
    name: string;
    bereich_id: string;
    bereich: string;
    bildschirme: number;
    namen: string[] | null;
    von: string | null;
    bis: string | null;
    wochenende: boolean;
    verlaengern: boolean;
    abschalt_spielstaetten: string[];
  }>(
    `SELECT g.id, g.name, g.bereich_id, b.name AS bereich, g.abschalt_spielstaetten,
            g.abschalt_verlaengern AS verlaengern,
            (SELECT count(*)::int FROM bildschirme s WHERE s.gruppe_id = g.id AND s.ausgemustert_am IS NULL) AS bildschirme,
            (SELECT array_agg(s.name || ' (S-' || lpad(s.nummer::text, 2, '0') || ')' ORDER BY s.nummer)
               FROM bildschirme s WHERE s.gruppe_id = g.id AND s.ausgemustert_am IS NULL) AS namen,
            to_char(g.abschalt_von, 'HH24:MI') AS von, to_char(g.abschalt_bis, 'HH24:MI') AS bis,
            g.abschalt_wochenende AS wochenende
       FROM gruppen g JOIN bereiche b ON b.id = g.bereich_id
      ORDER BY b.name, g.name`,
  );
  // Past special entries are no longer shown (they no longer play).
  const e = await c.query<EintragZeile>(
    `SELECT ${EINTRAG_SPALTEN}
       FROM zeitplan_eintraege z JOIN playlists p ON p.id = z.playlist_id
      WHERE z.datum IS NULL OR z.datum >= (now() AT TIME ZONE 'Europe/Berlin')::date
      ORDER BY z.art, z.datum NULLS FIRST, z.modus, z.von NULLS FIRST, p.name`,
  );
  return g.rows.map((r) => ({
    id: r.id,
    name: r.name,
    bereich_id: r.bereich_id,
    bereich: r.bereich,
    bildschirme: r.bildschirme,
    bildschirmNamen: r.namen ?? [],
    abschaltzeit:
      r.von && r.bis
        ? {
            aus_ab: r.von,
            an_um: r.bis,
            wochenende: r.wochenende,
            verlaengern: r.verlaengern,
            spielstaetten: r.abschalt_spielstaetten,
          }
        : null,
    eintraege: e.rows.filter((x) => x.gruppe_id === r.id),
  }));
}

async function gruppeZeile(c: PoolClient, id: string) {
  const r = await c.query<{
    name: string;
    bereich_id: string;
    von: string | null;
    bis: string | null;
    wochenende: boolean;
    verlaengern: boolean;
    spielstaetten: string[];
  }>(
    `SELECT name, bereich_id, to_char(abschalt_von, 'HH24:MI') AS von,
            to_char(abschalt_bis, 'HH24:MI') AS bis, abschalt_wochenende AS wochenende,
            abschalt_verlaengern AS verlaengern, abschalt_spielstaetten AS spielstaetten
       FROM gruppen WHERE id = $1`,
    [id],
  );
  const g = r.rows[0];
  if (!g) throw new InhaltFehler('Diese Gruppe gibt es nicht mehr.');
  return g;
}

export async function setAbschaltzeit(
  c: PoolClient,
  gruppeId: string,
  a: Abschaltzeit | null,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const g = await gruppeZeile(c, gruppeId);
  if (a && a.aus_ab === a.an_um) {
    throw new InhaltFehler('„Aus ab“ und „An um“ müssen sich unterscheiden.');
  }
  // „Bei Vorstellungen an“ names its venues.
  const orte = a?.verlaengern ? [...new Set(a.spielstaetten ?? [])] : [];
  if (a?.verlaengern && orte.length === 0) {
    throw new InhaltFehler('Wähle für „Bei Vorstellungen an“ mindestens eine Spielstätte.');
  }
  await c.query(
    `UPDATE gruppen SET abschalt_von = $2, abschalt_bis = $3, abschalt_wochenende = $4,
                        abschalt_verlaengern = $5, abschalt_spielstaetten = $6
      WHERE id = $1`,
    [
      gruppeId,
      a?.aus_ab ?? null,
      a?.an_um ?? null,
      a?.wochenende ?? false,
      a?.verlaengern ?? false,
      orte,
    ],
  );
  await writeAudit(c, {
    benutzer: von,
    bereichId: g.bereich_id,
    modul: 'zeitplaene',
    aktion: 'abschaltzeit_geaendert',
    objekt: g.name,
    ergebnis: 'ok',
    details: {
      vorher: g.von
        ? {
            aus_ab: g.von,
            an_um: g.bis,
            wochenende: g.wochenende,
            verlaengern: g.verlaengern,
            ...(g.verlaengern ? { spielstaetten: g.spielstaetten } : {}),
          }
        : null,
      nachher: a,
    },
    ip,
  });
}

function alsStandard(e: {
  id: string;
  playlist_id: string;
  tage: readonly number[];
  von: string;
  bis: string;
  gueltig_ab?: string | null;
  gueltig_bis?: string | null;
}): StandardEintrag {
  return {
    id: e.id,
    art: 'standard',
    modus: 'fest',
    playlist_id: e.playlist_id,
    tage: e.tage as Wochentag[],
    von: e.von,
    bis: e.bis,
    gueltig_ab: e.gueltig_ab ?? null,
    gueltig_bis: e.gueltig_bis ?? null,
  };
}

/** Input for a new schedule entry (spec 9.1). */
export type NeuerEintrag = { gruppeId: string; playlistId: string } & (
  | { art?: 'fest'; von: string; bis: string; tage?: Wochentag[] }
  | { art: 'spielplan'; tage?: Wochentag[]; spielstaetten: string[] }
  | { art: 'sonder'; datum: string; von: string; bis: string }
);

/** A new entry without its group (the same for several groups). */
export type EintragOhneGruppe = NeuerEintrag extends infer T
  ? T extends unknown
    ? Omit<T, 'gruppeId'>
    : never
  : never;

/** Today in Berlin as YYYY-MM-DD. */
export function heuteBerlin(jetzt = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(jetzt);
}

function datumKurz(iso: string): string {
  const [j, m, t] = iso.split('-').map(Number);
  return `${t}.${m}.${j}`;
}

/**
 * New schedule entry (spec 9.1): fixed times (daily), from the performance schedule
 * (from admission to the end) or special on one date. Refused on overlap with an entry of the
 * same kind in the group; returns a warning when it cannot play as expected.
 */
export async function createEintrag(
  c: PoolClient,
  e: NeuerEintrag,
  von: Handelnd,
  ip: string | null,
): Promise<{ id: string; warnung: string | null }> {
  return eintragSpeichern(c, e, von, ip, null);
}

/**
 * Changes an entry: kind, playlist, days and times, with the same checks as a
 * new entry (the entry itself does not count as an overlap). The group stays the same.
 */
export async function updateEintrag(
  c: PoolClient,
  id: string,
  e: EintragOhneGruppe,
  von: Handelnd,
  ip: string | null,
): Promise<{ id: string; warnung: string | null }> {
  const r = await c.query<{ gruppe_id: string }>(
    `SELECT gruppe_id FROM zeitplan_eintraege WHERE id = $1 FOR UPDATE`,
    [id],
  );
  const alt = r.rows[0];
  if (!alt) throw new InhaltFehler('Diesen Eintrag gibt es nicht mehr.');
  return eintragSpeichern(c, { ...e, gruppeId: alt.gruppe_id } as NeuerEintrag, von, ip, id);
}

async function eintragSpeichern(
  c: PoolClient,
  e: NeuerEintrag,
  von: Handelnd,
  ip: string | null,
  bisherId: string | null,
): Promise<{ id: string; warnung: string | null }> {
  const g = await gruppeZeile(c, e.gruppeId);
  const p = await playlistZeile(c, e.playlistId);
  if (p.bereich_id !== g.bereich_id) {
    throw new InhaltFehler('Die Playlist gehört zu einem anderen Bereich als die Gruppe.');
  }
  const art = e.art ?? 'fest';
  if (art !== 'spielplan') {
    const z = e as { von: string; bis: string };
    if (z.von === z.bis || (z.von === '00:00' && z.bis === '00:00')) {
      throw new InhaltFehler('Beginn und Ende müssen sich unterscheiden.');
    }
  }
  if (e.art === 'sonder') {
    if (e.datum < heuteBerlin()) {
      throw new InhaltFehler('Das Datum liegt in der Vergangenheit. Wähle heute oder später.');
    }
    if (e.bis !== '24:00' && e.bis !== '00:00' && e.bis <= e.von) {
      throw new InhaltFehler(
        'Ein Sonder-Eintrag endet am selben Tag. Wähle ein Ende nach dem Beginn oder 00:00.',
      );
    }
  }
  const vorhanden = await c.query<EintragZeile>(
    `SELECT ${EINTRAG_SPALTEN}
       FROM zeitplan_eintraege z JOIN playlists p ON p.id = z.playlist_id
      WHERE z.gruppe_id = $1 FOR UPDATE OF z`,
    [e.gruppeId],
  );
  const bisher = bisherId ? vorhanden.rows.find((x) => x.id === bisherId) : undefined;
  if (bisherId) vorhanden.rows = vorhanden.rows.filter((x) => x.id !== bisherId);
  const abschaltzeit =
    g.von && g.bis ? { aus_ab: g.von, an_um: g.bis, wochenende: g.wochenende } : null;
  let warnung: string | null = null;
  let orte: string[] = [];
  let werte: {
    tage: Wochentag[] | null;
    von: string | null;
    bis: string | null;
    datum: string | null;
  };

  if (e.art === 'sonder') {
    // A special entry ends on its day; 00:00 as the end means midnight.
    const bis = e.bis === '00:00' ? '24:00' : e.bis;
    const konflikt = vorhanden.rows.find(
      (x) =>
        x.art === 'sonder' &&
        sonderUeberschneiden(
          { datum: e.datum, von: e.von, bis },
          {
            datum: x.datum!,
            von: x.von!,
            bis: x.bis!,
          },
        ),
    );
    if (konflikt) {
      throw new InhaltFehler(
        `Überschneidet sich mit dem Sonder-Eintrag „${konflikt.playlist}“ am ${datumKurz(konflikt.datum!)} (${konflikt.von}–${konflikt.bis}). Ändere die Uhrzeit oder beende den anderen Eintrag.`,
      );
    }
    werte = { tage: null, von: e.von, bis, datum: e.datum };
  } else if (e.art === 'spielplan') {
    const tage = e.tage ?? [...ALLE_TAGE];
    const konflikt = vorhanden.rows.find(
      (x) => x.art === 'spielplan' && (x.tage ?? []).some((t) => tage.includes(t)),
    );
    if (konflikt) {
      throw new InhaltFehler(
        `Die Gruppe hat schon einen Eintrag aus dem Spielplan („${konflikt.playlist}“, ${tageText(konflikt.tage ?? [])}). Beende ihn zuerst.`,
      );
    }
    // Venues whose performances count: at least one.
    orte = [...new Set(e.spielstaetten.map((o) => o.trim()).filter((o) => o !== ''))];
    if (orte.length === 0) throw new InhaltFehler('Wähle mindestens eine Spielstätte.');
    if (orte.length > 50 || orte.some((o) => o.length > 200)) {
      throw new InhaltFehler('Zu viele oder zu lange Spielstätten.');
    }
    werte = { tage, von: null, bis: null, datum: null };
  } else {
    const tage = e.tage ?? [...ALLE_TAGE];
    const neu = alsStandard({ id: 'neu', playlist_id: e.playlistId, tage, von: e.von, bis: e.bis });
    const konflikt = vorhanden.rows.find(
      (x) =>
        x.art === 'fest' &&
        ueberschneiden(neu, alsStandard({ ...x, tage: x.tage ?? [], von: x.von!, bis: x.bis! })),
    );
    if (konflikt) {
      throw new InhaltFehler(
        `Überschneidet sich mit „${konflikt.playlist}“ (${tageText(konflikt.tage ?? [])} ${konflikt.von}–${konflikt.bis}). Ändere die Uhrzeit oder beende den anderen Eintrag.`,
      );
    }
    if (teilweiseInAbschaltzeit(neu, abschaltzeit)) {
      warnung = 'Der Eintrag liegt teilweise in der Abschaltzeit. Dann bleibt der Bildschirm aus.';
    }
    werte = { tage, von: e.von, bis: e.bis, datum: null };
  }

  if (bisherId) {
    await c.query(
      `UPDATE zeitplan_eintraege
          SET playlist_id = $2, art = $3, modus = $4, tage = $5, von = $6, bis = $7, datum = $8,
              spielstaetten = $9
        WHERE id = $1`,
      [
        bisherId,
        e.playlistId,
        art === 'sonder' ? 'sonder' : 'standard',
        art === 'spielplan' ? 'spielplan' : 'fest',
        werte.tage,
        werte.von,
        werte.bis,
        werte.datum,
        orte,
      ],
    );
    await writeAudit(c, {
      benutzer: von,
      bereichId: g.bereich_id,
      modul: 'zeitplaene',
      aktion: 'eintrag_geaendert',
      objekt: g.name,
      ergebnis: 'ok',
      details: {
        vorher: bisher
          ? {
              playlist: bisher.playlist,
              art: bisher.art,
              tage: bisher.tage,
              von: bisher.von,
              bis: bisher.bis,
              datum: bisher.datum,
              ...(bisher.art === 'spielplan' ? { spielstaetten: bisher.spielstaetten } : {}),
            }
          : null,
        nachher: {
          playlist: playlistKuerzel(p.nummer),
          art,
          ...werte,
          ...(art === 'spielplan' ? { spielstaetten: orte } : {}),
        },
      },
      ip,
    });
    return { id: bisherId, warnung };
  }
  const r = await c.query<{ id: string }>(
    `INSERT INTO zeitplan_eintraege
       (bereich_id, gruppe_id, playlist_id, art, modus, tage, von, bis, datum, erstellt_von,
        spielstaetten)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
    [
      g.bereich_id,
      e.gruppeId,
      e.playlistId,
      art === 'sonder' ? 'sonder' : 'standard',
      art === 'spielplan' ? 'spielplan' : 'fest',
      werte.tage,
      werte.von,
      werte.bis,
      werte.datum,
      von.id,
      orte,
    ],
  );
  await writeAudit(c, {
    benutzer: von,
    bereichId: g.bereich_id,
    modul: 'zeitplaene',
    aktion: 'eintrag_angelegt',
    objekt: g.name,
    ergebnis: 'ok',
    details: {
      playlist: playlistKuerzel(p.nummer),
      art,
      ...werte,
      ...(art === 'spielplan' ? { spielstaetten: orte } : {}),
    },
    ip,
  });
  return { id: r.rows[0]!.id, warnung };
}

/**
 * The same entry for several groups at once (assistant, spec 7.2): all or none – on an
 * overlap nothing is saved and the message names the group.
 */
export async function createEintraege(
  c: PoolClient,
  gruppen: string[],
  e: EintragOhneGruppe,
  von: Handelnd,
  ip: string | null,
): Promise<{ anzahl: number; warnungen: string[] }> {
  if (gruppen.length === 0) throw new InhaltFehler('Wähle mindestens eine Gruppe.');
  const warnungen: string[] = [];
  await c.query('SAVEPOINT eintraege_neu');
  for (const gruppeId of gruppen) {
    try {
      const r = await createEintrag(c, { ...e, gruppeId } as NeuerEintrag, von, ip);
      if (r.warnung) {
        const g = await gruppeZeile(c, gruppeId);
        warnungen.push(`${g.name}: ${r.warnung}`);
      }
    } catch (err) {
      await c.query('ROLLBACK TO SAVEPOINT eintraege_neu');
      if (err instanceof InhaltFehler) {
        const g = await gruppeZeile(c, gruppeId).catch(() => null);
        throw new InhaltFehler(
          `${g ? `Gruppe „${g.name}“: ` : ''}${err.message} Es wurde nichts gespeichert.`,
        );
      }
      throw err;
    }
  }
  return { anzahl: gruppen.length, warnungen };
}

export async function deleteEintrag(
  c: PoolClient,
  id: string,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const r = await c.query<{ bereich_id: string; gruppe: string; playlist: string }>(
    `DELETE FROM zeitplan_eintraege z USING gruppen g, playlists p
      WHERE z.id = $1 AND g.id = z.gruppe_id AND p.id = z.playlist_id
      RETURNING z.bereich_id, g.name AS gruppe, p.name AS playlist`,
    [id],
  );
  const z = r.rows[0];
  if (!z) throw new InhaltFehler('Diesen Eintrag gibt es nicht mehr.');
  await writeAudit(c, {
    benutzer: von,
    bereichId: z.bereich_id,
    modul: 'zeitplaene',
    aktion: 'eintrag_beendet',
    objekt: z.gruppe,
    ergebnis: 'ok',
    details: { playlist: z.playlist },
    ip,
  });
}

// ---------------------------------------------------------------- Ausnahmen

export type AusnahmeWirkung = 'wochenplan' | 'rueckfall' | 'aus';

export interface AusnahmeListe {
  id: string;
  bereich_id: string;
  bereich: string;
  /** Null = all groups of the area. */
  gruppe_id: string | null;
  gruppe: string | null;
  name: string;
  von: string;
  bis: string;
  wirkung: AusnahmeWirkung;
}

/** Longest exception in days, both ends included (the database allows one more). */
export const AUSNAHME_MAX_TAGE = 366;

/** Current and future exceptions of the areas in the context (past ones no longer act). */
export async function listAusnahmen(c: PoolClient): Promise<AusnahmeListe[]> {
  const r = await c.query<AusnahmeListe>(
    `SELECT a.id, a.bereich_id, b.name AS bereich, a.gruppe_id, g.name AS gruppe, a.name,
            a.von::text AS von, a.bis::text AS bis, a.wirkung
       FROM zeitplan_ausnahmen a
       JOIN bereiche b ON b.id = a.bereich_id
       LEFT JOIN gruppen g ON g.id = a.gruppe_id
      WHERE a.bis >= (now() AT TIME ZONE 'Europe/Berlin')::date
      ORDER BY a.von, a.bis, b.name, g.name NULLS FIRST, a.name`,
  );
  return r.rows;
}

function zeitraumText(von: string, bis: string): string {
  return von === bis ? datumKurz(von) : `${datumKurz(von)}–${datumKurz(bis)}`;
}

/**
 * New exception on whole days (spec 9.1): for the whole area or one group. Refused when it
 * overlaps another one for the same target (for the area or the same group).
 */
export async function createAusnahme(
  c: PoolClient,
  a: {
    bereichId: string;
    gruppeId: string | null;
    name: string;
    von: string;
    bis: string;
    wirkung: AusnahmeWirkung;
  },
  von: Handelnd,
  ip: string | null,
): Promise<{ id: string }> {
  const name = a.name.trim();
  if (name === '' || name.length > 80) {
    throw new InhaltFehler('Gib einen Namen mit höchstens 80 Zeichen ein, z. B. „Heiligabend“.');
  }
  if (a.bis < a.von) throw new InhaltFehler('Das Ende liegt vor dem Beginn.');
  if (a.bis < heuteBerlin()) {
    throw new InhaltFehler('Der Zeitraum liegt in der Vergangenheit. Wähle heute oder später.');
  }
  const tage = (Date.parse(a.bis) - Date.parse(a.von)) / 86_400_000 + 1;
  if (tage > AUSNAHME_MAX_TAGE) {
    throw new InhaltFehler('Eine Ausnahme dauert höchstens ein Jahr. Teile sie auf.');
  }
  const b = await c.query<{ name: string }>('SELECT name FROM bereiche WHERE id = $1', [
    a.bereichId,
  ]);
  if (!b.rows[0]) throw new InhaltFehler('Diesen Bereich gibt es nicht.');
  let gruppe: string | null = null;
  if (a.gruppeId) {
    const g = await gruppeZeile(c, a.gruppeId);
    if (g.bereich_id !== a.bereichId) {
      throw new InhaltFehler('Die Gruppe gehört zu einem anderen Bereich.');
    }
    gruppe = g.name;
  }
  // Two people saving at once in the same area: one after the other.
  await c.query("SELECT pg_advisory_xact_lock(hashtextextended('ausnahmen:' || $1, 0))", [
    a.bereichId,
  ]);
  const konflikt = await c.query<{ name: string; von: string; bis: string }>(
    `SELECT name, von::text AS von, bis::text AS bis FROM zeitplan_ausnahmen
      WHERE bereich_id = $1 AND gruppe_id IS NOT DISTINCT FROM $2
        AND von <= $4::date AND bis >= $3::date
      ORDER BY von LIMIT 1`,
    [a.bereichId, a.gruppeId, a.von, a.bis],
  );
  const k = konflikt.rows[0];
  if (k) {
    throw new InhaltFehler(
      `Überschneidet sich mit „${k.name}“ (${zeitraumText(k.von, k.bis)}). Ändere den Zeitraum oder lösche die andere Ausnahme.`,
    );
  }
  const r = await c.query<{ id: string }>(
    `INSERT INTO zeitplan_ausnahmen (bereich_id, gruppe_id, name, von, bis, wirkung, erstellt_von)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [a.bereichId, a.gruppeId, name, a.von, a.bis, a.wirkung, von.id],
  );
  await writeAudit(c, {
    benutzer: von,
    bereichId: a.bereichId,
    modul: 'zeitplaene',
    aktion: 'ausnahme_angelegt',
    objekt: name,
    ergebnis: 'ok',
    details: { gruppe, von: a.von, bis: a.bis, wirkung: a.wirkung },
    ip,
  });
  return { id: r.rows[0]!.id };
}

export async function deleteAusnahme(
  c: PoolClient,
  id: string,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const r = await c.query<{
    bereich_id: string;
    name: string;
    von: string;
    bis: string;
    wirkung: string;
  }>(
    `DELETE FROM zeitplan_ausnahmen WHERE id = $1
     RETURNING bereich_id, name, von::text AS von, bis::text AS bis, wirkung`,
    [id],
  );
  const a = r.rows[0];
  if (!a) throw new InhaltFehler('Diese Ausnahme gibt es nicht mehr.');
  await writeAudit(c, {
    benutzer: von,
    bereichId: a.bereich_id,
    modul: 'zeitplaene',
    aktion: 'ausnahme_geloescht',
    objekt: a.name,
    ergebnis: 'ok',
    details: { von: a.von, bis: a.bis, wirkung: a.wirkung },
    ip,
  });
}
