// Contents (migration 0004): Row Level Security per area, area guard rails, rights of the
// worker and gateway roles, and the rules of slides and schedule entries.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import {
  addFolie,
  createEintrag,
  createMedium,
  createPlaylist,
  deleteMedium,
  deletePlaylist,
  getPlaylist,
  InhaltFehler,
  listMedien,
  listPlaylists,
  moveFolie,
  removeFolie,
  setAbschaltzeit,
  setDauer,
} from '../../src/lib/server/inhalte.ts';
import { createTestDb, type TestDb } from './setup.ts';

const red = { id: '00000000-0000-4000-8000-000000000002', anzeigename: '[Name Redaktion]' };
let db: TestDb;
let bereichA: string;
let bereichB: string;
let gruppeA: string;
let gruppeB: string;
const ctx = (bereiche: string[]): DbContext => ({ bereiche, voll: false, standorte: [] });
const inA = <T>(fn: Parameters<typeof withContext<T>>[2]) =>
  withContext(db.appPool, ctx([bereichA]), fn);
let sha = 0;

async function medium(bereich: string, name: string, art: 'bild' | 'video' = 'bild') {
  sha += 1;
  return withContext(db.appPool, ctx([bereich]), (c) =>
    createMedium(
      c,
      {
        bereichId: bereich,
        name,
        art,
        datei: { sha256: sha.toString(16).padStart(64, '0'), mime: 'image/png', groesse: 10 },
      },
      red,
      null,
    ),
  );
}

beforeAll(async () => {
  db = await createTestDb();
  const { rows } = await db.owner.query<{ id: string; kuerzel: string }>(
    "SELECT id, kuerzel FROM bereiche WHERE kuerzel IN ('oeffentlich', 'intern')",
  );
  bereichA = rows.find((r) => r.kuerzel === 'oeffentlich')!.id;
  bereichB = rows.find((r) => r.kuerzel === 'intern')!.id;
  const g = await db.owner.query<{ id: string; bereich_id: string }>(
    `INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Foyer'), ($2, 'Kantine') RETURNING id, bereich_id`,
    [bereichA, bereichB],
  );
  gruppeA = g.rows.find((r) => r.bereich_id === bereichA)!.id;
  gruppeB = g.rows.find((r) => r.bereich_id === bereichB)!.id;
});

afterAll(async () => {
  await db?.drop();
});

