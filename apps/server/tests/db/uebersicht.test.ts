// Overview (spec 11): editors see only the groups and campaigns of their area; „Neu in der API“
// shows productions of the last 7 days without focus slide or campaign.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import { neueProduktionen, uebersichtLaden } from '../../src/lib/server/uebersicht.ts';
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
      uebersichtLaden(c, { it: false, spielplan: true }),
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
      uebersichtLaden(c, { it: false, spielplan: false }),
    );
    expect(b.gruppen.map((g) => g.name)).toEqual(['Kantine']);
    expect(b.zahlen.neu).toBeNull();
    expect(b.aufmerksamkeit.some((h) => h.art === 'neu')).toBe(false);
  });

  it('IT sieht alle Gruppen und die Zahl der Bildschirme', async () => {
    const u = await withContext(db.appPool, ctx([bereichA, bereichB], true), (c) =>
      uebersichtLaden(c, { it: true, spielplan: true }),
    );
    expect(u.gruppen.map((g) => g.name).sort()).toEqual(['Foyer', 'Kantine']);
    expect(u.zahlen).toMatchObject({ online: 0, gesamt: 0, offline: 0, warnung: 0 });
  });

  it('Neu in der API: nur die letzten 7 Tage, ohne Fokus-Folie oder Kampagne', async () => {
    const neu = await withContext(db.appPool, ctx([bereichA]), (c) => neueProduktionen(c));
    expect(neu.map((p) => p.titel)).toEqual(['Produktion Neu']);
    expect(neu[0]!.naechster).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const u = await withContext(db.appPool, ctx([bereichA]), (c) =>
      uebersichtLaden(c, { it: false, spielplan: true }),
    );
    const h = u.aufmerksamkeit.find((x) => x.art === 'neu')!;
    expect(h.titel).toBe('Produktion Neu');
    expect(h.links.map((l) => l.href)).toEqual([
      `/inhalte/playlists?fokus=${neu[0]!.id}`,
      `/inhalte/kampagnen/neu?produktion=${neu[0]!.id}`,
    ]);
    expect(u.zahlen.neu).toBe(1);
  });
});
