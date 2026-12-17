import { describe, expect, it } from 'vitest';
import { AbrufFehler, spielplanAbrufen } from './abruf.ts';
import { HolenFehler, type Holer } from './holen.ts';
import { AufbauFehler, anzahlTermine, auslesen, klartext, schluessel } from './adapter.ts';
import { beispielAntwort, beispielProduktion, beispielTermin } from './beispiel.ts';
import { plausibel } from './plausibel.ts';
import { berlinZuUtc } from './zeit.ts';

describe('berlinZuUtc', () => {
  it('Winter- und Sommerzeit', () => {
    expect(berlinZuUtc('2027-01-23 19:00:00')?.toISOString()).toBe('2027-01-23T18:00:00.000Z');
    expect(berlinZuUtc('2027-07-03 18:30:00')?.toISOString()).toBe('2027-07-03T16:30:00.000Z');
  });
  it('Umstellung: fehlende Stunde rückt vor, doppelte Stunde zählt einmal (die erste)', () => {
    // 28.3.2027: 02:00 → 03:00
    expect(berlinZuUtc('2027-03-28 02:30:00')?.toISOString()).toBe('2027-03-28T01:30:00.000Z');
    // 31.10.2027: 03:00 → 02:00
    expect(berlinZuUtc('2027-10-31 02:30:00')?.toISOString()).toBe('2027-10-31T00:30:00.000Z');
    expect(berlinZuUtc('2027-10-31 01:59:59')?.toISOString()).toBe('2027-10-30T23:59:59.000Z');
  });
  it('Mitternacht und Sekunden', () => {
    expect(berlinZuUtc('2027-01-01 00:00:00')?.toISOString()).toBe('2026-12-31T23:00:00.000Z');
    expect(berlinZuUtc('2027-01-01 23:59:30')?.toISOString()).toBe('2027-01-01T22:59:30.000Z');
  });
  it('ungültig', () => {
    for (const w of [
      '',
      '2027-02-30 19:00:00',
      '2027-01-23T19:00:00',
      '2027-01-23 24:00:00',
      'x',
    ]) {
      expect(berlinZuUtc(w)).toBeNull();
    }
  });
});

describe('klartext', () => {
  it('entfernt HTML und löst Zeichen auf', () => {
    expect(klartext('Eine <i>kleine</i> Nacht&shy;musik<br/>Zweite &amp; Dritte')).toBe(
      'Eine kleine Nachtmusik\nZweite & Dritte',
    );
    expect(klartext('&bdquo;Zitat&ldquo; &#8211; &#x2013; &unbekannt;')).toBe(
      '„Zitat“ – – &unbekannt;',
    );
    expect(klartext('<p>A</p><p>B</p>\n\n\n\n<a href="javascript:x">C</a>')).toBe('A\nB\n\nC');
    expect(klartext('  viel   Platz \u0007 ')).toBe('viel Platz');
  });
  it('lässt keine Tags übrig, auch nicht aus Zeichen oder verschachtelt', () => {
    expect(klartext('&lt;script&gt;alert(1)&lt;/script&gt;')).toBe('alert(1)');
    expect(klartext('<scr<script>ipt>x')).toBe('x');
    expect(klartext('a <b offen')).toBe('a b offen');
    expect(klartext('3 < 4 und 5 > 2')).toBe('3 < 4 und 5 > 2');
  });
});

