import { describe, expect, it } from 'vitest';
import {
  MAX_HAUPTBEREICHE,
  activeItem,
  buildNav,
  currentSub,
  gruppiert,
  isCurrent,
} from './nav.ts';

describe('Navigation', () => {
  it('zeigt Bereiche nur mit dem Recht (weglassen statt ausgrauen)', () => {
    expect(
      buildNav({ verwaltung: false, bildschirme: false, inhalte: false }).map((i) => i.label),
    ).toEqual(['Übersicht']);
    expect(
      buildNav({ verwaltung: false, bildschirme: true, inhalte: false }).map((i) => i.label),
    ).toEqual(['Übersicht', 'Bildschirme']);
    expect(
      buildNav({ verwaltung: true, bildschirme: true, inhalte: true }).map((i) => i.label),
    ).toEqual(['Übersicht', 'Bildschirme', 'Inhalte', 'Zeitpläne', 'Verwaltung']);
  });

  it('Inhalte und Zeitpläne für die Redaktion', () => {
    const nav = buildNav({ verwaltung: false, bildschirme: true, inhalte: true });
    expect(nav.map((i) => i.label)).toEqual(['Übersicht', 'Bildschirme', 'Inhalte', 'Zeitpläne']);
    expect(nav[2]!.sub?.map((s) => s.label)).toEqual([
      'Playlists',
      'Kampagnen',
      'Hinweise',
      'Medien',
      'Seiten',
      'Fußleisten',
      'Vorlagen',
      'Wegweiser',
    ]);
  });

  it('Koppeln und Gruppen nur für die Verwaltung', () => {
    const red = buildNav({ verwaltung: false, bildschirme: true, inhalte: false })[1]!;
    expect(red.sub?.map((s) => s.label)).toEqual(['Liste']);
    const it = buildNav({ verwaltung: true, bildschirme: true, inhalte: true })[1]!;
    expect(it.sub?.map((s) => s.label)).toEqual(['Liste', 'Bildschirmgruppen', 'Flotte']);
  });

  it('markiert den passendsten Unterbereich', () => {
    const sub = buildNav({ verwaltung: true, bildschirme: true, inhalte: true })[1]!.sub!;
    expect(currentSub(sub, '/bildschirme/gruppen')?.label).toBe('Bildschirmgruppen');
    expect(currentSub(sub, '/bildschirme/1234')?.label).toBe('Liste');
    expect(currentSub(sub, '/bildschirme/flotte')?.label).toBe('Flotte');
  });

  it('hat höchstens fünf Hauptbereiche', () => {
    expect(
      buildNav({ verwaltung: true, bildschirme: true, inhalte: true }).length,
    ).toBeLessThanOrEqual(MAX_HAUPTBEREICHE);
  });

  it('findet den aktiven Hauptbereich', () => {
    const nav = buildNav({ verwaltung: true, bildschirme: true, inhalte: true });
    expect(activeItem(nav, '/')?.label).toBe('Übersicht');
    expect(activeItem(nav, '/verwaltung/benutzer/x')?.label).toBe('Verwaltung');
    expect(activeItem(nav, '/konto')).toBeUndefined();
    expect(isCurrent({ href: '/verwaltung/benutzer', label: '' }, '/verwaltung/benutzer/1')).toBe(
      true,
    );
  });
});

describe('Funktionen im Menü', () => {
  it('Seiten und Wegweiser nur, wenn ein Bereich sie hat', () => {
    const sub = buildNav({
      verwaltung: false,
      bildschirme: false,
      inhalte: true,
      seiten: false,
      wegweiser: false,
    })
      .find((i) => i.label === 'Inhalte')!
      .sub!.map((i) => i.label);
    expect(sub).not.toContain('Seiten');
    expect(sub).not.toContain('Wegweiser');
  });

  it('Kampagnen nur mit Inhaltsrecht in einem Bereich mit Kampagnen', () => {
    const sub = (kampagnen?: boolean) =>
      buildNav({ verwaltung: false, bildschirme: false, inhalte: true, kampagnen })
        .find((i) => i.label === 'Inhalte')!
        .sub!.map((i) => i.label);
    expect(sub(true)).toContain('Kampagnen');
    expect(sub(false)).not.toContain('Kampagnen');
  });
});

describe('gruppiert', () => {
  it('fasst Verwaltung und Inhalte in Gruppen, Bildschirme in eine Leiste ohne Überschrift', () => {
    const nav = buildNav({ verwaltung: true, bildschirme: true, inhalte: true });
    const v = nav.find((i) => i.label === 'Verwaltung')!;
    expect(gruppiert(v.sub!).map((g) => [g.titel, g.items.length])).toEqual([
      ['Zugang', 5],
      ['Haus', 3],
      ['Technik', 4],
    ]);
    // Inhalte (0.128.0): what runs when, what it is made of, what stays
    expect(
      gruppiert(nav.find((i) => i.label === 'Inhalte')!.sub!).map((g) => [g.titel, g.items.length]),
    ).toEqual([
      ['Planen', 3],
      ['Bausteine', 4],
      ['Dauerhaft', 1],
    ]);
    // without a function the item drops, the group stays when it has others
    const ohne = buildNav({
      verwaltung: false,
      bildschirme: true,
      inhalte: true,
      wegweiser: false,
    });
    expect(gruppiert(ohne[2]!.sub!).map((g) => g.titel)).toEqual(['Planen', 'Bausteine']);
    // Bildschirme (0.130.0): side bar for the IT, one group without heading
    expect(
      gruppiert(nav.find((i) => i.label === 'Bildschirme')!.sub!).map((g) => [
        g.titel,
        g.items.length,
      ]),
    ).toEqual([['', 3]]);
    // the editorial team has only „Liste“: no side bar
    const red = buildNav({ verwaltung: false, bildschirme: true, inhalte: true });
    expect(gruppiert(red[1]!.sub!)).toEqual([]);
  });
});

describe('Wegweiser schalten (0.74.0)', () => {
  it('nur ein Hauptbereich „Wegweiser“, keine Übersicht', () => {
    const items = buildNav({
      verwaltung: false,
      bildschirme: false,
      inhalte: false,
      schmal: { wegweiser: true, hinweise: false },
    });
    expect(items).toEqual([{ href: '/inhalte/wegweiser', label: 'Wegweiser' }]);
    expect(
      buildNav({
        verwaltung: false,
        bildschirme: false,
        inhalte: false,
        schmal: { wegweiser: true, hinweise: true },
      }).map((i) => i.label),
    ).toEqual(['Hinweise', 'Wegweiser']);
    expect(activeItem(items, '/inhalte/wegweiser/abc')?.label).toBe('Wegweiser');
  });
});
