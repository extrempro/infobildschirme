// „Versetzt abspielen“ of a group (migration 0058): the Redaktion switches it with the order
// of the screens; the manifest gives every screen its position; other areas see nothing.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import {
  WiedergabeFehler,
  wiedergabeLaden,
  wiedergabeSetzen,
} from '../../src/lib/server/gruppe-wiedergabe.ts';
import { bestandLaden, manifestFuer } from '../../src/lib/server/manifest/bauen.ts';
import { createTestDb, type TestDb } from './setup.ts';

const red = { id: '00000000-0000-4000-8000-000000000002', anzeigename: '[Name Redaktion]' };
let db: TestDb;
let gruppe: string;
let ctx: DbContext;
let fremd: DbContext;
const s: string[] = [];

beforeAll(async () => {
  db = await createTestDb();
  const bereich = (
    await db.owner.query<{ id: string }>("SELECT id FROM bereiche WHERE kuerzel = 'oeffentlich'")
  ).rows[0]!.id;
  const intern = (
    await db.owner.query<{ id: string }>("SELECT id FROM bereiche WHERE kuerzel = 'intern'")
  ).rows[0]!.id;
  ctx = { bereiche: [bereich], voll: false, standorte: [] };
  fremd = { bereiche: [intern], voll: false, standorte: [] };
  gruppe = (
    await db.owner.query<{ id: string }>(
      "INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Foyer') RETURNING id",
      [bereich],
    )
  ).rows[0]!.id;
  const st = await db.owner.query<{ id: string }>(
    "INSERT INTO standorte (kuerzel, name) VALUES ('standort-a', 'Standort A') RETURNING id",
  );
  for (const name of ['Eingang', 'Treppe', 'Garderobe']) {
    const r = await db.owner.query<{ id: string }>(
      `INSERT INTO bildschirme (bereich_id, gruppe_id, standort_id, name, ausrichtung)
       VALUES ($1, $2, $3, $4, 'quer') RETURNING id`,
      [bereich, gruppe, st.rows[0]!.id, name],
    );
    s.push(r.rows[0]!.id);
  }
});

afterAll(async () => {
  await db?.drop();
});

async function versatzImManifest(): Promise<Record<string, number | undefined>> {
  const bestand = await bestandLaden(db.jobsPool);
  return Object.fromEntries(
    s.map((id) => {
      const z = bestand.bildschirme.find((b) => b.id === id)!;
      return [id, manifestFuer(z, bestand).bildschirm.versatz];
    }),
  );
}

describe('Gruppe versetzt abspielen', () => {
  it('ist zuerst aus; ohne Versatz kein Feld im Manifest', async () => {
    const w = await withContext(db.appPool, ctx, (c) => wiedergabeLaden(c, gruppe));
    expect(w?.versetzt).toBe(false);
    expect(w?.bildschirme.map((b) => b.id)).toEqual(s);
    expect(Object.values(await versatzImManifest())).toEqual([undefined, undefined, undefined]);
  });

  it('Redaktion schaltet um und ordnet; Manifest und Protokoll folgen', async () => {
    await withContext(db.appPool, ctx, (c) =>
      wiedergabeSetzen(c, gruppe, true, [s[2]!, s[0]!, s[1]!], red, null),
    );
    const v = await versatzImManifest();
    expect([v[s[2]!], v[s[0]!], v[s[1]!]]).toEqual([0, 1, 2]);
    const w = await withContext(db.appPool, ctx, (c) => wiedergabeLaden(c, gruppe));
    expect(w?.bildschirme.map((b) => b.id)).toEqual([s[2], s[0], s[1]]);
    const log = await db.owner.query<{ details: { nachher: { versetzt: boolean } } }>(
      "SELECT details FROM audit_log WHERE aktion = 'wiedergabe_geaendert'",
    );
    expect(log.rows[0]!.details.nachher.versetzt).toBe(true);
  });

  it('neue Bildschirme kommen ans Ende; fremde IDs werden abgelehnt', async () => {
    await withContext(db.appPool, ctx, (c) =>
      wiedergabeSetzen(c, gruppe, true, [s[1]!], red, null),
    );
    const v = await versatzImManifest();
    expect([v[s[1]!], v[s[0]!], v[s[2]!]]).toEqual([0, 1, 2]);
    await expect(
      withContext(db.appPool, ctx, (c) =>
        wiedergabeSetzen(c, gruppe, true, ['00000000-0000-4000-8000-0000000000ff'], red, null),
      ),
    ).rejects.toThrow(WiedergabeFehler);
    await expect(
      withContext(db.appPool, ctx, (c) =>
        wiedergabeSetzen(c, gruppe, true, [s[0]!, s[0]!], red, null),
      ),
    ).rejects.toThrow(WiedergabeFehler);
  });

  it('ein anderer Bereich sieht und ändert die Gruppe nicht', async () => {
    expect(await withContext(db.appPool, fremd, (c) => wiedergabeLaden(c, gruppe))).toBeNull();
    await expect(
      withContext(db.appPool, fremd, (c) => wiedergabeSetzen(c, gruppe, false, [], red, null)),
    ).rejects.toThrow(WiedergabeFehler);
    const g = await db.owner.query<{ versetzt: boolean }>(
      'SELECT versetzt FROM gruppen WHERE id = $1',
      [gruppe],
    );
    expect(g.rows[0]!.versetzt).toBe(true);
  });

  it('nennt Playlists mit nur einer Folie, die automatische Auswahl zählt nicht', async () => {
    const bereich = ctx.bereiche[0]!;
    const pl = async (name: string, vorlagen: (string | null)[]) => {
      const p = await db.owner.query<{ id: string }>(
        "INSERT INTO playlists (bereich_id, name, ausrichtung) VALUES ($1, $2, 'beides') RETURNING id",
        [bereich, name],
      );
      for (const [i, v] of vorlagen.entries()) {
        const f = await db.owner.query<{ id: string }>(
          v
            ? "INSERT INTO folien (bereich_id, art, vorlage, dauer_ms) VALUES ($1, 'vorlage', $2, 10000) RETURNING id"
            : "INSERT INTO folien (bereich_id, art, vorlage, dauer_ms) VALUES ($1, 'vorlage', 'monat', 10000) RETURNING id",
          v ? [bereich, v] : [bereich],
        );
        await db.owner.query(
          'INSERT INTO playlist_folien (playlist_id, folie_id, bereich_id, position) VALUES ($1, $2, $3, $4)',
          [p.rows[0]!.id, f.rows[0]!.id, bereich, i],
        );
      }
      await db.owner.query(
        "INSERT INTO zeitplan_eintraege (bereich_id, gruppe_id, playlist_id, tage, von, bis) VALUES ($1, $2, $3, '{1}', '08:00', '09:00')",
        [bereich, gruppe, p.rows[0]!.id],
      );
    };
    await pl('Eine Folie', [null]);
    await pl('Auswahl', ['auswahl']);
    await pl('Zwei Folien', [null, null]);
    const w = await withContext(db.appPool, ctx, (c) => wiedergabeLaden(c, gruppe));
    expect(w?.einzeln).toEqual(['Eine Folie']);
  });

  it('wieder „Alle gleich“ entfernt den Versatz', async () => {
    await withContext(db.appPool, ctx, (c) => wiedergabeSetzen(c, gruppe, false, s, red, null));
    expect(Object.values(await versatzImManifest())).toEqual([undefined, undefined, undefined]);
  });
});
