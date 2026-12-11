import { describe, expect, it } from 'vitest';
import {
  einblendungSchema,
  grunddatenSchema,
  type Kampagne,
  kampagnenKuerzel,
  kampagnePruefen,
  materialSchema,
  naechsteNacht,
  type PruefDaten,
  verteilungSchema,
} from './kampagnen.ts';

const U = '00000000-0000-4000-8000-000000000001';

const kampagne = (k: Partial<Kampagne> = {}): Kampagne => ({
  id: U,
  nummer: 3,
  bereich_id: U,
  produktion_id: U,
  produktion: 'Produktion X',
  produktion_untertitel: null,
  produktion_aktiv: true,
  status: 'entwurf',
  start: '2027-01-10',
  ende: null,
  rechte_bis: '2027-06-30',
  quer_medium_id: U,
  hochformat: 'ausschnitt',
  hoch_medium_id: null,
  einblendung: 'termine',
  einblendung_text: null,
  kartenstatus: true,
  gruppen: [U],
  haeufigkeit: 3,
  tageszeit: 'ganztags',
  verteilung: 'sofort',
  aktiv_ab: null,
  veroeffentlicht_am: null,
  beendet_am: null,
  beendet_grund: null,
  letzte_vorstellung: '2027-03-01',
  termine: 4,
  ...k,
});
const daten = (d: Partial<PruefDaten> = {}): PruefDaten => ({
  quer: { id: U, art: 'bild', status: 'fertig', quer: true, hoch: true },
  hoch: null,
  hochBildschirme: [],
  andere: 0,
  heute: '2027-01-13',
  ...d,
});

describe('kampagnePruefen', () => {
  it('vollständig: keine Hinweise', () => {
    expect(kampagnePruefen(kampagne(), daten())).toEqual([]);
  });
  it('Fehlendes ist rot und nennt den Schritt', () => {
    const h = kampagnePruefen(
      kampagne({
        quer_medium_id: null,
        rechte_bis: null,
        gruppen: [],
        termine: 0,
        hochformat: 'datei',
      }),
      daten({ quer: null }),
    );
    expect(h.map((x) => [x.schwere, x.schritt, x.text])).toEqual([
      ['fehler', 'grunddaten', 'Die Produktion hat keine kommenden Vorstellungen.'],
      ['fehler', 'material', 'Das Querformat fehlt.'],
      ['fehler', 'material', 'Die Datei im Hochformat fehlt.'],
      ['fehler', 'material', '„Rechte bis“ fehlt.'],
      ['fehler', 'verteilung', 'Wähle mindestens eine Gruppe.'],
    ]);
  });
  it('abgelaufene Rechte, Produktion weg, Ende vor Start', () => {
    const texte = kampagnePruefen(
      kampagne({ produktion_aktiv: false, rechte_bis: '2027-01-12', start: '2027-01-20' }),
      daten(),
    ).map((x) => x.text);
    expect(texte).toContain('Die Produktion ist nicht mehr im Spielplan.');
    expect(texte).toContain('Die Rechte sind am 12.1.2027 abgelaufen.');
    expect(texte).toContain('Die Kampagne endet vor ihrem Start.');
  });
  it('Video im falschen Format und Umrechnung', () => {
    expect(
      kampagnePruefen(
        kampagne(),
        daten({ quer: { id: U, art: 'video', status: 'fertig', quer: false, hoch: true } }),
      )[0],
    ).toMatchObject({ schwere: 'fehler', text: 'Das Video für das Querformat ist im Hochformat.' });
    expect(
      kampagnePruefen(
        kampagne(),
        daten({ quer: { id: U, art: 'video', status: 'in_arbeit', quer: false, hoch: false } }),
      ).map((x) => x.schwere),
    ).toEqual(['warnung', 'info']);
  });
  it('Hochformat nicht zeigen, Rechte-Ende, weitere Kampagnen', () => {
    const h = kampagnePruefen(
      kampagne({ hochformat: 'keins', rechte_bis: '2027-02-01' }),
      daten({ hochBildschirme: ['Bildschirm 1', 'Bildschirm 2'], andere: 1 }),
    );
    expect(h.map((x) => [x.schwere, x.text])).toEqual([
      [
        'warnung',
        'Im Hochformat nicht gezeigt – betrifft 2 Bildschirme: Bildschirm 1, Bildschirm 2.',
      ],
      ['info', 'Endet am Rechte-Ende (1.2.2027), vor der letzten Vorstellung.'],
      ['info', 'Für diese Produktion gibt es eine weitere Kampagne.'],
    ]);
  });
});

