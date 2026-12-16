// Job update.pruefen (spec 6.6, step 5): checks a package uploaded in the admin UI, signs it
// and records the update. The upload and its state live in update_pruefungen.
import { rm, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import type { Pool } from 'pg';
import { arbeitsordner, uebernehmen } from '../medien/ablage.ts';
import type { Signierer } from '../manifest/signatur.ts';
import {
  KERNEL_DATEI,
  MAX_SYSTEM,
  PaketFehler,
  MAX_SECURE_BOOT,
  paketPruefen,
  SECURE_BOOT_DATEI,
  secureBootLesen,
  SYSTEM_DATEI,
  updateSignieren,
} from './paket.ts';
import { tarAuspacken } from './tar.ts';

const ERLAUBT = new Map([
  ['inhalt.json', 64 * 1024],
  [SYSTEM_DATEI, MAX_SYSTEM],
  [KERNEL_DATEI, 512 * 1024 * 1024],
  [SECURE_BOOT_DATEI, MAX_SECURE_BOOT],
]);
const OPTIONAL = new Set([SECURE_BOOT_DATEI]);

/** Checks one pending upload; the result (ok with version, or error) goes into its row. */
export async function updatePruefen(
  pool: Pool,
  root: string,
  id: string,
  signierer: Signierer | null,
  log: (m: string) => void = () => undefined,
): Promise<void> {
  const { rows } = await pool.query<{ datei: string }>(
    "SELECT datei FROM update_pruefungen WHERE id = $1 AND status = 'pruefen'",
    [id],
  );
  const p = rows[0];
  if (!p) return;
  const eingang = join(root, 'eingang', p.datei);
  const ordner = await arbeitsordner(root);
  try {
    if (!signierer) {
      throw new PaketFehler('Kein Manifest-Zertifikat im Worker – Zwischen-CA einrichten');
    }
    await tarAuspacken(eingang, ordner, ERLAUBT, OPTIONAL);
    const { inhalt, text } = await paketPruefen(ordner);
    const secureBoot = await secureBootLesen(ordner);
    const da = await pool.query('SELECT 1 FROM image_updates WHERE version = $1', [inhalt.version]);
    if (da.rowCount) throw new PaketFehler(`Update ${inhalt.version} gibt es schon`);
    await uebernehmen(root, join(ordner, SYSTEM_DATEI), inhalt.system.sha256);
    await uebernehmen(root, join(ordner, KERNEL_DATEI), inhalt.kernel.sha256);
    await pool.query(
      'INSERT INTO image_updates (version, umschlag, secure_boot) VALUES ($1, $2, $3)',
      [inhalt.version, updateSignieren(text, signierer), secureBoot],
    );
    await pool.query(
      `UPDATE update_pruefungen SET status = 'ok', version = $2, geprueft_am = now() WHERE id = $1`,
      [id, inhalt.version],
    );
  } catch (err) {
    const meldung =
      err instanceof PaketFehler
        ? err.message
        : (err as { code?: string }).code === '23505'
          ? 'Diese Version gibt es schon'
          : 'Prüfung fehlgeschlagen – Details im Protokoll des Workers';
    if (!(err instanceof PaketFehler)) log(`Update-Prüfung ${id}: ${(err as Error).message}`);
    await pool.query(
      `UPDATE update_pruefungen SET status = 'fehler', meldung = $2, geprueft_am = now() WHERE id = $1`,
      [id, meldung.slice(0, 300)],
    );
  } finally {
    await rm(ordner, { recursive: true, force: true });
    await unlink(eingang).catch(() => undefined);
  }
}

/** Uploads the worker has not checked yet (after a restart). */
export async function offenePruefungen(pool: Pool): Promise<string[]> {
  const { rows } = await pool.query<{ id: string }>(
    "SELECT id FROM update_pruefungen WHERE status = 'pruefen' ORDER BY erstellt_am",
  );
  return rows.map((r) => r.id);
}
