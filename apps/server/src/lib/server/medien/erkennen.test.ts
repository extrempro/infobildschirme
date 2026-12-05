import { describe, expect, it } from 'vitest';
import { erkennen } from './erkennen.ts';

const kopf = (...teile: (number[] | string)[]) =>
  Uint8Array.from(
    teile.flatMap((t) => (typeof t === 'string' ? [...t].map((c) => c.charCodeAt(0)) : t)),
  );

describe('erkennen (am Inhalt, nicht an der Endung)', () => {
  it('Bilder', () => {
    expect(erkennen(kopf([0xff, 0xd8, 0xff, 0xe0], [0, 0, 0, 0, 0, 0, 0, 0]))).toEqual({
      art: 'bild',
      mime: 'image/jpeg',
    });
    expect(
      erkennen(kopf([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], [0, 0, 0, 0]))?.mime,
    ).toBe('image/png');
    expect(erkennen(kopf('RIFF', [1, 2, 3, 4], 'WEBP'))?.mime).toBe('image/webp');
  });

  it('Videos', () => {
    expect(erkennen(kopf([0, 0, 0, 0x20], 'ftyp', 'isom'))).toEqual({
      art: 'video',
      mime: 'video/mp4',
    });
    expect(erkennen(kopf([0, 0, 0, 0x14], 'ftyp', 'qt  '))?.mime).toBe('video/quicktime');
    expect(erkennen(kopf([0x1a, 0x45, 0xdf, 0xa3], [0, 0, 0, 0, 0, 0, 0, 0]))?.mime).toBe(
      'video/webm',
    );
  });

  it('lehnt anderes ab: HEIC, Text, SVG, PDF, zu kurz', () => {
    expect(erkennen(kopf([0, 0, 0, 0x18], 'ftyp', 'heic'))).toBeNull();
    expect(erkennen(kopf('Das ist nur Text'))).toBeNull();
    expect(erkennen(kopf('<svg xmlns="http'))).toBeNull();
    expect(erkennen(kopf('%PDF-1.7 abcdefg'))).toBeNull();
    expect(erkennen(kopf([0xff, 0xd8, 0xff]))).toBeNull();
  });
});