describe('naechsteNacht', () => {
  it('1 Uhr Ortszeit, Winter und Sommer', () => {
    expect(naechsteNacht(new Date('2027-01-13T10:00:00+01:00')).toISOString()).toBe(
      '2027-01-14T00:00:00.000Z',
    );
    expect(naechsteNacht(new Date('2027-07-13T10:00:00+02:00')).toISOString()).toBe(
      '2027-07-13T23:00:00.000Z',
    );
  });
  it('kurz nach Mitternacht: dieselbe Nacht', () => {
    expect(naechsteNacht(new Date('2027-01-14T00:30:00+01:00')).toISOString()).toBe(
      '2027-01-14T00:00:00.000Z',
    );
  });
  it('Umstellung auf Sommerzeit', () => {
    expect(naechsteNacht(new Date('2027-03-27T12:00:00+01:00')).toISOString()).toBe(
      '2027-03-28T00:00:00.000Z',
    );
  });
});

describe('Schemas', () => {
  it('Grunddaten: Ende leer oder nach dem Start', () => {
    expect(
      grunddatenSchema.parse({ produktion: U, start: '2027-01-10', ende: '' }).ende,
    ).toBeNull();
    expect(
      grunddatenSchema.safeParse({ produktion: U, start: '2027-01-10', ende: '2027-01-09' })
        .success,
    ).toBe(false);
    expect(
      grunddatenSchema.safeParse({ produktion: U, start: '2027-02-30', ende: '' }).success,
    ).toBe(false);
  });
  it('Material: eigene Datei braucht das Hochformat', () => {
    const r = materialSchema.safeParse({
      quer: U,
      hochformat: 'datei',
      hoch: '',
      rechte: '2027-06-30',
    });
    expect(r.success).toBe(false);
    expect(
      materialSchema.parse({ quer: U, hochformat: 'fokus', hoch: '', rechte: '2027-06-30' }).hoch,
    ).toBeNull();
  });
  it('Einblendung: eigener Text nötig, höchstens 60 Zeichen', () => {
    expect(
      einblendungSchema.safeParse({ einblendung: 'text', text: '  ', kartenstatus: false }).success,
    ).toBe(false);
    expect(
      einblendungSchema.safeParse({
        einblendung: 'text',
        text: 'x'.repeat(61),
        kartenstatus: false,
      }).success,
    ).toBe(false);
    expect(
      einblendungSchema.parse({
        einblendung: 'text',
        text: ' Tickets  an der Kasse ',
        kartenstatus: true,
      }).text,
    ).toBe('Tickets an der Kasse');
  });
  it('Verteilung: Gruppen, Häufigkeit 2/3/5', () => {
    expect(
      verteilungSchema.safeParse({ gruppen: [], haeufigkeit: 3, tageszeit: 'ganztags' }).success,
    ).toBe(false);
    expect(
      verteilungSchema.safeParse({ gruppen: [U], haeufigkeit: 4, tageszeit: 'ganztags' }).success,
    ).toBe(false);
    expect(
      verteilungSchema.parse({ gruppen: [U], haeufigkeit: '5', tageszeit: 'ab16' }).haeufigkeit,
    ).toBe(5);
  });
  it('Kürzel', () => {
    expect(kampagnenKuerzel(3)).toBe('K-03');
    expect(kampagnenKuerzel(123)).toBe('K-123');
  });
});
