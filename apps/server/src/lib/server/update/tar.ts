// Unpacks the update package (tar from build.sh --update or --agent) into a folder. Only the
// expected files as regular entries, each once and within its size limit; anything else
// (paths, links, devices, other names) rejects the package. No dependency: ustar headers
// are 512-byte blocks with the size in octal.
import { createWriteStream } from 'node:fs';
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { PaketFehler } from './paket.ts';

/** Size of a tar header and of the padding. */
export const TAR_BLOCK = 512;
const BLOCK = TAR_BLOCK;

function text(kopf: Buffer, von: number, laenge: number): string {
  const teil = kopf.subarray(von, von + laenge);
  const ende = teil.indexOf(0);
  return teil.subarray(0, ende === -1 ? teil.length : ende).toString('utf8');
}

function pruefsummeStimmt(kopf: Buffer): boolean {
  const soll = parseInt(text(kopf, 148, 8).trim() || 'x', 8);
  let summe = 0;
  for (let i = 0; i < BLOCK; i++) summe += i >= 148 && i < 156 ? 32 : kopf[i]!;
  return soll === summe;
}

/** Reads a tar header (one block); null at the end of the archive. */
export function tarKopf(kopf: Buffer): { name: string; typ: string; groesse: number } | null {
  if (kopf.every((b) => b === 0)) return null;
  if (!pruefsummeStimmt(kopf)) throw new PaketFehler('Paket ist kein gültiges tar-Archiv');
  const groesse = parseInt(text(kopf, 124, 12).trim() || '0', 8);
  const prefix = text(kopf, 345, 155);
  let name = text(kopf, 0, 100);
  if (prefix) name = `${prefix}/${name}`;
  if (!Number.isSafeInteger(groesse) || groesse < 0) throw new PaketFehler('Paket ist beschädigt');
  return { name: name.replace(/^\.\//, ''), typ: String.fromCharCode(kopf[156]!), groesse };
}

/**
 * Unpacks `datei` into `ziel`; `erlaubt` maps the allowed names to their size limit. Names in
 * `optional` may be missing, all others must be there.
 */
export async function tarAuspacken(
  datei: string,
  ziel: string,
  erlaubt: ReadonlyMap<string, number>,
  optional: ReadonlySet<string> = new Set(),
): Promise<void> {
  const fh = await open(datei, 'r');
  try {
    const gesehen = new Set<string>();
    let pos = 0;
    for (;;) {
      const kopf = Buffer.alloc(BLOCK);
      const { bytesRead } = await fh.read(kopf, 0, BLOCK, pos);
      if (bytesRead < BLOCK) throw new PaketFehler('Paket ist unvollständig');
      pos += BLOCK;
      const k = tarKopf(kopf);
      if (!k) break; // end of archive
      const { name, typ, groesse } = k;
      if (typ !== '0' && typ !== '\0') {
        throw new PaketFehler(`Paket enthält „${name}“, das keine Datei ist`);
      }
      const max = erlaubt.get(name);
      if (max === undefined)
        throw new PaketFehler(`Paket enthält eine unerwartete Datei „${name}“`);
      if (gesehen.has(name)) throw new PaketFehler(`„${name}“ steht doppelt im Paket`);
      if (groesse > max) throw new PaketFehler(`„${name}“ ist zu groß`);
      gesehen.add(name);
      await new Promise<void>((resolve, reject) => {
        const aus = createWriteStream(join(ziel, name), { flags: 'wx', mode: 0o640 });
        aus.on('error', reject);
        aus.on('finish', resolve);
        if (groesse === 0) {
          aus.end();
          return;
        }
        const ein = fh.createReadStream({ start: pos, end: pos + groesse - 1, autoClose: false });
        ein.on('error', reject);
        ein.pipe(aus);
      });
      pos += Math.ceil(groesse / BLOCK) * BLOCK;
    }
    for (const name of erlaubt.keys()) {
      if (!gesehen.has(name) && !optional.has(name))
        throw new PaketFehler(`„${name}“ fehlt im Paket`);
    }
  } finally {
    await fh.close();
  }
}
