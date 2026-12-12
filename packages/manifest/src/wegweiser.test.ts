import { describe, expect, it } from 'vitest';
import { wegweiserSchema } from './wegweiser.ts';

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const symbol = (e: Record<string, unknown> = {}) => ({
  id: ID(3),
  art: 'garderobe',
  seite: 'links',
  zustand: 'an',
  regeln: [],
  ...e,
});
const weg = (symbole: unknown[]) => ({
  id: ID(1),
  kopf_links: '[Name des Hauses]',
  kopf_rechts: null,
  ebenen: [{ id: ID(2), titel: '1. Rang', titel_en: '1st tier', symbole }],
});

describe('wegweiserSchema', () => {
  it('nimmt Ebenen mit Symbolen und Regeln an', () => {
    expect(
      wegweiserSchema.safeParse(
        weg([
          symbol(),
          symbol({
            id: ID(4),
            art: 'bar',
            seite: 'mitte',
            zustand: 'plan',
            regeln: [
              { art: 'zeit', tage: [1, 2, 3, 4, 5, 6], von: '18:00', bis: '23:00' },
              {
                art: 'fenster',
                von: '2027-01-13T18:00:00.000Z',
                bis: '2027-01-13T22:00:00.000Z',
              },
            ],
          }),
        ]),
      ).success,
    ).toBe(true);
  });

  it('lehnt Unbekanntes, leere Wegweiser und falsche Zeiten ab', () => {
    expect(wegweiserSchema.safeParse(weg([symbol({ art: 'rolltreppe' })])).success).toBe(false);
    expect(wegweiserSchema.safeParse(weg([symbol({ seite: 'oben' })])).success).toBe(false);
    expect(
      wegweiserSchema.safeParse(
        weg([
          symbol({
            zustand: 'plan',
            regeln: [{ art: 'zeit', tage: [8], von: '18:00', bis: '23:00' }],
          }),
        ]),
      ).success,
    ).toBe(false);
    expect(
      wegweiserSchema.safeParse(
        weg([
          symbol({
            zustand: 'plan',
            regeln: [{ art: 'zeit', tage: [1], von: '25:00', bis: '23:00' }],
          }),
        ]),
      ).success,
    ).toBe(false);
    expect(wegweiserSchema.safeParse({ ...weg([]), ebenen: [] }).success).toBe(false);
  });
});
