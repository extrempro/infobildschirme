import { describe, expect, it } from 'vitest';
import {
  dateiname,
  kuerzelNummer,
  medienHinweise,
  MEDIEN_SCHRITT,
  sucheLesen,
  zuschnitt,
} from './medien-liste.ts';

describe('sucheLesen', () => {
  it('liest geprüfte Werte, Unbekanntes fällt auf die Vorgabe', () => {
    expect(sucheLesen(new URLSearchParams(''))).toEqual({
      q: '',
      filter: 'alle',
      sort: 'neu',
      anzahl: MEDIEN_SCHRITT,
      ansicht: 'raster',
    });
    expect(
      sucheLesen(
        new URLSearchParams('q=  Plakat &filter=unbenutzt&sort=groesse&anzahl=80&ansicht=liste'),
      ),
    ).toEqual({ q: 'Plakat', filter: 'unbenutzt', sort: 'groesse', anzahl: 80, ansicht: 'liste' });
    const s = sucheLesen(new URLSearchParams('filter=x&sort=;drop&anzahl=-3&ansicht=wand'));
    expect([s.filter, s.sort, s.anzahl, s.ansicht]).toEqual(['alle', 'neu', 40, 'raster']);
    expect(sucheLesen(new URLSearchParams('anzahl=999999')).anzahl).toBe(2000);
    expect(sucheLesen(new URLSearchParams(`q=${'a'.repeat(300)}`)).q).toHaveLength(100);
  });
});

describe('kuerzelNummer', () => {
  it('erkennt M-12, m12 und 12', () => {
    expect(kuerzelNummer('M-12')).toBe(12);
    expect(kuerzelNummer('m12')).toBe(12);
    expect(kuerzelNummer(' 12 ')).toBe(12);
    expect(kuerzelNummer('Plakat 12')).toBeNull();
    expect(kuerzelNummer('')).toBeNull();
  });
});

describe('zuschnitt', () => {
  it('16:9 passt ins Querformat, im Hochformat fällt links und rechts weg', () => {
    expect(zuschnitt(1920, 1080, 'quer')).toEqual({ anteil: 0, seiten: null });
    const h = zuschnitt(1920, 1080, 'hoch');
    expect(h.seiten).toBe('links und rechts');
    expect(h.anteil).toBeCloseTo(1 - 81 / 256, 5);
  });
  it('ein quadratisches Bild verliert im Querformat oben und unten', () => {
    const q = zuschnitt(1000, 1000, 'quer');
    expect(q.seiten).toBe('oben und unten');
    expect(q.anteil).toBeCloseTo(0.4375, 4);
  });
});

describe('medienHinweise', () => {
  const leer = { breite: 1920, hoehe: 1080, nutzbar_bis: null, kampagnen_ende: [] };
  it('starker Zuschnitt und kleines Original', () => {
    const h = medienHinweise({ art: 'bild' }, { ...leer, breite: 800, hoehe: 800 }, '2027-01-10');
    expect(h).toHaveLength(3);
    expect(h[0]).toMatch(/Im Querformat fällt 44 %/);
    expect(h[2]).toMatch(/800 Pixeln/);
  });
  it('Videos bekommen keine Bild-Hinweise', () => {
    expect(
      medienHinweise({ art: 'video' }, { ...leer, breite: 640, hoehe: 640 }, '2027-01-10'),
    ).toEqual([]);
  });
  it('Nutzbar bis: vorbei, bald, Kampagne läuft länger', () => {
    expect(
      medienHinweise({ art: 'video' }, { ...leer, nutzbar_bis: '2027-01-09' }, '2027-01-10')[0],
    ).toMatch(/ist vorbei/);
    expect(
      medienHinweise({ art: 'video' }, { ...leer, nutzbar_bis: '2027-01-10' }, '2027-01-10')[0],
    ).toMatch(/\(heute\)/);
    expect(
      medienHinweise({ art: 'video' }, { ...leer, nutzbar_bis: '2027-01-24' }, '2027-01-10')[0],
    ).toMatch(/14 Tage/);
    expect(
      medienHinweise({ art: 'video' }, { ...leer, nutzbar_bis: '2027-01-25' }, '2027-01-10'),
    ).toEqual([]);
    const k = medienHinweise(
      { art: 'video' },
      { ...leer, nutzbar_bis: '2027-03-01', kampagnen_ende: ['2027-02-01', '2027-04-30'] },
      '2027-01-10',
    );
    expect(k).toEqual([
      'Eine Kampagne läuft bis 30.4.2027, das Medium ist aber nur bis 1.3.2027 nutzbar.',
    ]);
  });
});

describe('dateiname', () => {
  it('nimmt den Namen, entfernt Sonderzeichen und setzt die Endung', () => {
    expect(dateiname('Plakat Produktion X', 'image/png')).toBe('Plakat Produktion X.png');
    expect(dateiname('A/B: „Test“ #1', 'video/mp4')).toBe('A B Test 1.mp4');
    expect(dateiname('///', 'image/jpeg')).toBe('medium.jpg');
    expect(dateiname('x', 'application/zip')).toBe('x.bin');
    expect(dateiname('ä'.repeat(150), 'image/webp')).toBe(`${'ä'.repeat(100)}.webp`);
  });
});
