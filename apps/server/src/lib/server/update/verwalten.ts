// Upload and release of image updates (spec 6.6) for update-cli until the admin pages
// follow (step 5). Runs with the owner role in the worker container; every change is logged.
import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, rename, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { Pool } from 'pg';
import { writeAudit } from '../audit.ts';
import { dateiPfad } from '../medien/ablage.ts';
import type { Signierer } from '../manifest/signatur.ts';
import { paketLesen, updateName, type Art, type GelesenesPaket } from './agent-paket.ts';
import { PaketFehler, updateSignieren } from './paket.ts';
import { RINGE, type Ring } from './verteilen.ts';

const AKTEUR = { id: null, anzeigename: 'IT (Kommandozeile)' };

async function protokoll(pool: Pool, aktion: string, objekt: string, details: object) {
  await writeAudit(pool, {
    benutzer: AKTEUR,
    modul: 'updates',
    aktion,
    objekt,
    ergebnis: 'ok',
    details: details as Record<string, unknown>,
  });
}

/** Copies a file into the media store under its checksum (checked before). */
async function ablegen(root: string, quelle: string, sha256: string): Promise<void> {
  const ziel = dateiPfad(root, sha256);
  if (await stat(ziel).catch(() => null)) return;
  await mkdir(join(ziel, '..'), { recursive: true });
  const tmp = `${ziel}.${randomUUID()}.tmp`;
  try {
    await copyFile(quelle, tmp);
    await rename(tmp, ziel);
  } finally {
    await rm(tmp, { force: true });
  }
}

/**
 * Checks a package folder (build.sh --update or --agent), signs it, puts its files into the
 * media store and records the update – not released yet.
 */
export async function paketHochladen(
  pool: Pool,
  medienRoot: string,
  ordner: string,
  signierer: Signierer,
): Promise<GelesenesPaket> {
  const u = await paketLesen(ordner);
  const vorhanden = await pool.query(
    'SELECT 1 FROM image_updates WHERE art = $1 AND version = $2',
    [u.art, u.version],
  );
  if (vorhanden.rowCount) throw new PaketFehler(`${updateName(u.art, u.version)} gibt es schon`);
  for (const d of u.dateien) await ablegen(medienRoot, join(ordner, d.name), d.sha256);
  await pool.query(
    `INSERT INTO image_updates (art, version, umschlag, secure_boot, gebaut_am)
     VALUES ($1, $2, $3, $4, $5)`,
    [u.art, u.version, updateSignieren(u.text, signierer), u.secureBoot, u.gebautAm],
  );
  await protokoll(pool, 'hochgeladen', u.version, {
    art: u.art,
    dateien: Object.fromEntries(u.dateien.map((d) => [d.name, d.sha256])),
  });
  return u;
}

/** Releases an update up to `ring` (0 staging, 1 pilot, 2 all) or withdraws it (null). */
export async function freigeben(
  pool: Pool,
  version: string,
  ring: Ring | null,
  art: Art = 'image',
): Promise<void> {
  if (ring !== null && !RINGE.includes(ring)) throw new PaketFehler('Ring muss 0, 1 oder 2 sein');
  const r = await pool.query(
    `UPDATE image_updates SET ring = $2, freigegeben_am = CASE WHEN $2::smallint IS NULL THEN NULL ELSE now() END
      WHERE version = $1 AND art = $3`,
    [version, ring, art],
  );
  if (!r.rowCount) throw new PaketFehler(`${updateName(art, version)} gibt es nicht`);
  await protokoll(pool, ring === null ? 'zurueckgezogen' : 'freigegeben', version, { art, ring });
}

/** Puts a screen (short name like S-03) into a ring. */
export async function ringSetzen(pool: Pool, kuerzel: string, ring: Ring): Promise<void> {
  const m = /^S-(\d{2,})$/.exec(kuerzel);
  if (!m) throw new PaketFehler('Bildschirm als Kürzel angeben, z. B. S-03');
  if (!RINGE.includes(ring)) throw new PaketFehler('Ring muss 0, 1 oder 2 sein');
  const r = await pool.query(
    'UPDATE bildschirme SET update_ring = $2 WHERE nummer = $1 AND ausgemustert_am IS NULL',
    [Number(m[1]), ring],
  );
  if (!r.rowCount) throw new PaketFehler(`Bildschirm ${kuerzel} gibt es nicht`);
  await protokoll(pool, 'ring_gesetzt', kuerzel, { ring });
}

export interface StandZeile {
  kuerzel: string;
  name: string;
  ring: number;
  player_version: string | null;
  image: string | null;
  update_version: string | null;
  zustand: string | null;
  meldung: string | null;
  /** State of the agent package, if the device reported one. */
  agent_update_version: string | null;
  agent_zustand: string | null;
  agent_meldung: string | null;
}

/** Updates with their release and the state of every screen. */
export async function uebersicht(pool: Pool): Promise<{
  updates: { art: Art; version: string; ring: number | null; erstellt_am: Date }[];
  bildschirme: StandZeile[];
}> {
  const updates = await pool.query<{
    art: Art;
    version: string;
    ring: number | null;
    erstellt_am: Date;
  }>('SELECT art, version, ring, erstellt_am FROM image_updates ORDER BY erstellt_am');
  const bildschirme = await pool.query<StandZeile>(
    `SELECT 'S-' || lpad(b.nummer::text, 2, '0') AS kuerzel, b.name, b.update_ring AS ring,
            p.version AS player_version, p.image, s.version AS update_version, s.zustand, s.meldung,
            a.version AS agent_update_version, a.zustand AS agent_zustand,
            a.meldung AS agent_meldung
       FROM bildschirme b
       LEFT JOIN player p ON p.bildschirm_id = b.id AND p.gesperrt_am IS NULL AND p.ersetzt_am IS NULL
       LEFT JOIN player_update_stand s ON s.player_id = p.id AND s.art = 'image'
       LEFT JOIN player_update_stand a ON a.player_id = p.id AND a.art = 'agent'
      WHERE b.ausgemustert_am IS NULL
      ORDER BY b.nummer`,
  );
  return { updates: updates.rows, bildschirme: bildschirme.rows };
}
