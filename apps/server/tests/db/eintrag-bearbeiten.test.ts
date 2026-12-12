// Changing a schedule entry (from 0.64.0): same checks as a new one, the entry itself does
// not count as an overlap, another area sees nothing, the log has before and after.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import {
  createEintrag,
  createPlaylist,
  listZeitplaene,
  updateEintrag,
} from '../../src/lib/server/inhalte.ts';
import { createTestDb, type TestDb } from './setup.ts';

const red = { id: '00000000-0000-4000-8000-000000000002', anzeigename: '[Name Redaktion]' };
let db: TestDb;
let bereichA: string;
let bereichB: string;
let gruppe: string;
let abend: string;
let tag: string;
const ctx = (bereiche: string[]): DbContext => ({ bereiche, voll: false, standorte: [] });
const inA = <T>(fn: Parameters<typeof withContext<T>>[2]) =>
  withContext(db.appPool, ctx([bereichA]), fn);

beforeAll(async () => {
  db = await createTestDb();
  const { rows } = await db.owner.query<{ id: string; kuerzel: string }>(
    "SELECT id, kuerzel FROM bereiche WHERE kuerzel IN ('oeffentlich', 'intern')",
  );
  bereichA = rows.find((r) => r.kuerzel === 'oeffentlich')!.id;
  bereichB = rows.find((r) => r.kuerzel === 'intern')!.id;
  gruppe = (
    await db.owner.query<{ id: string }>(
      `INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Foyer') RETURNING id`,
      [bereichA],
    )
  ).rows[0]!.id;
  const neu = (name: string) =>
    inA((c) => createPlaylist(c, { bereichId: bereichA, name, ausrichtung: 'beides' }, red, null));
  abend = (await neu('Abend')).id;
  tag = (await neu('Tag')).id;
});

afterAll(async () => {
  await db?.drop();
});

const eintraege = async () =>
  (await inA((c) => listZeitplaene(c))).find((g) => g.id === gruppe)!.eintraege;

describe('Eintrag bearbeiten', () => {
  it('ändert Zeiten, Tage, Playlist und Art; keine Überschneidung mit sich selbst', async () => {
    const e = await inA((c) =>
      createEintrag(
        c,
        { gruppeId: gruppe, playlistId: tag, von: '09:00', bis: '17:00' },
        red,
        null,
      ),
    );
    await inA((c) =>
      createEintrag(
        c,
        { gruppeId: gruppe, playlistId: abend, tage: [1, 2, 3, 4, 5], von: '18:00', bis: '22:00' },
        red,
        null,
      ),
    );
    // longer, but still not into the other entry
    await inA((c) =>
      updateEintrag(c, e.id, { playlistId: tag, von: '08:00', bis: '18:00' }, red, null),
    );
    // into the other entry: refused, nothing changed
    await expect(
      inA((c) =>
        updateEintrag(c, e.id, { playlistId: tag, von: '08:00', bis: '19:00' }, red, null),
      ),
    ).rejects.toThrow(/Überschneidet sich mit „Abend“/);
    let x = (await eintraege()).find((z) => z.id === e.id)!;
    expect([x.von, x.bis, x.tage]).toEqual(['08:00', '18:00', [1, 2, 3, 4, 5, 6, 7]]);

    // other days avoid the overlap; then another playlist and kind
    await inA((c) =>
      updateEintrag(
        c,
        e.id,
        { playlistId: abend, tage: [6, 7], von: '08:00', bis: '23:00' },
        red,
        null,
      ),
    );
    x = (await eintraege()).find((z) => z.id === e.id)!;
    expect([x.playlist, x.tage, x.bis]).toEqual(['Abend', [6, 7], '23:00']);
    await inA((c) =>
      updateEintrag(
        c,
        e.id,
        { playlistId: abend, art: 'spielplan', tage: [6, 7], spielstaetten: ['Spielstätte A'] },
        red,
        null,
      ),
    );
    x = (await eintraege()).find((z) => z.id === e.id)!;
    expect([x.art, x.von, x.bis]).toEqual(['spielplan', null, null]);

    const log = await db.owner.query<{
      details: { vorher: { art: string }; nachher: { art: string } };
    }>(
      `SELECT details FROM audit_log WHERE aktion = 'eintrag_geaendert' ORDER BY zeit DESC LIMIT 1`,
    );
    expect(log.rows[0]!.details.vorher.art).toBe('fest');
    expect(log.rows[0]!.details.nachher.art).toBe('spielplan');
  });

  it('ein anderer Bereich kann den Eintrag nicht ändern', async () => {
    const id = (await eintraege())[0]!.id;
    await expect(
      withContext(db.appPool, ctx([bereichB]), (c) =>
        updateEintrag(c, id, { playlistId: tag, von: '01:00', bis: '02:00' }, red, null),
      ),
    ).rejects.toThrow(/gibt es nicht mehr/);
  });
});
