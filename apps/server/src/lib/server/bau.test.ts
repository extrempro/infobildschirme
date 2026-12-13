import { describe, expect, it } from 'vitest';
import { bauEinstellungen, erwarteteDatei, letzteZeilen } from './bau.ts';

describe('Bau (0.84.0)', () => {
  it('feste Dateinamen je Version', () => {
    expect(erwarteteDatei('update', '1.2.3')).toBe('infobildschirme-update_1.2.3.tar');
    expect(erwarteteDatei('installer', '1.2.3')).toBe('infobildschirme-installer_1.2.3.raw');
  });

  it('letzte Zeilen des Protokolls ohne Leerzeilen', () => {
    expect(letzteZeilen('a\n\nb\nc\n', 2)).toEqual(['b', 'c']);
    expect(letzteZeilen('')).toEqual([]);
  });

  it('ohne Token oder Ablage aus', () => {
    expect(bauEinstellungen({})).toEqual({ token: undefined, ausgabe: undefined });
    expect(bauEinstellungen({ BAU_TOKEN: 't', BAU_AUSGABE: '/a' })).toEqual({
      token: 't',
      ausgabe: '/a',
    });
  });
});
