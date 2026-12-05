import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NO_ACCESS, withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import { createTestDb, type TestDb } from './setup.ts';

let db: TestDb;
let bereichA: string;
let bereichB: string;

const ctx = (bereiche: string[], voll = false): DbContext => ({ bereiche, voll });

beforeAll(async () => {
  db = await createTestDb();
  const { rows } = await db.owner.query<{ id: string; kuerzel: string }>(
    "SELECT id, kuerzel FROM bereiche WHERE kuerzel IN ('oeffentlich', 'intern')",
  );
  bereichA = rows.find((r) => r.kuerzel === 'oeffentlich')!.id;
  bereichB = rows.find((r) => r.kuerzel === 'intern')!.id;
  await db.owner.query(
    `INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Gruppe A1'), ($1, 'Gruppe A2'), ($2, 'Gruppe B1')`,
    [bereichA, bereichB],
  );
  await db.owner.query(
    `INSERT INTO audit_log (bereich_id, modul, aktion, ergebnis) VALUES
       ($1, 'test', 'eintrag_a', 'ok'),
       ($2, 'test', 'eintrag_b', 'ok'),
       (NULL, 'anmeldung', 'angemeldet', 'ok')`,
    [bereichA, bereichB],
  );
});

afterAll(async () => {
  await db?.drop();
});

