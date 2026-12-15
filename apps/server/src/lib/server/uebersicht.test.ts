import { describe, expect, it } from 'vitest';
import type { FlotteZeile } from './flotte.ts';
import { kaestchenAus, kurzDatum, leisteAus, minuteZuWand } from './uebersicht.ts';
import type { Stueck } from './zeitplan-ansicht.ts';

const st = (von: number, bis: number, ebene: Stueck['ebene'], text: string): Stueck => {
  const z = (m: number) =>
    `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  return { von, bis, vonZeit: z(von), bisZeit: z(bis), ebene, text };
};

describe('leisteAus', () => {
  const tag = [
    st(0, 600, 'abschaltzeit', 'Abschaltzeit'),
    st(600, 1080, 'fest', '„Foyer Tag“'),
    st(1080, 1200, 'sonder', '„Einlass“'),
    st(1200, 1440, 'fest', '„Foyer Abend“'),
  ];
  it('schneidet auf 6 bis 24 Uhr zu und rechnet in Prozent', () => {
    const l = leisteAus(tag, 1440, 19 * 60 + 30);
    expect(l.stuecke[0]).toMatchObject({ links: 0, ebene: 'abschaltzeit' });
    expect(l.stuecke[0]!.breite).toBeCloseTo((4 / 18) * 100);
    expect(l.stuecke.at(-1)!.links + l.stuecke.at(-1)!.breite).toBeCloseTo(100);
    expect(l.jetzt).toBeCloseTo((13.5 / 18) * 100);
  });
  it('sagt, was jetzt läuft und was danach kommt', () => {
    const l = leisteAus(tag, 1440, 19 * 60);
    expect(l.jetztText).toBe('„Einlass“ bis 20:00');
    expect(l.danachText).toBe('ab 20:00 „Foyer Abend“');
    const spaet = leisteAus(tag, 1440, 23 * 60);
    expect(spaet.jetztText).toBe('„Foyer Abend“ bis Mitternacht');
    expect(spaet.danachText).toBeNull();
  });
  it('vor 6 Uhr keine Jetzt-Linie, aber ein Satz', () => {
    const l = leisteAus(tag, 1440, 5 * 60);
    expect(l.jetzt).toBeNull();
    expect(l.jetztText).toBe('Abschaltzeit bis 10:00');
  });
  it('Sommerzeit: Wanduhrzeit nach der Umstellung', () => {
    expect(minuteZuWand(60, 1380)).toBe(60);
    expect(minuteZuWand(120, 1380)).toBe(180);
    expect(minuteZuWand(1380, 1380)).toBe(1440);
    expect(minuteZuWand(170, 1500)).toBe(170);
    expect(minuteZuWand(1500, 1500)).toBe(1440);
    // spring: 6:00 wall clock is elapsed minute 300
    const l = leisteAus(
      [st(0, 300, 'abschaltzeit', 'Abschaltzeit'), st(300, 1380, 'fest', 'A')],
      1380,
      6 * 60,
    );
    expect(l.stuecke).toHaveLength(1);
    expect(l.stuecke[0]).toMatchObject({ links: 0, breite: 100 });
  });
});

describe('kaestchenAus', () => {
  const z = (teil: Partial<FlotteZeile>): FlotteZeile =>
    ({
      id: 'x',
      kuerzel: 'S-01',
      name: 'Foyer',
      status: 'online',
      statusText: 'Online',
      hinweise: [],
      display: { steuerbar: true, aus: false, steuerung: null, eingangSoll: null, korrektur: null },
      ...teil,
    }) as FlotteZeile;
  it('Status mit Text, Display aus als eigener Zustand', () => {
    expect(kaestchenAus(z({}))).toMatchObject({ status: 'online', text: 'Online' });
    expect(
      kaestchenAus(z({ status: 'warnung', statusText: 'Warnung', hinweise: ['Temperatur 71 °C'] })),
    ).toMatchObject({ status: 'warnung', text: 'Warnung: Temperatur 71 °C' });
    expect(
      kaestchenAus(
        z({
          display: {
            steuerbar: true,
            aus: true,
            steuerung: null,
            eingangSoll: null,
            korrektur: null,
          },
        }),
      ),
    ).toMatchObject({
      status: 'aus',
      text: 'Display aus',
    });
    // offline stays offline even with the display switched off
    expect(
      kaestchenAus(
        z({
          status: 'offline',
          statusText: 'Offline',
          display: {
            steuerbar: true,
            aus: true,
            steuerung: null,
            eingangSoll: null,
            korrektur: null,
          },
        }),
      ).status,
    ).toBe('offline');
  });
});

describe('kurzDatum', () => {
  it('deutsch und kurz', () => {
    expect(kurzDatum('2027-01-23')).toBe('23.1.');
    expect(kurzDatum('2026-12-05')).toBe('5.12.');
  });
});