describe('Inhalte je Bereich (RLS)', () => {
  it('Medien und Playlists sieht nur der eigene Bereich', async () => {
    await medium(bereichA, 'Plakat A');
    await medium(bereichB, 'Plakat B');
    await inA((c) =>
      createPlaylist(c, { bereichId: bereichA, name: 'Liste A', ausrichtung: 'beides' }, red, null),
    );
    const a = await inA(async (c) => ({ m: await listMedien(c), p: await listPlaylists(c) }));
    expect(a.m.map((m) => m.name)).toEqual(['Plakat A']);
    expect(a.p.map((p) => p.name)).toEqual(['Liste A']);
    const leer = await withContext(db.appPool, ctx([]), async (c) => ({
      m: await listMedien(c),
      p: await listPlaylists(c),
    }));
    expect(leer).toEqual({ m: [], p: [] });
  });

  it('in einem fremden Bereich lässt sich nichts anlegen', async () => {
    await expect(
      inA((c) =>
        createPlaylist(c, { bereichId: bereichB, name: 'Fremd', ausrichtung: 'quer' }, red, null),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it('ein Medium aus Bereich B kommt nicht in eine Playlist aus Bereich A', async () => {
    const b = await medium(bereichB, 'Nur B');
    const p = await inA((c) =>
      createPlaylist(
        c,
        { bereichId: bereichA, name: 'Gemischt', ausrichtung: 'beides' },
        red,
        null,
      ),
    );
    // Not visible in area A: the medium does not exist from there.
    await expect(inA((c) => addFolie(c, p.id, b.id, red, null))).rejects.toThrow(InhaltFehler);
    // Even with both areas in context the composite foreign key refuses it.
    await expect(
      withContext(db.appPool, ctx([bereichA, bereichB]), (c) => addFolie(c, p.id, b.id, red, null)),
    ).rejects.toThrow(/anderen Bereich/);
  });

  it('eine Playlist aus Bereich A lässt sich keiner Gruppe aus Bereich B zuweisen', async () => {
    const p = await inA((c) =>
      createPlaylist(c, { bereichId: bereichA, name: 'Nur A', ausrichtung: 'beides' }, red, null),
    );
    await expect(
      withContext(db.appPool, ctx([bereichA, bereichB]), (c) =>
        createEintrag(
          c,
          { gruppeId: gruppeB, playlistId: p.id, von: '07:00', bis: '22:00' },
          red,
          null,
        ),
      ),
    ).rejects.toThrow(/anderen Bereich/);
  });
});

describe('Folien', () => {
  it('Reihenfolge mit Pfeilen, Dauer nur für Bilder, Lücken schließen sich', async () => {
    const [x, y, z] = [
      await medium(bereichA, 'X'),
      await medium(bereichA, 'Y'),
      await medium(bereichA, 'Z', 'video'),
    ];
    const p = await inA((c) =>
      createPlaylist(
        c,
        { bereichId: bereichA, name: 'Reihenfolge', ausrichtung: 'beides' },
        red,
        null,
      ),
    );
    for (const m of [x, y, z]) await inA((c) => addFolie(c, p.id, m.id, red, null));
    const namen = async () =>
      (await inA((c) => getPlaylist(c, p.id)))!.folienliste.map((f) => [f.medium, f.position]);
    expect(await namen()).toEqual([
      ['X', 0],
      ['Y', 1],
      ['Z', 2],
    ]);

    const folien = (await inA((c) => getPlaylist(c, p.id)))!.folienliste;
    await inA((c) => moveFolie(c, p.id, folien[2]!.id, 'hoch'));
    expect(await namen()).toEqual([
      ['X', 0],
      ['Z', 1],
      ['Y', 2],
    ]);
    await inA((c) => moveFolie(c, p.id, folien[0]!.id, 'hoch')); // already first: unchanged
    expect(await namen()).toEqual([
      ['X', 0],
      ['Z', 1],
      ['Y', 2],
    ]);

    await inA((c) => setDauer(c, p.id, folien[0]!.id, 20));
    await expect(inA((c) => setDauer(c, p.id, folien[0]!.id, 2))).rejects.toThrow(
      /zwischen 3 und 600/,
    );
    await expect(inA((c) => setDauer(c, p.id, folien[2]!.id, 20))).rejects.toThrow(
      /nur bei Bildern/,
    );

    await inA((c) => removeFolie(c, p.id, folien[0]!.id, red, null));
    expect(await namen()).toEqual([
      ['Z', 0],
      ['Y', 1],
    ]);
  });

  it('ein verwendetes Medium lässt sich nicht löschen', async () => {
    const m = await medium(bereichA, 'Verwendet');
    const p = await inA((c) =>
      createPlaylist(
        c,
        { bereichId: bereichA, name: 'Mit Medium', ausrichtung: 'beides' },
        red,
        null,
      ),
    );
    await inA((c) => addFolie(c, p.id, m.id, red, null));
    await expect(inA((c) => deleteMedium(c, m.id, red, null))).rejects.toThrow(/„Mit Medium“/);
    await inA((c) => deletePlaylist(c, p.id, red, null));
    await inA((c) => deleteMedium(c, m.id, red, null));
  });

  it('gleicher Name je Bereich nur einmal', async () => {
    await inA((c) =>
      createPlaylist(c, { bereichId: bereichA, name: 'Doppelt', ausrichtung: 'beides' }, red, null),
    );
    await expect(
      inA((c) =>
        createPlaylist(
          c,
          { bereichId: bereichA, name: 'Doppelt', ausrichtung: 'beides' },
          red,
          null,
        ),
      ),
    ).rejects.toThrow(/gibt es in diesem Bereich schon/);
  });
});

describe('Zeitplan', () => {
  it('lehnt Überschneidungen ab und warnt vor der Abschaltzeit', async () => {
    const p = await inA((c) =>
      createPlaylist(c, { bereichId: bereichA, name: 'Tag', ausrichtung: 'beides' }, red, null),
    );
    await inA((c) =>
      setAbschaltzeit(
        c,
        gruppeA,
        { aus_ab: '23:00', an_um: '06:00', wochenende: false },
        red,
        null,
      ),
    );
    const e = await inA((c) =>
      createEintrag(
        c,
        { gruppeId: gruppeA, playlistId: p.id, von: '07:00', bis: '22:00' },
        red,
        null,
      ),
    );
    expect(e.warnung).toBeNull();
    await expect(
      inA((c) =>
        createEintrag(
          c,
          { gruppeId: gruppeA, playlistId: p.id, von: '21:00', bis: '23:00' },
          red,
          null,
        ),
      ),
    ).rejects.toThrow(/Überschneidet sich mit „Tag“ \(täglich 07:00–22:00\)/);
    const nacht = await inA((c) =>
      createEintrag(
        c,
        { gruppeId: gruppeA, playlistId: p.id, von: '22:00', bis: '00:30' },
        red,
        null,
      ),
    );
    expect(nacht.warnung).toMatch(/Abschaltzeit/);
    // The playlist cannot be deleted while it is scheduled.
    await expect(inA((c) => deletePlaylist(c, p.id, red, null))).rejects.toThrow(/Beende zuerst/);
  });

  it('Abschaltzeit mit gleicher Uhrzeit wird abgelehnt', async () => {
    await expect(
      inA((c) =>
        setAbschaltzeit(
          c,
          gruppeA,
          { aus_ab: '06:00', an_um: '06:00', wochenende: false },
          red,
          null,
        ),
      ),
    ).rejects.toThrow(/unterscheiden/);
  });
});

describe('Rechte der Rollen', () => {
  it('der Worker ändert an Medien nur Status und Meldung', async () => {
    const m = await medium(bereichA, 'Worker');
    await db.jobsPool.query("UPDATE medien SET status = 'fertig' WHERE id = $1", [m.id]);
    await expect(
      db.jobsPool.query("UPDATE medien SET name = 'x' WHERE id = $1", [m.id]),
    ).rejects.toThrow(/permission denied/);
    await expect(db.jobsPool.query('DELETE FROM playlists')).rejects.toThrow(/permission denied/);
  });

  it('die Anwendung schreibt keine Manifeste, das Gateway liest nur über seine Funktion', async () => {
    await expect(
      withContext(db.appPool, { bereiche: [bereichA], voll: true }, (c) =>
        c.query('DELETE FROM manifeste'),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(db.gatewayPool.query('SELECT * FROM manifeste')).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      db.gatewayPool.query(
        "SELECT * FROM gateway_manifest('00000000-0000-4000-8000-000000000000')",
      ),
    ).resolves.toMatchObject({ rowCount: 0 });
  });
});
