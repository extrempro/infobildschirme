import { describe, expect, it } from 'vitest';
import { heuteOrt, hinweisPruefen, hinweisSchema, plusTage } from './hinweise.ts';

const form = (werte: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(werte)) f.set(k, v);
  return f;
};
const heute = '2027-03-30';

describe('Hinweise', () => {
  it('prüft das Formular und nimmt leere Felder als null', () => {
    const r = hinweisPruefen(
      form({ titel: '  Garderobe  ', text: '', symbol: '', bis: heute }),
      heute,
    );
    expect(r).toEqual({
      ok: true,
      hinweis: {
        titel: 'Garderobe',
        text: null,
        symbol: null,
        bis: heute,
        ausrichtung: 'links',
        senkrecht: 'mitte',
      },
    });
    // alignment from 0.86.0
    const m = hinweisPruefen(
      form({
        titel: 'T',
        text: '',
        symbol: '',
        bis: heute,
        ausrichtung: 'rechts',
        senkrecht: 'oben',
      }),
      heute,
    );
    expect(m.ok && [m.hinweis.ausrichtung, m.hinweis.senkrecht]).toEqual(['rechts', 'oben']);
    // stored notes without alignment read as before
    expect(hinweisSchema.parse({ titel: 'T', text: null, symbol: null, bis: heute })).toMatchObject(
      {
        ausrichtung: 'links',
        senkrecht: 'mitte',
      },
    );
    expect(hinweisSchema.safeParse(r.ok && r.hinweis).success).toBe(true);
  });

  it('meldet Fehler am Feld', () => {
    const f = (w: Record<string, string>) => {
      const r = hinweisPruefen(form({ titel: 'T', text: '', symbol: '', bis: heute, ...w }), heute);
      return r.ok ? null : r.feld;
    };
    expect(f({ titel: ' ' })).toBe('titel');
    expect(f({ titel: 'x'.repeat(81) })).toBe('titel');
    expect(f({ text: 'x'.repeat(301) })).toBe('text');
    expect(f({ symbol: 'einlass' })).toBe('symbol');
    expect(f({ bis: '' })).toBe('bis');
    expect(f({ bis: '2027-03-29' })).toBe('bis');
    expect(f({ bis: plusTage(heute, 367) })).toBe('bis');
    expect(f({ bis: plusTage(heute, 366), symbol: 'wc' })).toBeNull();
    expect(f({ ausrichtung: 'block' })).toBe('ausrichtung');
    expect(f({ senkrecht: 'seitlich' })).toBe('senkrecht');
  });

  it('rechnet Tage über Monats- und Jahresgrenzen; heute in Berliner Zeit', () => {
    expect(plusTage('2027-12-31', 1)).toBe('2028-01-01');
    expect(plusTage('2028-02-28', 1)).toBe('2028-02-29');
    // 23:30 UTC on 31.12. is already 1.1. in Berlin
    expect(heuteOrt(new Date('2027-12-31T23:30:00Z'))).toBe('2028-01-01');
  });
});
