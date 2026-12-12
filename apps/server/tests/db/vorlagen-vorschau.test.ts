// Page „Inhalte › Vorlagen“: productions to page through and the preview manifest, per view
// (group or area), only for areas the person sees.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import {
  fokusBlaetter,
  vorlagenManifest,
  vorschauZiele,
} from '../../src/lib/server/vorlagen-vorschau.ts';
import { createTestDb, type TestDb } from './setup.ts';

let db: TestDb;
let oeffentlich: string;
let intern: string;
let gruppe: string;
let x: string;
let y: string;
const im = <T>(bereich: string, fn: Parameters<typeof withContext<T>>[2]) =>
  withContext(db.appPool, { bereiche: [bereich], voll: false, standorte: [] } as DbContext, fn);

beforeAll(async () => {
  db = await createTestDb();
  const b = await db.owner.query<{ id: string; kuerzel: string }>(
    'SELECT id, kuerzel FROM bereiche',
  );
  oeffentlich = b.rows.find((r) => r.kuerzel === 'oeffentlich')!.id;
  intern = b.rows.find((r) => r.kuerzel === 'intern')!.id;
  gruppe = (
    await db.owner.query<{ id: string }>(
      "INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Foyer') RETURNING id",
      [oeffentlich],
    )
  ).rows[0]!.id;
  const p = await db.owner.query<{ id: string; titel: string }>(
    `INSERT INTO spielplan_produktionen (schluessel, titel, bildnachweis) VALUES
       (md5('vv-x'), 'Produktion X', '[Name]'), (md5('vv-y'), 'Produktion Y', NULL)
     RETURNING id, titel`,
  );
  x = p.rows.find((r) => r.titel === 'Produktion X')!.id;
  y = p.rows.find((r) => r.titel === 'Produktion Y')!.id;
  await db.owner.query(
    `INSERT INTO spielplan_termine (auff_nr, produktion_id, beginn, spielstaette)
     VALUES ('v1', $1, now() + interval '5 days', 'Spielstätte A'),
            ('v2', $2, now() + interval '2 days', 'Spielstätte B')`,
    [x, y],
  );
});

afterAll(async () => {
  await db?.drop();
});

describe('Vorlagen durchspielen', () => {
  it('Ansichten nur der eigenen Bereiche', async () => {
    const z = await im(oeffentlich, (c) => vorschauZiele(c, [oeffentlich]));
    expect(z.map((v) => [v.art, v.name])).toEqual([
      ['bereich', 'Alle Gruppen'],
      ['gruppe', 'Foyer'],
    ]);
    expect(await im(intern, (c) => vorschauZiele(c, [intern]))).toEqual([
      expect.objectContaining({ art: 'bereich', name: 'Alle Gruppen' }),
    ]);
  });

  it('blättert durch die Produktionen, Hinweis bei Spielstätten ohne Termine (0.73.0)', async () => {
    const alle = await im(oeffentlich, (c) => fokusBlaetter(c, []));
    expect(alle.map((b) => b.titel)).toEqual(['Produktion Y', 'Produktion X']);
    expect(alle.map((b) => b.hinweise)).toEqual([
      ['Kein Bild aus der API'],
      ['Kein Bild aus der API'],
    ]);
    const nurA = await im(oeffentlich, (c) => fokusBlaetter(c, ['Spielstätte A']));
    expect(nurA.map((b) => b.titel)).toEqual(['Produktion X', 'Produktion Y']);
    expect(nurA[1]!.hinweise).toContain('Keine Termine in den gewählten Spielstätten');
  });

  it('baut ein Manifest mit genau einer Vorlagen-Folie, nur für sichtbare Ansichten', async () => {
    const m = await im(oeffentlich, (c) =>
      vorlagenManifest(c, gruppe, 'hoch', { v: 'fokus', p: x, t: 60, b: true, s: true }),
    );
    expect(m!.bildschirm.ausrichtung).toBe('hoch');
    expect(m!.playlists[0]!.folien).toEqual([
      expect.objectContaining({ art: 'vorlage', vorlage: 'fokus', produktion: x, leer: 'zeigen' }),
    ]);
    expect(m!.spielplan!.termine.map((t) => t.id)).toEqual(['v1']);
    const bereich = await im(oeffentlich, (c) =>
      vorlagenManifest(c, oeffentlich, 'quer', { v: 'monat' }),
    );
    expect(bereich!.playlists[0]!.folien[0]).toMatchObject({ vorlage: 'monat', leer: 'hinweis' });
    // other areas see neither the group nor the area
    expect(await im(intern, (c) => vorlagenManifest(c, gruppe, 'quer', { v: 'monat' }))).toBeNull();
    expect(
      await im(intern, (c) => vorlagenManifest(c, oeffentlich, 'quer', { v: 'monat' })),
    ).toBeNull();
  });
});