describe('Row Level Security nach Bereich', () => {
  it('zeigt nur Gruppen des eigenen Bereichs', async () => {
    const names = await withContext(db.appPool, ctx([bereichA]), async (c) => {
      const r = await c.query<{ name: string }>('SELECT name FROM gruppen ORDER BY name');
      return r.rows.map((x) => x.name);
    });
    expect(names).toEqual(['Gruppe A1', 'Gruppe A2']);
  });

  it('ein anderer Bereich sieht nichts aus Bereich A', async () => {
    const names = await withContext(db.appPool, ctx([bereichB]), async (c) => {
      const r = await c.query<{ name: string }>('SELECT name FROM gruppen ORDER BY name');
      return r.rows.map((x) => x.name);
    });
    expect(names).toEqual(['Gruppe B1']);
  });

  it('ohne Kontext liefert jede Abfrage nichts', async () => {
    const counts = await withContext(db.appPool, NO_ACCESS, async (c) => {
      const g = await c.query('SELECT 1 FROM gruppen');
      const b = await c.query('SELECT 1 FROM bereiche');
      const a = await c.query('SELECT 1 FROM audit_log');
      return [g.rowCount, b.rowCount, a.rowCount];
    });
    expect(counts).toEqual([0, 0, 0]);
  });

  it('ohne Transaktion und ohne gesetzten Kontext liefert die Abfrage nichts', async () => {
    const r = await db.appPool.query('SELECT 1 FROM gruppen');
    expect(r.rowCount).toBe(0);
  });

  it('der Kontext endet mit der Transaktion und bleibt nicht an der Verbindung hängen', async () => {
    const client = await db.appPool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.bereiche', $1, true)", [`{${bereichA}}`]);
      const inside = await client.query('SELECT 1 FROM gruppen');
      await client.query('COMMIT');
      const after = await client.query('SELECT 1 FROM gruppen');
      expect(inside.rowCount).toBe(2);
      expect(after.rowCount).toBe(0);
    } finally {
      client.release();
    }
  });

  it('verhindert das Anlegen in einem fremden Bereich', async () => {
    await expect(
      withContext(db.appPool, ctx([bereichA]), (c) =>
        c.query("INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Fremd')", [bereichB]),
      ),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('verhindert das Verschieben in einen fremden Bereich', async () => {
    await expect(
      withContext(db.appPool, ctx([bereichA]), (c) =>
        c.query("UPDATE gruppen SET bereich_id = $1 WHERE name = 'Gruppe A1'", [bereichB]),
      ),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('ändert und löscht keine Zeilen eines fremden Bereichs', async () => {
    const [updated, deleted] = await withContext(db.appPool, ctx([bereichA]), async (c) => {
      const u = await c.query("UPDATE gruppen SET name = 'Übernommen' WHERE name = 'Gruppe B1'");
      const d = await c.query("DELETE FROM gruppen WHERE name = 'Gruppe B1'");
      return [u.rowCount, d.rowCount];
    });
    expect([updated, deleted]).toEqual([0, 0]);
    const still = await db.owner.query("SELECT 1 FROM gruppen WHERE name = 'Gruppe B1'");
    expect(still.rowCount).toBe(1);
  });

  it('zeigt nur die Bereiche aus dem Kontext', async () => {
    const kuerzel = await withContext(db.appPool, ctx([bereichA, bereichB]), async (c) => {
      const r = await c.query<{ kuerzel: string }>('SELECT kuerzel FROM bereiche ORDER BY kuerzel');
      return r.rows.map((x) => x.kuerzel);
    });
    expect(kuerzel).toEqual(['intern', 'oeffentlich']);
  });
});

describe('Rollen-Zuweisungen', () => {
  it('dürfen nur mit voller Sicht geändert werden', async () => {
    const { rows } = await db.owner.query<{ id: string }>(
      "INSERT INTO benutzer (art, anzeigename, oidc_sub) VALUES ('sso', '[Name]', 'sub-1') RETURNING id",
    );
    const benutzer = rows[0]!.id;
    await expect(
      withContext(db.appPool, ctx([bereichA]), (c) =>
        c.query(
          "INSERT INTO rollen_zuweisungen (benutzer_id, rolle, bereich_id, quelle) VALUES ($1, 'redaktion', $2, 'manuell')",
          [benutzer, bereichA],
        ),
      ),
    ).rejects.toMatchObject({ code: '42501' });

    await withContext(db.appPool, ctx([bereichA, bereichB], true), (c) =>
      c.query(
        "INSERT INTO rollen_zuweisungen (benutzer_id, rolle, bereich_id, quelle) VALUES ($1, 'redaktion', $2, 'manuell')",
        [benutzer, bereichA],
      ),
    );
    const seenByB = await withContext(db.appPool, ctx([bereichB]), (c) =>
      c.query('SELECT 1 FROM rollen_zuweisungen'),
    );
    expect(seenByB.rowCount).toBe(0);
  });

  it('prüfen die Geltung je Rolle', async () => {
    const { rows } = await db.owner.query<{ id: string }>(
      "INSERT INTO benutzer (art, anzeigename, oidc_sub) VALUES ('sso', '[Name]', 'sub-2') RETURNING id",
    );
    await expect(
      db.owner.query(
        "INSERT INTO rollen_zuweisungen (benutzer_id, rolle, bereich_id, quelle) VALUES ($1, 'verwaltung', $2, 'sso')",
        [rows[0]!.id, bereichA],
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });
});

describe('Protokoll (nur anhängen)', () => {
  it('Bereich A sieht nur eigene Einträge, keine ohne Bereich', async () => {
    const aktionen = await withContext(db.appPool, ctx([bereichA]), async (c) => {
      const r = await c.query<{ aktion: string }>(
        "SELECT aktion FROM audit_log WHERE modul <> 'protokoll'",
      );
      return r.rows.map((x) => x.aktion);
    });
    expect(aktionen).toEqual(['eintrag_a']);
  });

  it('volle Sicht sieht auch Einträge ohne Bereich', async () => {
    const aktionen = await withContext(db.appPool, ctx([bereichA, bereichB], true), async (c) => {
      const r = await c.query<{ aktion: string }>(
        "SELECT aktion FROM audit_log WHERE modul IN ('test', 'anmeldung') ORDER BY aktion",
      );
      return r.rows.map((x) => x.aktion);
    });
    expect(aktionen).toEqual(['angemeldet', 'eintrag_a', 'eintrag_b']);
  });

  it('die Anwendung darf Einträge schreiben, aber nicht für fremde Bereiche', async () => {
    await withContext(db.appPool, ctx([bereichA]), (c) =>
      c.query(
        "INSERT INTO audit_log (bereich_id, modul, aktion, ergebnis) VALUES ($1, 'test', 'neu', 'ok')",
        [bereichA],
      ),
    );
    await expect(
      withContext(db.appPool, ctx([bereichA]), (c) =>
        c.query(
          "INSERT INTO audit_log (bereich_id, modul, aktion, ergebnis) VALUES ($1, 'test', 'neu', 'ok')",
          [bereichB],
        ),
      ),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('die Anwendung darf nicht ändern oder löschen', async () => {
    const voll = ctx([bereichA, bereichB], true);
    await expect(
      withContext(db.appPool, voll, (c) => c.query("UPDATE audit_log SET aktion = 'x'")),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      withContext(db.appPool, voll, (c) => c.query('DELETE FROM audit_log')),
    ).rejects.toMatchObject({
      code: '42501',
    });
  });

  it('auch der Eigentümer kann nicht ändern, leeren oder junge Einträge löschen', async () => {
    await expect(db.owner.query("UPDATE audit_log SET aktion = 'x'")).rejects.toThrow(
      /nicht geändert/,
    );
    await expect(db.owner.query('TRUNCATE audit_log')).rejects.toThrow(/nicht geleert/);
    await expect(db.owner.query('DELETE FROM audit_log')).rejects.toThrow(/jünger als 30 Tage/);
  });

  it('die Bereinigung löscht nur ältere Einträge und protokolliert sich', async () => {
    await db.owner.query(
      `INSERT INTO audit_log (zeit, modul, aktion, ergebnis) VALUES
         (now() - interval '120 days', 'test', 'alt', 'ok'),
         (now() - interval '40 days', 'test', 'mittel', 'ok')`,
    );
    const r = await db.jobsPool.query<{ n: string }>('SELECT audit_log_bereinigen(90) AS n');
    expect(Number(r.rows[0]!.n)).toBe(1);
    const rest = await db.owner.query<{ aktion: string }>(
      "SELECT aktion FROM audit_log WHERE aktion IN ('alt', 'mittel', 'bereinigt') ORDER BY aktion",
    );
    expect(rest.rows.map((x) => x.aktion)).toEqual(['bereinigt', 'mittel']);
  });

  it('die Bereinigung lehnt Fristen unter 30 und über 3650 Tagen ab', async () => {
    await expect(db.jobsPool.query('SELECT audit_log_bereinigen(29)')).rejects.toMatchObject({
      code: '22023',
    });
    await expect(db.jobsPool.query('SELECT audit_log_bereinigen(3651)')).rejects.toMatchObject({
      code: '22023',
    });
  });

  it('die Anwendung selbst darf die Bereinigung nicht aufrufen', async () => {
    await expect(db.appPool.query('SELECT audit_log_bereinigen(90)')).rejects.toMatchObject({
      code: '42501',
    });
  });
});
