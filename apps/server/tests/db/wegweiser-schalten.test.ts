// Role „Wegweiser schalten“ (migration 0046, 0.74.0): sees only the wayfinding views of its
// area, switches symbols by hand and keeps their schedules – nothing else, also not via SQL.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import { InhaltFehler } from '../../src/lib/server/inhalte.ts';
import {
  addRegel,
  angleichen,
  createWegweiser,
  deleteRegel,
  deleteWegweiser,
  getWegweiser,
  listWegweiser,
  schalten,
  setBildschirmWegweiser,
  setWegweiserAbschaltung,
  updateAufbau,
} from '../../src/lib/server/wegweiser.ts';
import { createTestDb, type TestDb } from './setup.ts';

const red = { id: '00000000-0000-4000-8000-000000000007', anzeigename: '[Name Redaktion]' };
const schalter = { id: '00000000-0000-4000-8000-000000000008', anzeigename: '[Name Schalten]' };
let db: TestDb;
let a: string;
let b: string;
let wegweiser: string;
let symbol: string;
let mitWegweiser: string;
let ohneWegweiser: string;
const inA = <T>(fn: Parameters<typeof withContext<T>>[2]) =>
  withContext(db.appPool, { bereiche: [a], voll: false, standorte: [] }, fn);
const ctxSchalten = (bereiche: string[]): DbContext => ({
  bereiche: [],
  voll: false,
  standorte: [],
  schalten: bereiche,
});
const alsSchalter = <T>(fn: Parameters<typeof withContext<T>>[2], bereiche = [a]) =>
  withContext(db.appPool, ctxSchalten(bereiche), fn);

beforeAll(async () => {
  db = await createTestDb();
  const r = await db.owner.query<{ id: string; kuerzel: string }>(
    "SELECT id, kuerzel FROM bereiche WHERE kuerzel IN ('oeffentlich', 'intern')",
  );
  a = r.rows.find((x) => x.kuerzel === 'oeffentlich')!.id;
  b = r.rows.find((x) => x.kuerzel === 'intern')!.id;
  const s = await db.owner.query<{ id: string }>(
    "INSERT INTO standorte (kuerzel, name) VALUES ('standort-w', 'Standort W') RETURNING id",
  );
  const g = await db.owner.query<{ id: string }>(
    "INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Treppen') RETURNING id",
    [a],
  );
  const neu = async (name: string) =>
    (
      await db.owner.query<{ id: string }>(
        `INSERT INTO bildschirme (bereich_id, gruppe_id, standort_id, name, ausrichtung, drehung)
         VALUES ($1, $2, $3, $4, 'hoch', 90) RETURNING id`,
        [a, g.rows[0]!.id, s.rows[0]!.id, name],
      )
    ).rows[0]!.id;
  mitWegweiser = await neu('Treppe 1');
  ohneWegweiser = await neu('Kasse 1');
  wegweiser = (await inA((c) => createWegweiser(c, a, 'Foyer', red, null))).id;
  await inA((c) =>
    updateAufbau(
      c,
      wegweiser,
      {
        name: 'Foyer',
        kopf_links: null,
        kopf_rechts: null,
        ebenen: [
          {
            id: null,
            titel: 'Eingang',
            titel_en: null,
            symbole: { links: ['wc'], mitte: [], rechts: [] },
          },
        ],
      },
      red,
      null,
    ),
  );
  await withContext(db.appPool, { bereiche: [a], voll: true, standorte: [] }, (c) =>
    setBildschirmWegweiser(c, mitWegweiser, wegweiser, red, null),
  );
  symbol = (await inA((c) => getWegweiser(c, wegweiser)))!.ebenen[0]!.symbole[0]!.id;
});

afterAll(async () => {
  await db?.drop();
});

