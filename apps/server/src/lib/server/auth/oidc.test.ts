import { describe, expect, it } from 'vitest';
import { readGroups, toSsoClaims } from './oidc.ts';

describe('toSsoClaims', () => {
  it('liest Name, E-Mail (klein) und Gruppen', () => {
    const c = toSsoClaims(
      { sub: 'abc', name: '[Name]', email: 'Person@Example.com', groups: ['g1', 'g2'] },
      'groups',
    );
    expect(c).toEqual({
      sub: 'abc',
      anzeigename: '[Name]',
      email: 'person@example.com',
      gruppen: ['g1', 'g2'],
    });
  });

  it('fällt auf preferred_username und sub zurück', () => {
    expect(toSsoClaims({ sub: 'abc', preferred_username: 'kennung' }, 'groups').anzeigename).toBe(
      'kennung',
    );
    expect(toSsoClaims({ sub: 'abc' }, 'groups').anzeigename).toBe('abc');
  });

  it('ignoriert ungültige E-Mail-Adressen', () => {
    expect(toSsoClaims({ sub: 'abc', email: 'kaputt' }, 'groups').email).toBeNull();
  });

  it('verlangt sub', () => {
    expect(() => toSsoClaims({ name: 'x' }, 'groups')).toThrow();
  });
});

describe('readGroups', () => {
  it('nimmt nur Listen von Texten aus dem eingestellten Claim', () => {
    expect(readGroups({ roles: ['a', 3, '', 'b'] }, 'roles')).toEqual(['a', 'b']);
    expect(readGroups({ groups: 'a' }, 'groups')).toEqual([]);
    expect(readGroups({}, 'groups')).toEqual([]);
  });
});
