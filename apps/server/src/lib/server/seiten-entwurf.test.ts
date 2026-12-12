import { describe, expect, it } from 'vitest';
import { ENTWURF_MAX, ENTWURF_TTL_MS, Entwuerfe } from './seiten-entwurf.ts';

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const e = (benutzer: string) => ({
  benutzer,
  bereichId: ID(1),
  raster: 'vollbild' as const,
  zonen: [],
  dauer_ms: 10_000,
});

describe('Entwuerfe', () => {
  it('gehören der Person, die sie geschickt hat, und zählen die Version hoch', () => {
    const s = new Entwuerfe(() => 1000);
    expect(s.setzen(ID(10), e('a'))).toBe(true);
    expect(s.setzen(ID(10), e('a'))).toBe(true);
    expect(s.holen(ID(10), 'a')?.version).toBe(2);
    expect(s.holen(ID(10), 'b')).toBeNull();
    expect(s.setzen(ID(10), e('b'))).toBe(false);
    expect(s.holen(ID(10), 'a')?.version).toBe(2);
  });

  it('laufen nach 30 Minuten ab und sind begrenzt', () => {
    let t = 0;
    const s = new Entwuerfe(() => t);
    s.setzen(ID(1), e('a'));
    t = ENTWURF_TTL_MS;
    expect(s.holen(ID(1), 'a')).toBeNull();
    s.setzen(ID(2), e('a'));
    expect(s.groesse).toBe(1);
    for (let i = 0; i < ENTWURF_MAX + 5; i++) s.setzen(ID(100 + i), e('a'));
    expect(s.groesse).toBe(ENTWURF_MAX);
    expect(s.holen(ID(100), 'a')).toBeNull();
    expect(s.holen(ID(100 + ENTWURF_MAX + 4), 'a')).not.toBeNull();
  });
});
