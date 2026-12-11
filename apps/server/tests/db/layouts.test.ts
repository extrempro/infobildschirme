// Layouts and zones per group (spec 7.3): saving with log, manifest of new and old players,
// visibility per area.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Manifest } from '@infobildschirme/manifest';
import { createIntermediate, createRoot, issueManifestCert } from '../../src/lib/server/ca/ca.ts';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import { layoutSetzen, listLayoutGruppen } from '../../src/lib/server/layouts.ts';
import { manifesteBauen } from '../../src/lib/server/manifest/bauen.ts';
import { signiererAus, type Signierer } from '../../src/lib/server/manifest/signatur.ts';
import { createTestDb, type TestDb } from './setup.ts';

const it_ = { id: '00000000-0000-4000-8000-000000000001', anzeigename: '[Name IT]' };
let db: TestDb;
let bereich: string;
let gruppe: string;
let bildschirm: string;
let signierer: Signierer;
const voll = <T>(fn: Parameters<typeof withContext<T>>[2]) =>
  withContext(db.appPool, { bereiche: [bereich], voll: true, standorte: [] } as DbContext, fn);
const manifest = async () =>
  JSON.parse(
    (
      await db.owner.query<{ inhalt: string }>(
        'SELECT inhalt FROM manifeste WHERE bildschirm_id = $1',
        [bildschirm],
      )
    ).rows[0]!.inhalt,
  ) as Manifest;

beforeAll(async () => {
  db = await createTestDb();
  const wurzel = await createRoot('Test Wurzel');
  const zwischen = await createIntermediate(wurzel, 'Test Zwischen');
  const m = await issueManifestCert(zwischen);
  signierer = signiererAus(m.keyPem, m.certPem + zwischen.certPem);
  bereich = (
    await db.owner.query<{ id: string }>("SELECT id FROM bereiche WHERE kuerzel = 'oeffentlich'")
  ).rows[0]!.id;
  gruppe = (
    await db.owner.query<{ id: string }>(
      "INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Gruppe A') RETURNING id",
      [bereich],
    )
  ).rows[0]!.id;
  const s = await db.owner.query<{ id: string }>(
    "INSERT INTO standorte (kuerzel, name) VALUES ('standort-a', 'Standort A') RETURNING id",
  );
  bildschirm = (
    await db.owner.query<{ id: string }>(
      `INSERT INTO bildschirme (bereich_id, gruppe_id, standort_id, name, ausrichtung, aufloesung)
       VALUES ($1, $2, $3, 'Foyer', 'quer', '1920x1080') RETURNING id`,
      [bereich, gruppe, s.rows[0]!.id],
    )
  ).rows[0]!.id;
  await db.owner.query(
    `INSERT INTO player (bildschirm_id, geraetekennung, zertifikat_seriennummer, zertifikat_fingerabdruck,
                         zertifikat_gueltig_bis, version)
     VALUES ($1, $2, 'ab12', $3, now() + interval '1 year', 'infobildschirme-agent/0.47.0')`,
    [bildschirm, 'a'.repeat(64), Buffer.alloc(32, 1)],
  );
});

afterAll(async () => {
  await db?.drop();
});

describe('Layouts', () => {
  it('Vorgabe Vollbild; speichern mit Protokoll; Manifest mit Zonen', async () => {
    const vorher = (await voll((c) => listLayoutGruppen(c))).find((g) => g.id === gruppe)!;
    expect(vorher).toMatchObject({
      layout: 'vollbild',
      seite: 'heute',
      fuss: ['uhr'],
      quer: 1,
      hoch: 0,
    });
    const name = await voll((c) =>
      layoutSetzen(
        c,
        gruppe,
        { layout: 'seitenleiste', seite: 'uhr', fuss: ['uhr', 'logo'] },
        it_,
        null,
      ),
    );
    expect(name).toBe('Gruppe A');
    const log = await db.owner.query<{ aktion: string; details: Record<string, unknown> }>(
      "SELECT aktion, details FROM audit_log WHERE modul = 'bildschirme' AND aktion = 'layout_geaendert'",
    );
    expect(log.rows[0]!.details).toMatchObject({
      vorher: { layout: 'vollbild' },
      nachher: { layout: 'seitenleiste', seite: 'uhr' },
    });
    await manifesteBauen(db.jobsPool, signierer);
    expect((await manifest()).layout).toEqual({
      art: 'seitenleiste',
      zonen: [
        { id: 'haupt' },
        { id: 'seite', inhalt: 'uhr' },
        { id: 'fuss', uhr: true, vorstellung: false, web: false, logo: true },
      ],
    });
  });

  it('ältere Player bekommen Vollbild und einen Hinweis', async () => {
    await db.owner.query(
      "UPDATE player SET version = 'infobildschirme-agent/0.46.0' WHERE bildschirm_id = $1",
      [bildschirm],
    );
    await manifesteBauen(db.jobsPool, signierer);
    expect((await manifest()).layout.art).toBe('vollbild');
    const h = await db.owner.query<{ version_hinweis: Record<string, unknown> }>(
      'SELECT version_hinweis FROM manifeste WHERE bildschirm_id = $1',
      [bildschirm],
    );
    expect(h.rows[0]!.version_hinweis).toMatchObject({ ab: '0.47.0', vereinfacht: true });
  });

  it('die Datenbank lehnt unbekannte Werte ab; andere Bereiche sehen die Gruppe nicht', async () => {
    await expect(
      db.owner.query("UPDATE gruppen SET layout_fuss = '{laufband}' WHERE id = $1", [gruppe]),
    ).rejects.toThrow(/check/);
    const intern = (
      await db.owner.query<{ id: string }>("SELECT id FROM bereiche WHERE kuerzel = 'intern'")
    ).rows[0]!.id;
    const fremd = await withContext(
      db.appPool,
      { bereiche: [intern], voll: false, standorte: [] } as DbContext,
      (c) => listLayoutGruppen(c),
    );
    expect(fremd.some((g) => g.id === gruppe)).toBe(false);
  });
});
