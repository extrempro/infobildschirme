import { describe, expect, it } from 'vitest';
import { versionVergleich, zielFuer, type Freigabe } from './verteilen.ts';

describe('Update-Verteilung', () => {
  it('ordnet Versionen nach Zahlen, Zusatz vor der Version ohne', () => {
    const sortiert = ['0.10.0', '0.9.0', '1.0.0', '0.10.1', '0.11.0-rc1', '0.11.0', '0.9.10'].sort(
      versionVergleich,
    );
    expect(sortiert).toEqual([
      '0.9.0',
      '0.9.10',
      '0.10.0',
      '0.10.1',
      '0.11.0-rc1',
      '0.11.0',
      '1.0.0',
    ]);
    expect(versionVergleich('0.11', '0.11.0')).toBe(0);
  });

  it('nimmt je Ring die höchste freigegebene Version', () => {
    const f = (version: string, ring: 0 | 1 | 2) => ({ version, ring }) as Freigabe;
    const freigaben = [f('0.12.0', 2), f('0.13.0', 1), f('0.14.0', 0)];
    expect(zielFuer(freigaben, 0)?.version).toBe('0.14.0');
    expect(zielFuer(freigaben, 1)?.version).toBe('0.13.0');
    expect(zielFuer(freigaben, 2)?.version).toBe('0.12.0');
    expect(zielFuer([f('0.14.0', 0)], 2)).toBeNull();
  });
});
