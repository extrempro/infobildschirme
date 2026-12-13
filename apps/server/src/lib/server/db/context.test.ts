import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { NO_ACCESS, toUuidArrayLiteral, withContext } from './context.ts';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

function fakePool(failOn?: string) {
  const queries: { text: string; values?: unknown[] }[] = [];
  const client = {
    query: vi.fn(async (text: string, values?: unknown[]) => {
      queries.push({ text, values });
      if (failOn && text.includes(failOn)) throw new Error('boom');
      return { rows: [] };
    }),
    release: vi.fn(),
  };
  const pool = { connect: vi.fn(async () => client) } as unknown as Pool;
  return { pool, client, queries };
}

describe('toUuidArrayLiteral', () => {
  it('baut ein Array-Literal', () => {
    expect(toUuidArrayLiteral([A, B])).toBe(`{${A},${B}}`);
    expect(toUuidArrayLiteral([])).toBe('{}');
  });

  it('lehnt alles ab, was keine UUID ist', () => {
    expect(() => toUuidArrayLiteral(["x}', 'on"])).toThrow(/Ungültige ID/);
  });
});

describe('withContext', () => {
  it('setzt den Kontext transaktionslokal und bestätigt die Transaktion', async () => {
    const { pool, client, queries } = fakePool();
    const result = await withContext(pool, { bereiche: [A], voll: true }, async () => 42);
    expect(result).toBe(42);
    expect(queries[0]?.text).toBe('BEGIN');
    expect(queries[1]?.text).toContain("set_config('app.bereiche', $1, true)");
    expect(queries[1]?.values).toEqual([`{${A}}`, 'on', '{}', '{}', '{}']);
    expect(queries.at(-1)?.text).toBe('COMMIT');
    expect(client.release).toHaveBeenCalledOnce();
  });

  it('setzt die Standorte der Rolle „Bildschirme pflegen“', async () => {
    const { pool, queries } = fakePool();
    await withContext(pool, { bereiche: [], voll: false, standorte: [B] }, async () => undefined);
    expect(queries[1]?.values).toEqual(['{}', 'off', `{${B}}`, '{}', '{}']);
    queries.length = 0;
    // areas of „Wegweiser schalten“ in their own setting (0.74.0)
    await withContext(pool, { bereiche: [], voll: false, schalten: [A] }, async () => undefined);
    expect(queries[1]?.text).toContain("set_config('app.schalt_bereiche', $4, true)");
    expect(queries[1]?.values).toEqual(['{}', 'off', '{}', `{${A}}`, '{}']);
  });

  it('setzt ohne Rechte einen leeren Kontext', async () => {
    const { pool, queries } = fakePool();
    await withContext(pool, NO_ACCESS, async () => undefined);
    expect(queries[1]?.values).toEqual(['{}', 'off', '{}', '{}', '{}']);
  });

  it('rollt bei Fehlern zurück und gibt die Verbindung frei', async () => {
    const { pool, client, queries } = fakePool();
    await expect(
      withContext(pool, NO_ACCESS, async () => {
        throw new Error('fehler in fn');
      }),
    ).rejects.toThrow('fehler in fn');
    expect(queries.at(-1)?.text).toBe('ROLLBACK');
    expect(client.release).toHaveBeenCalledOnce();
  });

  it('prüft die IDs, bevor eine Verbindung geholt wird', async () => {
    const { pool } = fakePool();
    await expect(
      withContext(pool, { bereiche: ['kaputt'], voll: false }, async () => 1),
    ).rejects.toThrow();
    expect(pool.connect).not.toHaveBeenCalled();
  });
});