describe('auslesen', () => {
  it('liest Produktion und Termin in das eigene Modell', () => {
    const e = auslesen(beispielAntwort());
    expect(e.uebersprungen).toEqual({ produktionen: 0, termine: 0 });
    const p = e.produktionen[0]!;
    expect(p).toMatchObject({
      titel: 'Produktion X',
      untertitel: 'Stück in drei Akten',
      kategorie: 'Sparte A',
      sparte: 'sparte A',
      beschreibung: 'Eine erfundene Handlung.\nZweite Zeile & Ende.',
      bildUrl: 'https://bilder.example.com/produktion-x.jpg',
      bildnachweis: '[Name]',
      bildAlt: 'Szene auf der Bühne',
      pause: null,
    });
    expect(p.schluessel).toBe(schluessel('Produktion X', 'Stück in drei Akten', '7'));
    expect(p.leitung).toEqual([
      { rolle: 'Musikalische Leitung', namen: ['[Name A]'] },
      { rolle: 'Inszenierung', namen: ['[Name B]'] },
    ]);
    expect(p.besetzung).toEqual([
      { rolle: 'Sopran', namen: ['[Name C]'] },
      { rolle: 'Tenor', namen: ['[Name D]', '[Name E]'] },
    ]);
    expect(p.termine[0]).toMatchObject({
      auffNr: '1001',
      kartenstatus: 'Tickets',
      kartenstatusId: null,
      spielstaette: 'Spielstätte A',
      anzeigegruppen: ['Anzeigegruppe 1'],
      terminart: null,
      terminartId: '11',
    });
    expect(p.termine[0]!.beginn.toISOString()).toBe('2027-01-23T18:00:00.000Z');
    expect(p.termine[0]!.ende?.toISOString()).toBe('2027-01-23T21:00:00.000Z');
  });

  it('Reihe aus dem ersten Festival mit Titel, Werbezeile als Text', () => {
    const e = auslesen(
      beispielAntwort([
        beispielProduktion({
          termine: [
            beispielTermin({
              tagline: '<b>Zusatztermin</b>',
              festivals: [
                { festival_id: 1, title: ' ', description: '' },
                { festival_id: 2, title: 'Reihe &amp; Co', description: '' },
              ],
            }),
            beispielTermin({ auff_nr: '1002' }),
          ],
        }),
      ]),
    );
    expect(e.produktionen[0]!.termine.map((t) => [t.reihe, t.werbezeile])).toEqual([
      ['Reihe & Co', 'Zusatztermin'],
      [null, null],
    ]);
    // a broken list of series does not drop the performance
    const kaputt = beispielTermin() as Record<string, unknown>;
    kaputt.festivals = 'kaputt';
    const k = auslesen(beispielAntwort([beispielProduktion({ termine: [kaputt as never] })]));
    expect(k.produktionen[0]!.termine[0]!.reihe).toBeNull();
  });

  it('eigene Besetzung geht vor der im Team', () => {
    const e = auslesen(beispielAntwort([beispielProduktion({ cast: [{ Bass: ['[Name F]'] }] })]));
    expect(e.produktionen[0]!.besetzung).toEqual([{ rolle: 'Bass', namen: ['[Name F]'] }]);
  });

  it('liest Preise und die Einführung je Termin (Monatsspielplan)', () => {
    const termin = (t: Parameters<typeof beispielTermin>[0]) =>
      auslesen(beispielAntwort([beispielProduktion({ termine: [beispielTermin(t)] })]))
        .produktionen[0]!.termine[0]!;
    expect(termin({})).toMatchObject({ preisMin: 10, preisMax: 90, einfuehrung: null });
    expect(termin({ price: { min_price: '12.00', max_price: '12.00' } })).toMatchObject({
      preisMin: 12,
      preisMax: 12,
    });
    expect(termin({ price: { min_price: '0.00', max_price: '' } })).toMatchObject({
      preisMin: null,
      preisMax: null,
    });
    expect(termin({ price: { min_price: '', max_price: '19.50' } })).toMatchObject({
      preisMin: 19.5,
      preisMax: 19.5,
    });
    expect(termin({ price: null })).toMatchObject({ preisMin: null, preisMax: null });
    const e = termin({
      start: '2027-01-23 19:00:00',
      introductions: [{ start: '2027-01-23 18:15:00', description: 'Einführung im Foyer' }],
    });
    expect(e.einfuehrung).toEqual(berlinZuUtc('2027-01-23 18:15:00'));
    expect(e.einfuehrungArt).toBe('Einführung');
    expect(
      termin({
        start: '2027-01-23 14:00:00',
        introductions: [
          { start: '', description: 'x' },
          { start: '2027-01-23 13:15:00', description: 'Familieneinführungen im Foyer' },
        ],
      }).einfuehrungArt,
    ).toBe('Familieneinführung');
    // after the start or days before: not an introduction to this performance
    expect(
      termin({
        start: '2027-01-23 19:00:00',
        introductions: [{ start: '2027-01-20 18:15:00', description: '' }],
      }).einfuehrung,
    ).toBeNull();
  });

  it('nimmt Zahlen als Kennungen und Kartenstatus-Nummer', () => {
    const e = auslesen(
      beispielAntwort([
        beispielProduktion({
          category_id: '7',
          termine: [beispielTermin({ auff_nr: 42, status: 'Ausverkauft', status_id: 2 })],
        }),
      ]),
    );
    expect(e.produktionen[0]!.termine[0]).toMatchObject({
      auffNr: '42',
      kartenstatus: 'Ausverkauft',
      kartenstatusId: 2,
    });
    // category_id als Zahl oder Text ergibt denselben Schlüssel
    expect(e.produktionen[0]!.schluessel).toBe(
      auslesen(beispielAntwort()).produktionen[0]!.schluessel,
    );
  });

  it('ohne Ende, ohne Bild: Felder leer, kein Bildnachweis', () => {
    const e = auslesen(
      beispielAntwort([
        beispielProduktion({
          picture: '',
          termine: [beispielTermin({ end: '', duration: '' })],
        }),
      ]),
    );
    const p = e.produktionen[0]!;
    expect(p.bildUrl).toBeNull();
    expect(p.bildnachweis).toBeNull();
    expect(p.bildAlt).toBeNull();
    expect(p.termine[0]!.ende).toBeNull();
  });

  it('überspringt Kaputtes, zählt es und behält den Rest', () => {
    const e = auslesen(
      beispielAntwort([
        beispielProduktion({
          termine: [
            beispielTermin({ auff_nr: '1' }),
            beispielTermin({ auff_nr: '2', start: '23.01.2027 19:00' }),
            beispielTermin({ auff_nr: '1' }), // doppelt
            beispielTermin({ auff_nr: 'a b' }), // unzulässige Kennung
            { auff_nr: '3' }, // ohne Beginn
          ],
        }),
        beispielProduktion({ title: '' }),
        { kaputt: true },
      ]),
    );
    expect(e.uebersprungen).toEqual({ produktionen: 2, termine: 4 });
    expect(anzahlTermine(e)).toBe(1);
  });

  it('gleiche Produktion zweimal: ein Eintrag mit allen Terminen, sortiert', () => {
    const e = auslesen(
      beispielAntwort([
        beispielProduktion({
          termine: [beispielTermin({ auff_nr: '2', start: '2027-02-01 19:00:00', end: '' })],
        }),
        beispielProduktion({ termine: [beispielTermin({ auff_nr: '1' })] }),
      ]),
    );
    expect(e.produktionen).toHaveLength(1);
    expect(e.produktionen[0]!.termine.map((t) => t.auffNr)).toEqual(['1', '2']);
  });

  it('unbekannter Aufbau', () => {
    expect(() => auslesen({ daten: [] })).toThrow(AufbauFehler);
    expect(() => auslesen(null)).toThrow(AufbauFehler);
  });

  it('nur http(s)-Bilder', () => {
    const e = auslesen(beispielAntwort([beispielProduktion({ picture: 'javascript:alert(1)' })]));
    expect(e.produktionen[0]!.bildUrl).toBeNull();
  });
});

