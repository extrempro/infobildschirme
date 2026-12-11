import { describe, expect, it } from 'vitest';
import { lageWerte } from './lage.ts';

describe('lageWerte', () => {
  it('links und Breite in Prozent', () => {
    expect(lageWerte({ links: 25, breite: 12.5 })).toEqual({ left: '25%', width: '12.5%' });
    expect(lageWerte({ links: 0 })).toEqual({ left: '0%' });
  });
});
