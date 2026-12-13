import { describe, expect, it, vi } from 'vitest';
import {
  GraphAbgelaufen,
  graphMerken,
  graphToken,
  graphVergessen,
  gruppenSuchen,
  suchText,
} from './graph.ts';

describe('Gruppensuche', () => {
  it('merkt das Token nur bis kurz vor Ablauf', () => {
    graphMerken('a', 't1', 10 * 60_000, 0);
    expect(graphToken('a', 0)).toBe('t1');
    expect(graphToken('a', 9 * 60_000 + 1)).toBeNull();
    expect(graphToken('a', 0)).toBeNull();
    graphMerken('b', 't2', 0, 0);
    expect(graphToken('b', 0)).toBeNull();
    graphMerken('c', 't3', 10 * 60_000, 0);
    graphVergessen('c');
    expect(graphToken('c', 0)).toBeNull();
  });

  it('prüft den Suchtext', () => {
    expect(suchText(' a ')).toBeNull();
    expect(suchText('IT "x" \\ y')).toBe('IT x y');
    expect(suchText('x'.repeat(101))).toBeNull();
  });

  it('fragt Graph mit Suche und liest die Antwort', async () => {
    const holen = vi.fn(async (_u: URL | RequestInfo, _i?: RequestInit) =>
      Response.json({
        value: [{ id: 'g1', displayName: 'Gruppe A', description: null }],
      }),
    );
    const r = await gruppenSuchen(
      new URL('https://graph.example.com'),
      'tok',
      'Grup',
      holen as unknown as typeof fetch,
    );
    expect(r).toEqual([{ id: 'g1', name: 'Gruppe A', beschreibung: null }]);
    const [url, init] = holen.mock.calls[0]!;
    const u = new URL(String(url));
    expect(u.pathname).toBe('/v1.0/groups');
    expect(u.searchParams.get('$search')).toBe('"displayName:Grup"');
    expect((init!.headers as Record<string, string>).authorization).toBe('Bearer tok');
    expect((init!.headers as Record<string, string>).consistencylevel).toBe('eventual');
  });

  it('meldet ein abgelaufenes Token', async () => {
    const holen = async () => new Response('', { status: 401 });
    await expect(
      gruppenSuchen(new URL('https://graph.example.com'), 't', 'ab', holen as typeof fetch),
    ).rejects.toBeInstanceOf(GraphAbgelaufen);
  });
});