describe('plausibel', () => {
  it('erster Abruf mit Terminen ist gut', () => {
    expect(plausibel(10, null)).toEqual({ ok: true });
  });
  it('keine Termine oder weniger als die Hälfte: verwerfen', () => {
    expect(plausibel(0, null).ok).toBe(false);
    expect(plausibel(0, 100).ok).toBe(false);
    expect(plausibel(49, 100)).toEqual({
      ok: false,
      grund: 'Nur 49 statt zuletzt 100 Termine – weniger als die Hälfte',
    });
    expect(plausibel(50, 100).ok).toBe(true);
    expect(plausibel(300, 100).ok).toBe(true);
  });
});

function liefert(text: string, status = 200): Holer {
  return async () => ({ status, text });
}

describe('spielplanAbrufen', () => {
  it('liest eine gute Antwort', async () => {
    const e = await spielplanAbrufen('https://api.example.com/spielplan', {
      holen: liefert(JSON.stringify(beispielAntwort())),
    });
    expect(anzahlTermine(e)).toBe(1);
  });

  it('Fehler mit festen Meldungen', async () => {
    const faelle: [Holer, string][] = [
      [liefert('x', 503), 'API antwortet mit Fehler 503'],
      [liefert('{kaputt'), 'Antwort der API ist kein gültiges JSON'],
      [liefert('{"x":1}'), 'Aufbau der Antwort unbekannt (dataset.production fehlt)'],
      [
        async () => {
          throw new HolenFehler('API antwortet nicht (Zeitüberschreitung)');
        },
        'API antwortet nicht (Zeitüberschreitung)',
      ],
      [
        async () => {
          throw new TypeError('getaddrinfo ENOTFOUND api.example.com');
        },
        'API nicht erreichbar',
      ],
    ];
    for (const [h, meldung] of faelle) {
      await expect(spielplanAbrufen('https://api.example.com/', { holen: h })).rejects.toThrow(
        new AbrufFehler(meldung),
      );
    }
  });
});
