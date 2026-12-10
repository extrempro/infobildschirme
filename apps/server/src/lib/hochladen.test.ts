import { describe, expect, it } from 'vitest';
import { bildHinweise, dateiFehler, groesseText } from './hochladen.ts';

const g = { bildMb: 50, videoMb: 2048 };

describe('dateiFehler', () => {
  it('Art und Größe', () => {
    expect(dateiFehler({ type: 'image/png', size: 10 }, g)).toBeNull();
    expect(dateiFehler({ type: 'video/mp4', size: 60 * 1024 * 1024 }, g)).toBeNull();
    expect(dateiFehler({ type: 'application/pdf', size: 10 }, g)).toContain('Nur Bilder');
    expect(dateiFehler({ type: 'image/png', size: 0 }, g)).toBe('Die Datei ist leer.');
    expect(dateiFehler({ type: 'image/png', size: 51 * 1024 * 1024 }, g)).toBe(
      'Die Datei ist größer als 50 MB.',
    );
    expect(dateiFehler({ type: 'video/mp4', size: 3000 * 1024 * 1024 }, g)).toBe(
      'Die Datei ist größer als 2.048 MB.',
    );
    // unknown type: the server decides
    expect(dateiFehler({ type: '', size: 10 }, g)).toBeNull();
  });
});

describe('bildHinweise', () => {
  it('groß genug und fast quadratisch: nichts', () => {
    expect(bildHinweise(2400, 2200)).toEqual([]);
  });
  it('Querbild groß genug: nur der schmale Ausschnitt', () => {
    expect(bildHinweise(3840, 2160)).toEqual([expect.stringContaining('Querbild')]);
  });
  it('Querbild zu klein fürs Hochformat', () => {
    expect(bildHinweise(1920, 1080)).toEqual([
      'Für das Hochformat zu klein: wirkt dort unscharf.',
      expect.stringContaining('Querbild'),
    ]);
  });
  it('klein in beiden Formaten', () => {
    expect(bildHinweise(800, 600)[0]).toContain('beiden Formaten');
  });
  it('Hochbild', () => {
    expect(bildHinweise(2160, 3840)).toEqual([expect.stringContaining('Hochbild')]);
  });
});

it('groesseText', () => {
  expect(groesseText(500)).toBe('1 KB');
  expect(groesseText(830 * 1024)).toBe('830 KB');
  expect(groesseText(2.44 * 1024 * 1024)).toBe('2,4 MB');
});
