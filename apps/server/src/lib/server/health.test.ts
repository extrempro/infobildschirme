import { describe, expect, it } from 'vitest';
import { checkHealth } from './health.ts';

describe('checkHealth', () => {
  it('meldet ok, wenn die Datenbank antwortet', async () => {
    const r = await checkHealth(async () => undefined);
    expect(r).toEqual({ ok: true, body: { status: 'ok', datenbank: 'ok' } });
  });

  it('meldet Fehler ohne Details, wenn die Datenbank nicht antwortet', async () => {
    const r = await checkHealth(async () => {
      throw new Error('connect ECONNREFUSED db:5432 geheim');
    });
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r.body)).not.toContain('ECONNREFUSED');
  });

  it('meldet Fehler bei Zeitüberschreitung', async () => {
    const r = await checkHealth(() => new Promise(() => undefined), 20);
    expect(r.ok).toBe(false);
  });
});
