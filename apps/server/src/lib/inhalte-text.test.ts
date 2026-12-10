import { describe, expect, it } from 'vitest';
import { dauerText, kalenderText, nameAusDatei, tageText, zeitText } from './inhalte-text.ts';

describe('Texte für Inhalte', () => {
  it('Dauer in Sekunden oder Minuten', () => {
    expect(dauerText(10_000)).toBe('10 s');
    expect(dauerText(125_400)).toBe('2:05 min');
    expect(dauerText(null)).toBe('–');
  });

  it('Tage zusammengefasst', () => {
    expect(tageText([1, 2, 3, 4, 5, 6, 7])).toBe('täglich');
    expect(tageText([5, 4, 3, 2, 1])).toBe('Mo–Fr');
    expect(tageText([6, 7])).toBe('Sa–So');
    expect(tageText([1, 3])).toBe('Mo, Mi');
  });

  it('Uhrzeit mit Mitternacht als 24:00', () => {
    expect(zeitText('07:00', '22:00')).toBe('07:00–22:00 Uhr');
    expect(zeitText('18:00', '00:00')).toBe('18:00–24:00 Uhr');
  });

  it('Name aus dem Dateinamen', () => {
    expect(nameAusDatei('Plakat_Premiere.final.JPG')).toBe('Plakat Premiere.final');
    expect(nameAusDatei('trailer.mp4')).toBe('trailer');
    expect(nameAusDatei('.png')).toBe('.png');
  });
});

describe('kalenderText', () => {
  it('nennt Wochentag und Datum deutsch, ohne führende Nullen', () => {
    expect(kalenderText('2027-01-23')).toBe('Sa, 23.1.2027');
    expect(kalenderText('2026-12-24')).toBe('Do, 24.12.2026');
  });
});
