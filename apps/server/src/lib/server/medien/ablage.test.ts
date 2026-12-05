import { mkdtemp, readdir, rm, stat, utimes, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  dateiPfad,
  empfangen,
  medienPfad,
  resteEntfernen,
  speichern,
  uebernehmen,
  ZuGross,
} from './ablage.ts';

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'ablage-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const strom = (...teile: string[]) => Readable.from(teile.map((t) => Buffer.from(t)));

describe('Medienablage', () => {
  it('speichert nach SHA-256 und legt gleiche Inhalte nur einmal ab', async () => {
    const a = await empfangen(root, strom('Hallo ', 'Welt, das ist ein Test.'), () => 1000);
    expect(a.sha256).toBe('2f7f758c2e09c3c49f2c8f8ccc193501daf51005e0716e090c4f6a2d0e00c9c5');
    expect(a.groesse).toBe(29);
    expect(Buffer.from(a.kopf).toString()).toBe('Hallo Welt, das ');
    await uebernehmen(root, a.pfad, a.sha256);
    const b = await empfangen(root, strom('Hallo Welt, das ist ein Test.'), () => 1000);
    expect(b.sha256).toBe(a.sha256);
    await uebernehmen(root, b.pfad, b.sha256);
    expect((await stat(dateiPfad(root, a.sha256))).size).toBe(29);
    expect(await readdir(join(root, 'eingang'))).toEqual([]);
  });

  it('bricht bei Überschreitung der Grenze ab und räumt auf', async () => {
    await expect(
      empfangen(root, strom('x'.repeat(20), 'y'.repeat(20)), () => 30),
    ).rejects.toBeInstanceOf(ZuGross);
    expect(await readdir(join(root, 'eingang'))).toEqual([]);
  });

  it('nutzt die Grenze je Art aus den ersten Bytes', async () => {
    const grenzen: number[] = [];
    await empfangen(root, strom('ABCDEFGHIJKLMNOPQRSTUVWXYZ'), (kopf) => {
      grenzen.push(kopf.length);
      return 100;
    });
    expect(grenzen).toEqual([16]);
  });

  it('weist ungültige Prüfsummen als Pfad ab', () => {
    expect(() => dateiPfad(root, '../../etc/passwd')).toThrow();
    expect(dateiPfad(root, 'a'.repeat(64))).toBe(join(root, 'dateien', 'aa', 'a'.repeat(64)));
  });

  it('speichert Puffer und entfernt alte Reste', async () => {
    const sha = await speichern(root, Buffer.from('Variante'));
    expect((await stat(dateiPfad(root, sha))).isFile()).toBe(true);
    await mkdir(join(root, 'eingang'), { recursive: true });
    const alt = join(root, 'eingang', 'alt.part');
    const neu = join(root, 'eingang', 'neu.part');
    await writeFile(alt, 'x');
    await writeFile(neu, 'x');
    const gestern = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    await utimes(alt, gestern, gestern);
    expect(await resteEntfernen(root, 24 * 60 * 60 * 1000)).toBe(1);
    expect(await readdir(join(root, 'eingang'))).toEqual(['neu.part']);
  });

  it('MEDIEN_PFAD ist optional', () => {
    expect(medienPfad({})).toBeNull();
    expect(medienPfad({ MEDIEN_PFAD: '/data/medien' })).toBe('/data/medien');
  });
});
