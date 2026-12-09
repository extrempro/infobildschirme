import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dateiPfad } from '../medien/ablage.ts';
import { ausschnitteErzeugen, BildFehler, FOKUS_BILD } from './bilder.ts';

let root: string;
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'spielplan-bilder-'));
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

const bild = (breite: number, hoehe: number, format: 'jpeg' | 'png' | 'gif' = 'jpeg') =>
  sharp({ create: { width: breite, height: hoehe, channels: 3, background: '#3355aa' } })
    .toFormat(format)
    .toBuffer();

describe('ausschnitteErzeugen', () => {
  it('schneidet beide Bildbereiche der Vorlage „Fokus“ als WebP', async () => {
    const a = await ausschnitteErzeugen(root, await bild(2400, 1600));
    expect([a.breite, a.hoehe]).toEqual([2400, 1600]);
    for (const art of ['quer', 'hoch'] as const) {
      const v = a[art];
      expect([v.breite, v.hoehe]).toEqual([FOKUS_BILD[art].breite, FOKUS_BILD[art].hoehe]);
      const meta = await sharp(await readFile(dateiPfad(root, v.sha256))).metadata();
      expect([meta.format, meta.width, meta.height]).toEqual(['webp', v.breite, v.hoehe]);
    }
  });

  it('vergrößert kleine Bilder ohne Verzerrung', async () => {
    const a = await ausschnitteErzeugen(root, await bild(300, 200, 'png'));
    expect([a.quer.breite, a.quer.hoehe]).toEqual([730, 1080]);
  });

  it('lehnt fremde Formate und kaputte Daten ab', async () => {
    await expect(ausschnitteErzeugen(root, await bild(100, 100, 'gif'))).rejects.toThrow(
      BildFehler,
    );
    await expect(ausschnitteErzeugen(root, Buffer.from('<html>kein Bild</html>'))).rejects.toThrow(
      'nicht lesbar',
    );
  });
});
