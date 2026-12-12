// Sharing screens (from 0.61.0, decision 12/2026): a screen belongs to its main area (via its
// group). The IT lets another area run one of its playlists there in a time window, as every
// n-th slide between the screen's own slides. Rights, shutdown time and emergency stay with
// the main area.
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { writeAudit } from './audit.ts';
import type { Handelnd } from './auth/einladungen.ts';

export class MitnutzungFehler extends Error {}

export const HAEUFIGKEITEN = [2, 3, 5] as const;

const TAG = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'] as const;
/** „täglich“, „Mo–Fr“ or „Mo, Mi“. */
export function tageText(tage: readonly number[]): string {
  const t = [...tage].sort((a, b) => a - b);
  if (t.length === 7) return 'täglich';
  if (t.length > 2 && t.every((x, i) => i === 0 || x === t[i - 1]! + 1)) {
    return `${TAG[t[0]! - 1]}–${TAG[t.at(-1)! - 1]}`;
  }
  return t.map((x) => TAG[x - 1]).join(', ');
}

export interface MitnutzungZeile {
  id: string;
  bereich_id: string;
  bereich: string;
  playlist_id: string;
  playlist: string;
  tage: number[];
  von: string;
  /** „24:00“ = until midnight */
  bis: string;
  haeufigkeit: number;
}

const uhrzeit = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Gib die Zeit als HH:MM an.');
export const mitnutzungSchema = z
  .object({
    bereich: z.uuid('Wähle einen Bereich.'),
    playlist: z.uuid('Wähle eine Playlist.'),
    tage: z.array(z.number().int().min(1).max(7)).min(1, 'Wähle mindestens einen Tag.'),
    von: uhrzeit,
    bis: z.union([uhrzeit, z.literal('24:00')], 'Gib die Zeit als HH:MM an.'),
    haeufigkeit: z.coerce
      .number()
      .refine((n) => (HAEUFIGKEITEN as readonly number[]).includes(n), 'Wähle, wie oft.'),
  })
  .refine((m) => m.bis === '24:00' || m.bis > m.von, {
    message: 'Das Ende muss nach dem Anfang liegen.',
    path: ['bis'],
  });
export type MitnutzungEingabe = z.infer<typeof mitnutzungSchema>;

export async function listMitnutzung(
  c: PoolClient,
  bildschirmId: string,
): Promise<MitnutzungZeile[]> {
  const r = await c.query<MitnutzungZeile>(
    `SELECT m.id, m.bereich_id, b.name AS bereich, m.playlist_id, p.name AS playlist,
            m.tage::int[] AS tage, to_char(m.von, 'HH24:MI') AS von,
            CASE WHEN m.bis = '00:00' THEN '24:00' ELSE to_char(m.bis, 'HH24:MI') END AS bis,
            m.haeufigkeit
       FROM bildschirm_mitnutzung m
       JOIN bereiche b ON b.id = m.bereich_id
       JOIN playlists p ON p.id = m.playlist_id
      WHERE m.bildschirm_id = $1
      ORDER BY b.name, m.von`,
    [bildschirmId],
  );
  return r.rows;
}

/** Areas that may share the screen: all others that are not archived, with their playlists. */
export async function moeglicheGaeste(
  c: PoolClient,
  bildschirmId: string,
): Promise<{ id: string; name: string; playlists: { id: string; name: string }[] }[]> {
  const r = await c.query<{ id: string; name: string; playlists: { id: string; name: string }[] }>(
    `SELECT b.id, b.name,
            coalesce((SELECT json_agg(json_build_object('id', p.id, 'name', p.name) ORDER BY p.name)
                        FROM playlists p WHERE p.bereich_id = b.id), '[]') AS playlists
       FROM bereiche b
      WHERE b.archiviert_am IS NULL
        AND b.id <> (SELECT bereich_id FROM bildschirme WHERE id = $1)
      ORDER BY b.name`,
    [bildschirmId],
  );
  return r.rows;
}

