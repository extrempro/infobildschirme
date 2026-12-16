// Overview (spec 11): editors see only the groups and campaigns of their area; no hint
// „Neu in der API“ any more (removed in 0.56.0).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import { uebersichtLaden } from '../../src/lib/server/uebersicht.ts';
import { createTestDb, type TestDb } from './setup.ts';

let db: TestDb;
let bereichA: string;
let bereichB: string;
const ctx = (bereiche: string[], voll = false): DbContext => ({ bereiche, voll, standorte: [] });

beforeAll(async () => {
  db = await createTestDb();
  const { rows } = await db.owner.query<{ id: string; kuerzel: string }>(
    "SELECT id, kuerzel FROM bereiche WHERE kuerzel IN ('oeffentlich', 'intern')",
  );
  bereichA = rows.find((r) => r.kuerzel === 'oeffentlich')!.id;
  bereichB = rows.find((r) => r.kuerzel === 'intern')!.id;
  await db.owner.query(
    `INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Foyer'), ($2, 'Kantine')`,
    [bereichA, bereichB],
  );
  await db.owner.query(
    `INSERT INTO spielplan_produktionen (schluessel, titel, erstmals_am)
     VALUES (md5('neu'), 'Produktion Neu', now() - interval '2 days'),
            (md5('alt'), 'Produktion Alt', now() - interval '20 days'),
            (md5('kampagne'), 'Produktion Kampagne', now() - interval '1 day')`,
  );
  await db.owner.query(
    `INSERT INTO spielplan_termine (auff_nr, produktion_id, beginn)
       SELECT 'A-1', id, now() + interval '10 days' FROM spielplan_produktionen WHERE titel = 'Produktion Neu'`,
  );
  await db.owner.query(
    `INSERT INTO kampagnen (bereich_id, produktion_id, start)
       SELECT $1, id, current_date FROM spielplan_produktionen WHERE titel = 'Produktion Kampagne'`,
    [bereichA],
  );
});

afterAll(async () => {
  await db?.drop();
});

describe('Übersicht', () => {
  it('Redaktion sieht nur die Gruppen ihres Bereichs und keine Geräte', async () => {
    const u = await withContext(db.appPool, ctx([bereichA]), (c) =>
      uebersichtLaden(c, { it: false }),
    );
    expect(u.gruppen.map((g) => g.name)).toEqual(['Foyer']);
    expect(u.gruppen[0]!.player).toEqual([]);
    expect(u.zahlen.online).toBeNull();
    expect(u.zahlen.gesamt).toBeNull();
    // the timeline covers the whole of 6–24 h
    const l = u.gruppen[0]!.leiste;
    const summe = l.stuecke.reduce((s, x) => s + x.breite, 0);
    expect(summe).toBeCloseTo(100);
    const b = await withContext(db.appPool, ctx([bereichB]), (c) =>
      uebersichtLaden(c, { it: false }),
    );
    expect(b.gruppen.map((g) => g.name)).toEqual(['Kantine']);
  });

  it('IT sieht alle Gruppen und die Zahl der Bildschirme', async () => {
    const u = await withContext(db.appPool, ctx([bereichA, bereichB], true), (c) =>
      uebersichtLaden(c, { it: true }),
    );
    expect(u.gruppen.map((g) => g.name).sort()).toEqual(['Foyer', 'Kantine']);
    expect(u.zahlen).toMatchObject({ online: 0, gesamt: 0, offline: 0, warnung: 0 });
  });

  it('nennt keine neuen Produktionen aus der API', async () => {
    const u = await withContext(db.appPool, ctx([bereichA]), (c) =>
      uebersichtLaden(c, { it: false }),
    );
    expect(u.aufmerksamkeit.map((h) => h.titel)).not.toContain('Produktion Neu');
    expect(u.zahlen).not.toHaveProperty('neu');
  });

  it('Lücken heute: nur Gruppen mit Einträgen, die erste zuerst', async () => {
    const leer = await withContext(db.appPool, ctx([bereichA]), (c) =>
      uebersichtLaden(c, { it: false }),
    );
    expect(leer.zahlen.luecken).toEqual({ anzahl: 0, erste: null });
    const p = await db.owner.query<{ id: string }>(
      `INSERT INTO playlists (bereich_id, name) VALUES ($1, 'Abend') RETURNING id`,
      [bereichA],
    );
    const g = await db.owner.query<{ id: string }>("SELECT id FROM gruppen WHERE name = 'Foyer'");
    // 00:00–00:01 only: the rest of the day is a gap
    await db.owner.query(
      `INSERT INTO zeitplan_eintraege (bereich_id, gruppe_id, playlist_id, tage, von, bis)
       VALUES ($1, $2, $3, '{1,2,3,4,5,6,7}', '00:00', '00:01')`,
      [bereichA, g.rows[0]!.id, p.rows[0]!.id],
    );
    const mittag = new Date('2027-01-12T11:00:00Z'); // 12:00 in Berlin
    const u = await withContext(db.appPool, ctx([bereichA]), (c) =>
      uebersichtLaden(c, { it: false }, mittag),
    );
    expect(u.zahlen.luecken).toEqual({
      anzahl: 1,
      erste: { id: g.rows[0]!.id, gruppe: 'Foyer', ab: 'jetzt' },
    });
  });

  it('Hinweise: laufende und geplante je Bereich (0.102.0)', async () => {
    await db.owner.query(
      `INSERT INTO hinweise (bereich_id, titel, art, ab, bis) VALUES
         ($1, 'Läuft A', 'band', now() - interval '1 hour', now() + interval '1 hour'),
         ($1, 'Geplant A', 'band', now() + interval '1 day', now() + interval '2 days'),
         ($1, 'Vorbei A', 'band', now() - interval '2 days', now() - interval '1 day'),
         ($2, 'Läuft B', 'folie', now() - interval '1 hour', now() + interval '1 hour')`,
      [bereichA, bereichB],
    );
    const a = await withContext(db.appPool, ctx([bereichA]), (c) =>
      uebersichtLaden(c, { it: false }),
    );
    expect(a.zahlen.hinweise).toEqual({ laeuft: 1, geplant: 1 });
    const beide = await withContext(db.appPool, ctx([bereichA, bereichB]), (c) =>
      uebersichtLaden(c, { it: false }),
    );
    expect(beide.zahlen.hinweise).toEqual({ laeuft: 2, geplant: 1 });
  });
});
