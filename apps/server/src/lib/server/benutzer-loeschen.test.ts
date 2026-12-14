import { describe, expect, it } from 'vitest';
import { aufraeumenLesen } from './benutzer-loeschen.ts';

describe('aufraeumenLesen', () => {
  it('liest gültige Werte', () => {
    expect(aufraeumenLesen({ an: true, tage: 180 })).toEqual({ an: true, tage: 180 });
  });
  it('fällt bei fehlenden oder ungültigen Werten auf aus und 90 Tage zurück', () => {
    expect(aufraeumenLesen(null)).toEqual({ an: false, tage: 90 });
    expect(aufraeumenLesen({ an: 'ja', tage: 5 })).toEqual({ an: false, tage: 90 });
    expect(aufraeumenLesen({ an: true, tage: 1000 })).toEqual({ an: true, tage: 90 });
    expect(aufraeumenLesen({ an: true, tage: 45.5 })).toEqual({ an: true, tage: 90 });
  });
});