async function bildschirm(c: PoolClient, id: string) {
  const r = await c.query<{ bereich_id: string; nummer: number; name: string }>(
    'SELECT bereich_id, nummer, name FROM bildschirme WHERE id = $1',
    [id],
  );
  if (!r.rows[0]) throw new MitnutzungFehler('Diesen Bildschirm gibt es nicht mehr.');
  return r.rows[0];
}

const kuerzel = (n: number) => `S-${String(n).padStart(2, '0')}`;

export async function addMitnutzung(
  c: PoolClient,
  bildschirmId: string,
  m: MitnutzungEingabe,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const b = await bildschirm(c, bildschirmId);
  if (m.bereich === b.bereich_id) {
    throw new MitnutzungFehler('Der Bildschirm gehört schon zu diesem Bereich.');
  }
  const p = await c.query<{ name: string; archiviert: boolean }>(
    `SELECT p.name, x.archiviert_am IS NOT NULL AS archiviert
       FROM playlists p JOIN bereiche x ON x.id = p.bereich_id
      WHERE p.id = $1 AND p.bereich_id = $2`,
    [m.playlist, m.bereich],
  );
  if (!p.rows[0]) throw new MitnutzungFehler('Die Playlist gehört nicht zu diesem Bereich.');
  if (p.rows[0].archiviert) throw new MitnutzungFehler('Dieser Bereich ist archiviert.');
  const doppelt = await c.query(
    'SELECT 1 FROM bildschirm_mitnutzung WHERE bildschirm_id = $1 AND playlist_id = $2',
    [bildschirmId, m.playlist],
  );
  if (doppelt.rowCount) {
    throw new MitnutzungFehler(`„${p.rows[0].name}“ läuft auf diesem Bildschirm schon mit.`);
  }
  await c.query(
    `INSERT INTO bildschirm_mitnutzung
       (bildschirm_id, bereich_id, playlist_id, tage, von, bis, haeufigkeit, erstellt_von)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      bildschirmId,
      m.bereich,
      m.playlist,
      [...new Set(m.tage)].sort(),
      m.von,
      m.bis === '24:00' ? '00:00' : m.bis,
      m.haeufigkeit,
      von.id,
    ],
  );
  await writeAudit(c, {
    benutzer: von,
    bereichId: b.bereich_id,
    modul: 'bildschirme',
    aktion: 'mitnutzung_angelegt',
    objekt: kuerzel(b.nummer),
    ergebnis: 'ok',
    details: { playlist: p.rows[0].name, von: m.von, bis: m.bis, haeufigkeit: m.haeufigkeit },
    ip,
  });
}

export async function removeMitnutzung(
  c: PoolClient,
  bildschirmId: string,
  id: string,
  von: Handelnd,
  ip: string | null,
): Promise<void> {
  const b = await bildschirm(c, bildschirmId);
  const r = await c.query<{ playlist_id: string }>(
    'DELETE FROM bildschirm_mitnutzung WHERE id = $1 AND bildschirm_id = $2 RETURNING playlist_id',
    [id, bildschirmId],
  );
  if (!r.rowCount) throw new MitnutzungFehler('Diese Mitnutzung gibt es nicht mehr.');
  await writeAudit(c, {
    benutzer: von,
    bereichId: b.bereich_id,
    modul: 'bildschirme',
    aktion: 'mitnutzung_entfernt',
    objekt: kuerzel(b.nummer),
    ergebnis: 'ok',
    ip,
  });
}

/** For the sharing editorial team: screens on which one of its playlists also runs. */
export async function mitnutzungDerPlaylist(
  c: PoolClient,
  playlistId: string,
): Promise<
  { bildschirm: string; tage: number[]; von: string; bis: string; haeufigkeit: number }[]
> {
  const r = await c.query<{
    bildschirm: string;
    tage: number[];
    von: string;
    bis: string;
    haeufigkeit: number;
  }>(
    `SELECT bildschirm, tage::int[] AS tage, von, CASE WHEN bis = '00:00' THEN '24:00' ELSE bis END AS bis,
            haeufigkeit FROM mitnutzung_der_playlist($1)`,
    [playlistId],
  );
  return r.rows;
}
