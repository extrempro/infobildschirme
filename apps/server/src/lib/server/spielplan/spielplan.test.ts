import { describe, expect, it } from 'vitest';
import { AbrufFehler, spielplanAbrufen } from './abruf.ts';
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
  it('wandelt nichts in neues HTML um', () => {
    expect(klartext('&lt;script&gt;')).toBe('<script>');
  });
});

describe('auslesen', () => {
  it('liest Produktion und Termin in das eigene Modell', () => {
    const e = auslesen(beispielAntwort());
    expect(e.uebersprungen).toEqual({ produktionen: 0, termine: 0 });
    const p = e.produktionen[0]!;
    expect(p).toMatchObject({
      titel: 'Produktion X',
      untertitel: 'Oper in drei Akten',
      kategorie: 'Oper',
      sparte: 'oper',
      beschreibung: 'Eine erfundene Handlung.\nZweite Zeile & Ende.',
      bildUrl: 'https://bilder.example.com/produktion-x.jpg',
      bildnachweis: '[Name]',
      bildAlt: 'Szene auf der Bühne',
      pause: null,
    });
    expect(p.schluessel).toBe(schluessel('Produktion X', 'Oper in drei Akten', '7'));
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

  it('eigene Besetzung geht vor der im Team', () => {
    const e = auslesen(beispielAntwort([beispielProduktion({ cast: [{ Bass: ['[Name F]'] }] })]));
    expect(e.produktionen[0]!.besetzung).toEqual([{ rolle: 'Bass', namen: ['[Name F]'] }]);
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

function antwort(body: string | Uint8Array<ArrayBuffer>, init: ResponseInit = {}): typeof fetch {
  return (async () => new Response(body, init)) as typeof fetch;
}

describe('spielplanAbrufen', () => {
  it('liest eine gute Antwort', async () => {
    const e = await spielplanAbrufen('https://api.example.com/spielplan', {
      fetch: antwort(JSON.stringify(beispielAntwort())),
    });
    expect(anzahlTermine(e)).toBe(1);
  });

  it('Fehler mit festen Meldungen', async () => {
    const faelle: [typeof fetch, string][] = [
      [antwort('x', { status: 503 }), 'API antwortet mit Fehler 503'],
      [antwort('{kaputt'), 'Antwort der API ist kein gültiges JSON'],
      [antwort('{"x":1}'), 'Aufbau der Antwort unbekannt (dataset.production fehlt)'],
      [
        (async () => {
          throw new TypeError('fetch failed: getaddrinfo ENOTFOUND api.example.com');
        }) as typeof fetch,
        'API nicht erreichbar',
      ],
      [
        (async () => {
          throw new DOMException('timeout', 'TimeoutError');
        }) as typeof fetch,
        'API antwortet nicht (Zeitüberschreitung)',
      ],
    ];
    for (const [f, meldung] of faelle) {
      await expect(spielplanAbrufen('https://api.example.com/', { fetch: f })).rejects.toThrow(
        new AbrufFehler(meldung),
      );
    }
  });

  it('begrenzt die Größe (mit und ohne Content-Length)', async () => {
    const gross = new Uint8Array(2048);
    await expect(
      spielplanAbrufen('https://api.example.com/', { fetch: antwort(gross), maxBytes: 1024 }),
    ).rejects.toThrow('Antwort der API zu groß');
    await expect(
      spielplanAbrufen('https://api.example.com/', {
        fetch: antwort('{}', { headers: { 'content-length': '999999' } }),
        maxBytes: 1024,
      }),
    ).rejects.toThrow('Antwort der API zu groß');
  });
});
