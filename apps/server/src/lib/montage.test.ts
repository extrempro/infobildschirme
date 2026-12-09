import { describe, expect, it } from 'vitest';
import { MONTAGEN, MONTAGE_WERTE, montageVon } from './montage.ts';

describe('Montage', () => {
  it('jede Montage passt zu ihrer Ausrichtung und lässt sich zurücklesen', () => {
    for (const m of MONTAGE_WERTE) {
      const { ausrichtung, drehung } = MONTAGEN[m];
      expect(ausrichtung === 'hoch').toBe(drehung === 90 || drehung === 270);
      expect(montageVon(ausrichtung, drehung)).toBe(m);
    }
  });

  it('unbekannte Kombination: Vorgabe nach Ausrichtung', () => {
    expect(montageVon('hoch', 0)).toBe('hoch90');
    expect(montageVon('quer', 90)).toBe('quer');
  });
});
