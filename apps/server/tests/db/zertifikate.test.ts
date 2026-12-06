// Server certificates (migration 0006): only the worker reports the state, through one
// function that also writes the log; the app role may only read it.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext } from '../../src/lib/server/db/context.ts';
import { zertifikatsWarnungen } from '../../src/lib/server/ca/stand.ts';
import { createTestDb, type TestDb } from './setup.ts';

let db: TestDb;
const DAY = 864e5;

beforeAll(async () => {
  db = await createTestDb();
});
afterAll(async () => {
  await db?.drop();
});

describe('server_zertifikate', () => {
  it('Worker meldet eine Erneuerung; sie steht im Protokoll', async () => {
    const bis = new Date(Date.now() + 397 * DAY);
    await db.jobsPool.query('SELECT server_zertifikat_melden($1, $2, true, NULL)', [
      'gateway',
      bis,
    ]);
    const z = await db.owner.query('SELECT * FROM server_zertifikate WHERE art = $1', ['gateway']);
    expect(z.rows[0].gueltig_bis.getTime()).toBe(bis.getTime());
    expect(z.rows[0].erneuert_am).not.toBeNull();
    const log = await db.owner.query(
      "SELECT objekt, ergebnis FROM audit_log WHERE aktion = 'zertifikat_erneuert'",
    );
    expect(log.rows).toEqual([{ objekt: 'gateway', ergebnis: 'ok' }]);
  });

  it('ein Fehler behält das alte Ablaufdatum und landet im Protokoll', async () => {
    const vorher = await db.owner.query(
      "SELECT gueltig_bis, erneuert_am FROM server_zertifikate WHERE art = 'gateway'",
    );
    await db.jobsPool.query('SELECT server_zertifikat_melden($1, NULL, false, $2)', [
      'gateway',
      'Schlüssel der Zwischen-CA nicht lesbar',
    ]);
    const z = await db.owner.query("SELECT * FROM server_zertifikate WHERE art = 'gateway'");
    expect(z.rows[0].gueltig_bis).toEqual(vorher.rows[0].gueltig_bis);
    expect(z.rows[0].erneuert_am).toEqual(vorher.rows[0].erneuert_am);
    expect(z.rows[0].fehler).toContain('nicht lesbar');
    const log = await db.owner.query(
      "SELECT ergebnis FROM audit_log WHERE aktion = 'zertifikat_erneuert' ORDER BY id",
    );
    expect(log.rows.map((r) => r.ergebnis)).toEqual(['ok', 'fehler']);
  });

  it('nur gültige Arten', async () => {
    await expect(
      db.jobsPool.query("SELECT server_zertifikat_melden('anderes', now(), false, NULL)"),
    ).rejects.toThrow();
  });

  it('die App liest nur; schreiben darf sie weder direkt noch über die Funktion', async () => {
    await expect(
      db.appPool.query("SELECT server_zertifikat_melden('manifest', now(), true, NULL)"),
    ).rejects.toThrow(/permission denied/);
    await expect(db.appPool.query("UPDATE server_zertifikate SET fehler = 'x'")).rejects.toThrow(
      /permission denied/,
    );
    await expect(db.jobsPool.query('DELETE FROM server_zertifikate')).rejects.toThrow(
      /permission denied/,
    );
    await expect(db.gatewayPool.query('SELECT * FROM server_zertifikate')).rejects.toThrow(
      /permission denied/,
    );
  });

  it('die Übersicht warnt bei Fehler und bald ablaufender Zwischen-CA', async () => {
    await db.jobsPool.query('SELECT server_zertifikat_melden($1, $2, false, NULL)', [
      'zwischen',
      new Date(Date.now() + 100 * DAY),
    ]);
    await db.jobsPool.query('SELECT server_zertifikat_melden($1, $2, true, NULL)', [
      'manifest',
      new Date(Date.now() + 397 * DAY),
    ]);
    await db.jobsPool.query('SELECT server_zertifikat_melden($1, $2, false, NULL)', [
      'gateway',
      new Date(Date.now() + 3 * DAY),
    ]);
    const w = await withContext(db.appPool, { bereiche: [], voll: true }, (c) =>
      zertifikatsWarnungen(c),
    );
    expect(w.map((x) => [x.art, x.vonHand, x.abgelaufen])).toEqual([
      ['gateway', false, false],
      ['zwischen', true, false],
    ]);
  });
});
