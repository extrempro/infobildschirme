import { describe, expect, it } from 'vitest';
import { textformat, tokenPasst } from './messwerte.ts';

describe('Messwerte', () => {
  it('nur mit passendem Token', () => {
    expect(tokenPasst('Bearer geheim', 'geheim')).toBe(true);
    expect(tokenPasst('Bearer falsch', 'geheim')).toBe(false);
    expect(tokenPasst(null, 'geheim')).toBe(false);
    expect(tokenPasst('Bearer geheim', undefined)).toBe(false);
  });

  it('Prometheus-Textformat mit Hilfe, Typ und Labels', () => {
    expect(
      textformat([
        { name: 'a_wert', hilfe: 'Hilfe', werte: [{ wert: 3 }] },
        { name: 'b', hilfe: 'B', werte: [{ labels: { zustand: 'on"line' }, wert: Number.NaN }] },
      ]),
    ).toBe(
      '# HELP a_wert Hilfe\n# TYPE a_wert gauge\na_wert 3\n# HELP b B\n# TYPE b gauge\nb{zustand="online"} 0\n',
    );
  });
});