describe('Wegweiser schalten', () => {
  it('sieht nur die Wegweiser und ihre Bildschirme im eigenen Bereich', async () => {
    const liste = await alsSchalter((c) => listWegweiser(c));
    expect(liste.map((w) => [w.name, w.bereich, w.bildschirme.map((x) => x.name)])).toEqual([
      ['Foyer', 'Öffentlich', ['Treppe 1']],
    ]);
    const sicht = await alsSchalter(async (c) => ({
      bildschirme: (await c.query('SELECT id FROM bildschirme')).rows.map((x) => x.id),
      gruppen: (await c.query('SELECT 1 FROM gruppen')).rowCount,
      playlists: (await c.query('SELECT 1 FROM playlists')).rowCount,
      medien: (await c.query('SELECT 1 FROM medien')).rowCount,
    }));
    expect(sicht).toEqual({ bildschirme: [mitWegweiser], gruppen: 0, playlists: 0, medien: 0 });
    expect(sicht.bildschirme).not.toContain(ohneWegweiser);
    expect(await alsSchalter((c) => listWegweiser(c), [b])).toEqual([]);
  });

  it('schaltet von Hand, für einen Bildschirm, und gleicht an – mit Protokoll', async () => {
    await alsSchalter((c) => schalten(c, wegweiser, symbol, 'aus', null, schalter, null));
    await alsSchalter((c) => schalten(c, wegweiser, symbol, 'an', mitWegweiser, schalter, null));
    let w = (await inA((c) => getWegweiser(c, wegweiser)))!;
    expect(w.ebenen[0]!.symbole[0]!.hand).toBe(false);
    expect(w.abweichungen).toEqual([{ bildschirm_id: mitWegweiser, symbol_id: symbol, an: true }]);
    await alsSchalter((c) => angleichen(c, wegweiser, mitWegweiser, schalter, null));
    w = (await inA((c) => getWegweiser(c, wegweiser)))!;
    expect(w.abweichungen).toEqual([]);
    const log = await db.owner.query<{ aktion: string }>(
      'SELECT aktion FROM audit_log WHERE benutzer_id = $1 ORDER BY zeit, id',
      [schalter.id],
    );
    expect(log.rows.map((x) => x.aktion)).toEqual([
      'wegweiser_geschaltet',
      'wegweiser_geschaltet',
      'wegweiser_angeglichen',
    ]);
  });

  it('legt Zeitpläne an und entfernt sie', async () => {
    await alsSchalter((c) =>
      addRegel(
        c,
        wegweiser,
        symbol,
        { art: 'zeit', tage: [1, 2, 3, 4, 5], von: '08:00', bis: '18:00' },
        schalter,
        null,
      ),
    );
    let regeln = (await inA((c) => getWegweiser(c, wegweiser)))!.ebenen[0]!.symbole[0]!.regeln;
    expect(regeln).toHaveLength(1);
    // the rule only works without a switch by hand
    expect((await inA((c) => getWegweiser(c, wegweiser)))!.ebenen[0]!.symbole[0]!.hand).toBeNull();
    await alsSchalter((c) => deleteRegel(c, wegweiser, regeln[0]!.id, schalter, null));
    regeln = (await inA((c) => getWegweiser(c, wegweiser)))!.ebenen[0]!.symbole[0]!.regeln;
    expect(regeln).toEqual([]);
  });

  it('darf Aufbau, Abschaltzeit, Zuordnung und Löschen nicht – auch nicht per SQL', async () => {
    await expect(
      alsSchalter((c) => setWegweiserAbschaltung(c, wegweiser, { modus: 'keine' }, schalter, null)),
    ).rejects.toThrow();
    await expect(
      alsSchalter((c) =>
        updateAufbau(
          c,
          wegweiser,
          { name: 'Neu', kopf_links: null, kopf_rechts: null, ebenen: [] },
          schalter,
          null,
        ),
      ),
    ).rejects.toThrow();
    await expect(
      alsSchalter((c) => deleteWegweiser(c, wegweiser, schalter, null)),
    ).rejects.toThrow();
    await expect(
      alsSchalter((c) => setBildschirmWegweiser(c, mitWegweiser, null, schalter, null)),
    ).rejects.toThrow();
    // direct SQL: other columns of a symbol, the view itself, new symbols
    await expect(
      alsSchalter((c) =>
        c.query("UPDATE wegweiser_symbole SET art = 'bar' WHERE id = $1", [symbol]),
      ),
    ).rejects.toThrow(/Nur Schalten erlaubt/);
    const umbenannt = await alsSchalter((c) =>
      c.query("UPDATE wegweiser SET name = 'Fremd' WHERE id = $1", [wegweiser]),
    );
    expect(umbenannt.rowCount).toBe(0);
    await expect(
      alsSchalter((c) =>
        c.query(
          `INSERT INTO wegweiser_symbole (ebene_id, bereich_id, seite, art)
           SELECT id, bereich_id, 'mitte', 'bar' FROM wegweiser_ebenen WHERE wegweiser_id = $1`,
          [wegweiser],
        ),
      ),
    ).rejects.toThrow();
    const w = (await inA((c) => getWegweiser(c, wegweiser)))!;
    expect([w.name, w.abschalt_modus, w.ebenen[0]!.symbole.map((s) => s.art)]).toEqual([
      'Foyer',
      'gruppe',
      ['wc'],
    ]);
    // a foreign area cannot switch
    await expect(
      alsSchalter((c) => schalten(c, wegweiser, symbol, 'aus', null, schalter, null), [b]),
    ).rejects.toThrow(InhaltFehler);
  });

  it('die Redaktion ändert weiter alles am Symbol', async () => {
    await inA((c) =>
      c.query('UPDATE wegweiser_symbole SET seite = $2 WHERE id = $1', [symbol, 'links']),
    );
    const r = await db.owner.query('SELECT seite FROM wegweiser_symbole WHERE id = $1', [symbol]);
    expect(r.rows[0].seite).toBe('links');
  });
});
