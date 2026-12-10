// Large view (spec 6.4): the screen preview reads the stored manifest and only its files;
// both are visible only with the screen (RLS).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PoolClient } from 'pg';
import { withContext } from '../../src/lib/server/db/context.ts';
import { bildschirmManifest } from '../../src/lib/server/grossansicht.ts';
import { BILDSCHIRM } from '../../src/lib/server/vorschau-route.ts';
import { createTestDb, type TestDb } from './setup.ts';

let db: TestDb;
let oeffentlich: string;
let intern: string;
let bildschirm: string;
const IN = 'b'.repeat(64);
const FREMD = 'c'.repeat(64);

const als = <T>(bereiche: string[], fn: (c: PoolClient) => Promise<T>) =>
  withContext(db.appPool, { bereiche, voll: false, standorte: [] }, fn);

beforeAll(async () => {
  db = await createTestDb();
  const b = await db.owner.query<{ id: string; kuerzel: string }>(
    'SELECT id, kuerzel FROM bereiche',
  );
  oeffentlich = b.rows.find((x) => x.kuerzel === 'oeffentlich')!.id;
  intern = b.rows.find((x) => x.kuerzel !== 'oeffentlich')!.id;
  const s = await db.owner.query<{ id: string }>(
    "INSERT INTO standorte (kuerzel, name) VALUES ('standort-a', 'Standort A') RETURNING id",
  );
  const g = await db.owner.query<{ id: string }>(
    "INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Gruppe A') RETURNING id",
    [oeffentlich],
  );
  bildschirm = (
    await db.owner.query<{ id: string }>(
      `INSERT INTO bildschirme (bereich_id, gruppe_id, standort_id, name, ausrichtung)
       VALUES ($1, $2, $3, '[Bildschirm]', 'quer') RETURNING id`,
      [oeffentlich, g.rows[0]!.id, s.rows[0]!.id],
    )
  ).rows[0]!.id;
  await db.owner.query(
    "INSERT INTO dateien (sha256, mime, groesse) VALUES ($1, 'image/webp', 10), ($2, 'image/webp', 10)",
    [IN, FREMD],
  );
  const manifest = {
    schema: 1,
    bildschirm: {
      id: bildschirm,
      kuerzel: 'S-01',
      name: '[Bildschirm]',
      ausrichtung: 'quer',
      aufloesung: { breite: 1920, hoehe: 1080 },
      zeitzone: 'Europe/Berlin',
    },
    layout: { art: 'vollbild', zonen: [{ id: 'haupt' }] },
    abschaltzeit: null,
    zeitplan: [],
    playlists: [],
    dateien: [{ sha256: IN, groesse: 10, mime: 'image/webp' }],
  };
  await db.owner.query(
    `INSERT INTO manifeste (bildschirm_id, version, inhalt, signatur, zertifikat)
     VALUES ($1, $2, $3, 'x', 'x')`,
    [bildschirm, 'f'.repeat(32), JSON.stringify(manifest)],
  );
});

afterAll(async () => {
  await db?.drop();
});

describe('Großansicht', () => {
  it('liest das Manifest des Bildschirms und nur dessen Dateien', async () => {
    await als([oeffentlich], async (c) => {
      expect((await bildschirmManifest(c, bildschirm))?.bildschirm.name).toBe('[Bildschirm]');
      expect(await BILDSCHIRM.version!(c, bildschirm)).toBe('f'.repeat(32));
      expect((await BILDSCHIRM.datei(c, IN, bildschirm))?.mime).toBe('image/webp');
      expect(await BILDSCHIRM.datei(c, FREMD, bildschirm)).toBeNull();
    });
  });

  it('ein anderer Bereich sieht weder Manifest noch Dateien', async () => {
    await als([intern], async (c) => {
      expect(await bildschirmManifest(c, bildschirm)).toBeNull();
      expect(await BILDSCHIRM.version!(c, bildschirm)).toBeNull();
      expect(await BILDSCHIRM.datei(c, IN, bildschirm)).toBeNull();
    });
  });
});
