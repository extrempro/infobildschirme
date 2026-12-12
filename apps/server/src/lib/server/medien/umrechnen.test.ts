import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { dateiPfad, speichern } from './ablage.ts';
import {
  ausschnitt,
  BILDSCHIRM,
  hochFilter,
  LOGO_PX,
  logoUmrechnen,
  MedienFehler,
} from './umrechnen.ts';

describe('ausschnitt (Fokuspunkt)', () => {
  const quelle = { breite: 3000, hoehe: 2000 };

  it('füllt das Querformat und zentriert ohne Fokus-Verschiebung', () => {
    expect(ausschnitt(quelle, BILDSCHIRM.quer, { x: 0.5, y: 0.5 })).toEqual({
      breite: 1920,
      hoehe: 1280,
      links: 0,
      oben: 100,
    });
  });

  it('verschiebt das Hochformat zum Fokuspunkt und bleibt im Bild', () => {
    expect(ausschnitt(quelle, BILDSCHIRM.hoch, { x: 0.5, y: 0.5 })).toMatchObject({
      breite: 2880,
      hoehe: 1920,
      links: 900,
    });
    expect(ausschnitt(quelle, BILDSCHIRM.hoch, { x: 0, y: 0.5 }).links).toBe(0);
    expect(ausschnitt(quelle, BILDSCHIRM.hoch, { x: 1, y: 0.5 }).links).toBe(2880 - 1080);
  });

  it('vergrößert kleine Bilder auf Bildschirmgröße', () => {
    const a = ausschnitt({ breite: 800, hoehe: 600 }, BILDSCHIRM.quer, { x: 0.5, y: 0.5 });
    expect(a.breite).toBe(1920);
    expect(a.hoehe).toBe(1440);
    expect(a.oben).toBe(180);
  });
});

describe('hochFilter (Hochformat-Ausschnitt aus einem Video)', () => {
  it('skaliert auf volle Höhe und schneidet um den Fokuspunkt', () => {
    expect(hochFilter({ breite: 1920, hoehe: 1080 }, { x: 0.5, y: 0.5 })).toBe(
      'scale=3412:1920,crop=1080:1920:1167:0',
    );
    expect(hochFilter({ breite: 1920, hoehe: 1080 }, { x: 0, y: 0.5 })).toBe(
      'scale=3412:1920,crop=1080:1920:0:0',
    );
  });
  it('bleibt am Rand im Bild, auch nach dem Abrunden auf gerade Größen', () => {
    for (const x of [0.9, 0.99, 1]) {
      const m = /scale=(\d+):(\d+),crop=1080:1920:(\d+):(\d+)/.exec(
        hochFilter({ breite: 3840, hoehe: 2160 }, { x, y: 0.5 }),
      )!;
      expect(Number(m[3]) + 1080).toBeLessThanOrEqual(Number(m[1]));
      expect(Number(m[4]) + 1920).toBeLessThanOrEqual(Number(m[2]));
    }
  });
});

describe('logoUmrechnen', () => {
  async function mitAblage(fn: (root: string) => Promise<void>) {
    const root = await mkdtemp(join(tmpdir(), 'logo-'));
    try {
      await fn(root);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }

  it('rendert SVG verlustfrei als WebP mit LOGO_PX an der langen Seite', () =>
    mitAblage(async (root) => {
      const svg = Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="10"><rect width="40" height="10" fill="#123456"/></svg>',
      );
      const sha = await speichern(root, svg);
      const e = await logoUmrechnen(root, sha, 'image/svg+xml');
      expect([e.breite, e.hoehe]).toEqual([LOGO_PX, LOGO_PX / 4]);
      expect((await sharp(dateiPfad(root, e.sha256)).metadata()).format).toBe('webp');
    }));

  it('verkleinert große Rasterbilder, vergrößert kleine nicht', () =>
    mitAblage(async (root) => {
      const bild = (w: number, h: number) =>
        sharp({ create: { width: w, height: h, channels: 4, background: '#00000000' } })
          .png()
          .toBuffer();
      const gross = await logoUmrechnen(
        root,
        await speichern(root, await bild(3000, 1000)),
        'image/png',
      );
      expect([gross.breite, gross.hoehe]).toEqual([LOGO_PX, 341]);
      const klein = await logoUmrechnen(
        root,
        await speichern(root, await bild(200, 100)),
        'image/png',
      );
      expect([klein.breite, klein.hoehe]).toEqual([200, 100]);
    }));

  it('schneidet einen transparenten Rand ab', () =>
    mitAblage(async (root) => {
      // 400 × 400 with a 100 × 50 logo in the middle
      const innen = await sharp({
        create: { width: 100, height: 50, channels: 4, background: '#123456ff' },
      })
        .png()
        .toBuffer();
      const bild = await sharp({
        create: { width: 400, height: 400, channels: 4, background: '#00000000' },
      })
        .composite([{ input: innen, left: 150, top: 175 }])
        .png()
        .toBuffer();
      const e = await logoUmrechnen(root, await speichern(root, bild), 'image/png');
      expect([e.breite, e.hoehe]).toEqual([100, 50]);
      // SVG with empty space around the mark: the mark fills the long side
      const svg = Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect x="25" y="40" width="50" height="20" fill="#123456"/></svg>',
      );
      const s = await logoUmrechnen(root, await speichern(root, svg), 'image/svg+xml');
      expect(s.breite).toBe(LOGO_PX);
      expect(Math.abs(s.hoehe - LOGO_PX * 0.4)).toBeLessThanOrEqual(2);
    }));

  it('meldet unlesbare Dateien verständlich', () =>
    mitAblage(async (root) => {
      const sha = await speichern(root, Buffer.from('<svg><kaputt'));
      await expect(logoUmrechnen(root, sha, 'image/svg+xml')).rejects.toBeInstanceOf(MedienFehler);
    }));

  it('lädt aus einem SVG keine anderen Dateien nach', () =>
    mitAblage(async (root) => {
      const rot = await sharp({
        create: { width: 10, height: 10, channels: 3, background: '#ff0000' },
      })
        .png()
        .toBuffer();
      const fremd = await speichern(root, rot);
      const svg = Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="10" height="10"><image width="10" height="10" xlink:href="${fremd}"/></svg>`,
      );
      // the other file is not drawn: the picture stays fully transparent
      const e = await logoUmrechnen(root, await speichern(root, svg), 'image/svg+xml');
      const { isOpaque, channels } = await sharp(dateiPfad(root, e.sha256)).stats();
      expect(isOpaque).toBe(false);
      expect(channels[3]!.max).toBe(0);
    }));
});
