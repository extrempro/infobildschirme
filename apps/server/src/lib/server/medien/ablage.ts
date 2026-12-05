// File store on the media volume, addressed by SHA-256 of the content:
//   <root>/dateien/ab/abcdef…   finished files (never changed, only deleted when unused)
//   <root>/eingang/<uuid>.part  uploads in progress
//   <root>/arbeit/<uuid>/       scratch space of the worker (large videos, not in tmpfs)
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readdir, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { readSetting } from '../config.ts';
import { KOPF_BYTES } from './erkennen.ts';

const SHA256 = /^[0-9a-f]{64}$/;
/** Bytes read and discarded after the limit before the connection is dropped. */
const NACHLAUF_BYTES = 32 * 1024 * 1024;

export class ZuGross extends Error {
  readonly grenze: number;
  constructor(grenze: number) {
    super('Datei zu groß');
    this.grenze = grenze;
  }
}

/** Media root from MEDIEN_PFAD; null = media not set up. */
export function medienPfad(env: NodeJS.ProcessEnv = process.env): string | null {
  return readSetting('MEDIEN_PFAD', env) ?? null;
}

export function dateiPfad(root: string, sha256: string): string {
  if (!SHA256.test(sha256)) throw new Error('Ungültige Prüfsumme');
  return join(root, 'dateien', sha256.slice(0, 2), sha256);
}

export interface Eingang {
  pfad: string;
  sha256: string;
  groesse: number;
  kopf: Uint8Array;
}

/**
 * Writes a stream to a temporary file while hashing it. `grenze(kopf)` returns the size
 * limit once the first bytes are known (it depends on the kind of file); the upload is
 * aborted as soon as it is exceeded.
 */
export async function empfangen(
  root: string,
  strom: AsyncIterable<Uint8Array>,
  grenze: (kopf: Uint8Array) => number,
): Promise<Eingang> {
  const ordner = join(root, 'eingang');
  await mkdir(ordner, { recursive: true });
  const pfad = join(ordner, `${randomUUID()}.part`);
  const hash = createHash('sha256');
  let groesse = 0;
  let kopf = new Uint8Array(0);
  let max = Number.POSITIVE_INFINITY;
  let zuGross = false;
  const ziel = createWriteStream(pfad, { flags: 'wx', mode: 0o640 });
  try {
    await pipeline(async function* () {
      for await (const stueck of strom) {
        if (kopf.length < KOPF_BYTES) {
          const neu = new Uint8Array(Math.min(KOPF_BYTES, kopf.length + stueck.length));
          neu.set(kopf);
          neu.set(stueck.subarray(0, neu.length - kopf.length), kopf.length);
          kopf = neu;
          if (kopf.length >= KOPF_BYTES) max = grenze(kopf);
        }
        groesse += stueck.length;
        if (groesse > max) {
          // Read on without storing, so the client still gets the answer (an aborted
          // request looks like a network error); stop for good after a while.
          zuGross = true;
          if (groesse - max > NACHLAUF_BYTES) throw new ZuGross(max);
          continue;
        }
        hash.update(stueck);
        yield stueck;
      }
    }, ziel);
    if (zuGross) throw new ZuGross(max);
    if (kopf.length < KOPF_BYTES) {
      max = grenze(kopf);
      if (groesse > max) throw new ZuGross(max);
    }
  } catch (err) {
    await unlink(pfad).catch(() => undefined);
    throw err;
  }
  return { pfad, sha256: hash.digest('hex'), groesse, kopf };
}

/** Moves a temporary file into the store. Existing content stays; the copy is removed. */
export async function uebernehmen(root: string, tmp: string, sha256: string): Promise<void> {
  const ziel = dateiPfad(root, sha256);
  await mkdir(join(ziel, '..'), { recursive: true });
  try {
    await stat(ziel);
    await unlink(tmp);
  } catch {
    await rename(tmp, ziel);
  }
}

/** Stores a buffer (e.g. an image variant) and returns its SHA-256. */
export async function speichern(root: string, inhalt: Buffer): Promise<string> {
  const sha256 = createHash('sha256').update(inhalt).digest('hex');
  const ziel = dateiPfad(root, sha256);
  await mkdir(join(ziel, '..'), { recursive: true });
  try {
    await stat(ziel);
  } catch {
    const tmp = `${ziel}.${randomUUID()}.tmp`;
    await writeFile(tmp, inhalt, { mode: 0o640 });
    await rename(tmp, ziel);
  }
  return sha256;
}

/** Hashes a file and moves it into the store. */
export async function dateiUebernehmen(
  root: string,
  pfad: string,
): Promise<{ sha256: string; groesse: number }> {
  const hash = createHash('sha256');
  await pipeline(createReadStream(pfad), async function (quelle) {
    for await (const stueck of quelle) hash.update(stueck as Buffer);
  });
  const sha256 = hash.digest('hex');
  const { size } = await stat(pfad);
  await uebernehmen(root, pfad, sha256);
  return { sha256, groesse: size };
}

export async function entfernen(root: string, sha256: string): Promise<void> {
  await unlink(dateiPfad(root, sha256)).catch((err: NodeJS.ErrnoException) => {
    if (err.code !== 'ENOENT') throw err;
  });
}

/** Scratch folder of the worker on the media volume; removed by the caller. */
export async function arbeitsordner(root: string): Promise<string> {
  const ordner = join(root, 'arbeit', randomUUID());
  await mkdir(ordner, { recursive: true });
  return ordner;
}

/** Removes leftovers of aborted uploads and jobs older than `alterMs`. */
export async function resteEntfernen(root: string, alterMs: number): Promise<number> {
  let n = 0;
  const grenze = Date.now() - alterMs;
  for (const unter of ['eingang', 'arbeit']) {
    const ordner = join(root, unter);
    const eintraege = await readdir(ordner).catch(() => [] as string[]);
    for (const name of eintraege) {
      const pfad = join(ordner, name);
      const info = await stat(pfad).catch(() => null);
      if (info && info.mtimeMs < grenze) {
        await rm(pfad, { recursive: true, force: true });
        n++;
      }
    }
  }
  return n;
}
