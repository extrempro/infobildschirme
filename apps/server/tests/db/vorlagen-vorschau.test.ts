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
      "INSERT INTO gruppen (bereich_id, name, anzeigegruppen) VALUES ($1, 'Foyer', '{Anzeigegruppe 1}') RETURNING id",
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
    `INSERT INTO spielplan_termine (auff_nr, produktion_id, beginn, spielstaette, anzeigegruppen)
     VALUES ('v1', $1, now() + interval '5 days', 'Spielstätte A', '{Anzeigegruppe 1}'),
            ('v2', $2, now() + interval '2 days', 'Spielstätte A', '{Anzeigegruppe 2}')`,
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
    expect(z[0]!.anzeigegruppen).toEqual(['Anzeigegruppe 1']);
    expect(await im(intern, (c) => vorschauZiele(c, [intern]))).toEqual([
      expect.objectContaining({ art: 'bereich', anzeigegruppen: [] }),
    ]);
  });

  it('blättert erst durch die Produktionen dieser Ansicht, mit Hinweisen', async () => {
    const ziel = (await im(oeffentlich, (c) => vorschauZiele(c, [oeffentlich]))).find(
      (v) => v.art === 'gruppe',
    )!;
    const l = await im(oeffentlich, (c) => fokusBlaetter(c, ziel));
    expect(l.map((b) => b.titel)).toEqual(['Produktion X', 'Produktion Y']);
    expect(l[0]!.hinweise).toEqual(['Kein Bild aus der API']);
    expect(l[1]!.hinweise).toEqual([
      'Kein Bild aus der API',
      'Keine Termine in dieser Ansicht (Anzeigegruppen)',
    ]);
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
      vorlagenManifest(c, oeffentlich, 'quer', { v: 'heute', o: null }),
    );
    expect(bereich!.playlists[0]!.folien[0]).toMatchObject({ vorlage: 'heute', leer: 'hinweis' });
    // other areas see neither the group nor the area
    expect(
      await im(intern, (c) => vorlagenManifest(c, gruppe, 'quer', { v: 'heute', o: null })),
    ).toBeNull();
    expect(
      await im(intern, (c) => vorlagenManifest(c, oeffentlich, 'quer', { v: 'heute', o: null })),
    ).toBeNull();
  });
});
