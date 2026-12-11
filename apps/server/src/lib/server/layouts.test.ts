import { describe, expect, it } from 'vitest';
import { layoutAus } from './layouts.ts';

const formular = (werte: [string, string][]) => {
  const f = new FormData();
  for (const [k, v] of werte) f.append(k, v);
  return f;
};

describe('layoutAus', () => {
  it('liest Layout, Seitenleiste und Fußleiste', () => {
    expect(
      layoutAus(
        formular([
          ['layout', 'seitenleiste'],
          ['seite', 'woche'],
          ['fuss', 'logo'],
          ['fuss', 'uhr'],
          ['fuss', 'unbekannt'],
        ]),
      ),
    ).toEqual({ layout: 'seitenleiste', seite: 'woche', fuss: ['uhr', 'logo'] });
  });
  it('Vollbild braucht keine Fußleiste; ohne Layout oder mit leerer Fußleiste ein Fehler', () => {
    expect(layoutAus(formular([['layout', 'vollbild']]))).toEqual({
      layout: 'vollbild',
      seite: 'heute',
      fuss: [],
    });
    expect(() => layoutAus(formular([]))).toThrow('Wähle ein Layout.');
    expect(() => layoutAus(formular([['layout', 'vollbild_fuss']]))).toThrow(/Fußleiste/);
  });
});
