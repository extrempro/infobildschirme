// Mounting of a display (migration 0009): orientation and rotation belong together, a
// change is logged and reaches the manifest.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getBildschirm, retireBildschirm, setMontage } from '../../src/lib/server/bildschirme.ts';
import { withContext } from '../../src/lib/server/db/context.ts';
import { bestandLaden, manifestFuer } from '../../src/lib/server/manifest/bauen.ts';
import { createTestDb, type TestDb } from './setup.ts';

const it_ = { id: '00000000-0000-4000-8000-000000000003', anzeigename: '[Name IT]' };
let db: TestDb;
let b: {
  id: string;
  bereich_id: string;
  name: string;
  ausrichtung: 'quer' | 'hoch';
  drehung: number;
};

beforeAll(async () => {
  db = await createTestDb();
  const bereich = (
    await db.owner.query<{ id: string }>("SELECT id FROM bereiche WHERE kuerzel = 'oeffentlich'")
  ).rows[0]!.id;
  const g = await db.owner.query<{ id: string }>(
    "INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Foyer') RETURNING id",
    [bereich],
  );
  const s = await db.owner.query<{ id: string }>(
    "INSERT INTO standorte (kuerzel, name) VALUES ('standort-a', 'Standort A') RETURNING id",
  );
  const r = await db.owner.query<{ id: string }>(
    `INSERT INTO bildschirme (bereich_id, gruppe_id, standort_id, name, ausrichtung, drehung, aufloesung)
     VALUES ($1, $2, $3, 'Stele', 'hoch', 90, '1080x1920') RETURNING id`,
    [bereich, g.rows[0]!.id, s.rows[0]!.id],
  );
  b = { id: r.rows[0]!.id, bereich_id: bereich, name: 'Stele', ausrichtung: 'hoch', drehung: 90 };
});

afterAll(async () => {
  await db?.drop();
});

describe('Montage', () => {
  it('Ausrichtung und Drehung passen immer zusammen', async () => {
    await expect(
      db.owner.query('UPDATE bildschirme SET drehung = 0 WHERE id = $1', [b.id]),
    ).rejects.toThrow(/bildschirme_montage_check/);
    await expect(
      db.owner.query('UPDATE bildschirme SET drehung = 45 WHERE id = $1', [b.id]),
    ).rejects.toThrow(/check/);
  });

  it('Ändern schreibt Protokoll und landet im Manifest', async () => {
    await withContext(db.appPool, { bereiche: [b.bereich_id], voll: true, standorte: [] }, (c) =>
      setMontage(c, b, 'hoch270', it_, null),
    );
    const a = await db.owner.query<{ details: { vorher: string; nachher: string } }>(
      "SELECT details FROM audit_log WHERE aktion = 'montage_geaendert'",
    );
    expect(a.rows[0]!.details).toMatchObject({ vorher: 'hoch90', nachher: 'hoch270' });
    const bestand = await bestandLaden(db.jobsPool);
    const zeile = bestand.bildschirme.find((z) => z.id === b.id)!;
    // without a player nothing new; a current player gets the rotation
    expect(manifestFuer(zeile, bestand).bildschirm).not.toHaveProperty('drehung');
    zeile.player_version = 'infobildschirme-agent/0.12.0';
    expect(manifestFuer(zeile, bestand).bildschirm).toMatchObject({
      ausrichtung: 'hoch',
      drehung: 270,
    });
  });

  it('Ausmustern sperrt das Gerät, blendet den Bildschirm aus und protokolliert', async () => {
    await db.owner.query(
      `INSERT INTO player (bildschirm_id, geraetekennung, zertifikat_seriennummer, zertifikat_fingerabdruck,
                           zertifikat_gueltig_bis)
       VALUES ($1, $2, 'cd34', $3, now() + interval '1 year')`,
      [b.id, 'b'.repeat(64), Buffer.alloc(32, 2)],
    );
    const ctx = { bereiche: [b.bereich_id], voll: true, standorte: [] };
    await withContext(db.appPool, ctx, (c) => retireBildschirm(c, b, it_, null));
    expect(await withContext(db.appPool, ctx, (c) => getBildschirm(c, b.id))).toBeNull();
    const p = await db.owner.query(
      'SELECT gesperrt_am IS NOT NULL AS gesperrt FROM player WHERE bildschirm_id = $1',
      [b.id],
    );
    expect(p.rows[0]).toEqual({ gesperrt: true });
    const s = await db.owner.query(
      "SELECT grund FROM zertifikat_sperren WHERE seriennummer = 'cd34'",
    );
    expect(s.rows[0]).toEqual({ grund: 'ausgemustert' });
    const a = await db.owner.query("SELECT details FROM audit_log WHERE aktion = 'ausgemustert'");
    expect(a.rows[0]!.details).toMatchObject({
      bildschirm: 'Stele',
      zertifikat_seriennummer: 'cd34',
    });
    const bestand = await bestandLaden(db.jobsPool);
    expect(bestand.bildschirme.find((z) => z.id === b.id)).toBeUndefined();
    await expect(
      withContext(db.appPool, ctx, (c) => retireBildschirm(c, b, it_, null)),
    ).rejects.toThrow('gibt es nicht mehr');
  });
});
