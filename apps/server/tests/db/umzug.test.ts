// Moving and copying to another area (0.75.0): copies take along what they need, moving is
// refused while the old area still uses the object, RLS keeps areas apart.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext } from '../../src/lib/server/db/context.ts';
import {
  inBereichKopieren,
  inBereichVerschieben,
  umzugHindernisse,
} from '../../src/lib/server/umzug.ts';
import { addRegel, createWegweiser, updateAufbau } from '../../src/lib/server/wegweiser.ts';
import { createTestDb, type TestDb } from './setup.ts';

const it_ = { id: '00000000-0000-4000-8000-000000000001', anzeigename: '[Name IT]' };
let db: TestDb;
let a: string;
let b: string;
let medium: string;
let frei: string;
let seite: string;
let playlist: string;
let gruppe: string;
const sha = (n: number) => n.toString(16).padStart(64, '0');
const voll = <T>(fn: Parameters<typeof withContext<T>>[2]) =>
  withContext(db.appPool, { bereiche: [a, b], voll: true, standorte: [] }, fn);
const q = (sql: string, p: unknown[] = []) => db.owner.query(sql, p);

beforeAll(async () => {
  db = await createTestDb();
  const r = await q("SELECT id, kuerzel FROM bereiche WHERE kuerzel IN ('oeffentlich', 'intern')");
  a = r.rows.find((x) => x.kuerzel === 'oeffentlich')!.id;
  b = r.rows.find((x) => x.kuerzel === 'intern')!.id;
  await q(
    `INSERT INTO dateien (sha256, mime, groesse) VALUES ($1, 'image/webp', 10), ($2, 'image/webp', 10)`,
    [sha(1), sha(2)],
  );
  const m = await q(
    `INSERT INTO medien (bereich_id, name, art, original, status)
     VALUES ($1, 'Plakat', 'bild', $2, 'fertig'), ($1, 'Frei', 'bild', $2, 'fertig') RETURNING id`,
    [a, sha(1)],
  );
  [medium, frei] = m.rows.map((x) => x.id);
  await q(
    `INSERT INTO medien_varianten (medium_id, art, sha256) VALUES ($1, 'quer', $2), ($1, 'hoch', $2)`,
    [medium, sha(2)],
  );
  seite = (
    await q(
      `INSERT INTO seiten (bereich_id, name, raster, zonen)
       VALUES ($1, 'Hinweis', 'halb', $2::jsonb) RETURNING id`,
      [
        a,
        JSON.stringify([
          { art: 'medium', medium },
          { art: 'text', oberzeile: null, titel: 'Willkommen', text: null, hinweis: null },
        ]),
      ],
    )
  ).rows[0].id;
  // with a foot strip of its area (from 0.88.0): it stays behind when copied away
  const fuss = await q(
    `INSERT INTO fussleisten (bereich_id, name, plaetze) VALUES ($1, 'Foyer', '["logo","leer","uhr"]') RETURNING id`,
    [a],
  );
  playlist = (
    await q(
      "INSERT INTO playlists (bereich_id, name, fussleiste_id) VALUES ($1, 'Foyer', $2) RETURNING id",
      [a, fuss.rows[0].id],
    )
  ).rows[0].id;
  const f = await q(
    `INSERT INTO folien (bereich_id, art, medium_id, dauer_ms) VALUES ($1, 'bild', $2, 8000) RETURNING id`,
    [a, medium],
  );
  const fs = await q(
    `INSERT INTO folien (bereich_id, art, seite_id, dauer_ms) VALUES ($1, 'seite', $2, 12000) RETURNING id`,
    [a, seite],
  );
  await q(
    `INSERT INTO playlist_folien (playlist_id, folie_id, bereich_id, position)
     VALUES ($1, $2, $4, 0), ($1, $3, $4, 1)`,
    [playlist, f.rows[0].id, fs.rows[0].id, a],
  );
  gruppe = (
    await q("INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Foyer') RETURNING id", [a])
  ).rows[0].id;
  await q(
    `INSERT INTO zeitplan_eintraege (bereich_id, gruppe_id, playlist_id, tage, von, bis)
     VALUES ($1, $2, $3, '{1,2,3,4,5,6,7}', '08:00', '20:00')`,
    [a, gruppe, playlist],
  );
});

afterAll(async () => {
  await db?.drop();
});

describe('Kopieren in einen anderen Bereich', () => {
  it('Playlist mit Folien, Medium (einmal) und Seite; das Original bleibt', async () => {
    const r = await voll((c) => inBereichKopieren(c, 'playlist', playlist, b, it_, null));
    expect(r.mitgenommen).toBe(2); // the medium (once, also used by the page) and the page
    const p = await q('SELECT bereich_id, name, fussleiste_id FROM playlists WHERE id = $1', [
      r.id,
    ]);
    expect(p.rows[0]).toEqual({ bereich_id: b, name: 'Foyer', fussleiste_id: null });
    const folien = await q(
      `SELECT f.bereich_id, f.art, f.medium_id, f.seite_id, pf.position FROM playlist_folien pf
         JOIN folien f ON f.id = pf.folie_id WHERE pf.playlist_id = $1 ORDER BY pf.position`,
      [r.id],
    );
    expect(folien.rows.map((x) => [x.art, x.position, x.bereich_id])).toEqual([
      ['bild', 0, b],
      ['seite', 1, b],
    ]);
    const neuesMedium = folien.rows[0].medium_id;
    expect(neuesMedium).not.toBe(medium);
    const m = await q('SELECT bereich_id, original, name FROM medien WHERE id = $1', [neuesMedium]);
    expect(m.rows[0]).toEqual({ bereich_id: b, original: sha(1), name: 'Plakat' });
    const v = await q(
      'SELECT art, sha256 FROM medien_varianten WHERE medium_id = $1 ORDER BY art',
      [neuesMedium],
    );
    expect(v.rows).toEqual([
      { art: 'hoch', sha256: sha(2) },
      { art: 'quer', sha256: sha(2) },
    ]);
    const s = await q('SELECT bereich_id, zonen FROM seiten WHERE id = $1', [
      folien.rows[1].seite_id,
    ]);
    expect(s.rows[0].bereich_id).toBe(b);
    expect(s.rows[0].zonen[0]).toEqual({ art: 'medium', medium: neuesMedium });
    // the original is untouched
    const alt = await q('SELECT count(*)::int AS n FROM playlist_folien WHERE playlist_id = $1', [
      playlist,
    ]);
    expect(alt.rows[0].n).toBe(2);
    const log = await q(
      "SELECT bereich_id, details FROM audit_log WHERE aktion = 'in_bereich_kopiert'",
    );
    expect(log.rows).toEqual([
      expect.objectContaining({
        bereich_id: b,
        details: expect.objectContaining({ art: 'playlist', von: 'Öffentlich', nach: 'Intern' }),
      }),
    ]);
  });

  it('gleicher Name im Ziel bekommt „(Kopie)“; derselbe Bereich geht nicht', async () => {
    const r = await voll((c) => inBereichKopieren(c, 'playlist', playlist, b, it_, null));
    const p = await q('SELECT name FROM playlists WHERE id = $1', [r.id]);
    expect(p.rows[0].name).toBe('Foyer (Kopie)');
    await expect(
      voll((c) => inBereichKopieren(c, 'playlist', playlist, a, it_, null)),
    ).rejects.toThrow(/anderen Bereich/);
  });

  it('ohne Funktion im Ziel (Seiten) geht es nicht; ohne Recht im Ziel auch nicht (RLS)', async () => {
    await q("UPDATE bereiche SET funktionen = array_remove(funktionen, 'seiten') WHERE id = $1", [
      b,
    ]);
    await expect(voll((c) => inBereichKopieren(c, 'seite', seite, b, it_, null))).rejects.toThrow(
      /gibt es Seiten nicht/,
    );
    await q("UPDATE bereiche SET funktionen = array_append(funktionen, 'seiten') WHERE id = $1", [
      b,
    ]);
    await expect(
      withContext(db.appPool, { bereiche: [a], voll: false, standorte: [] }, (c) =>
        inBereichKopieren(c, 'medium', frei, b, it_, null),
      ),
    ).rejects.toThrow();
  });

  it('Wegweiser mit Ebenen, Symbolen und Zeitplänen', async () => {
    const w = await voll((c) => createWegweiser(c, a, 'Foyer West', it_, null));
    await voll((c) =>
      updateAufbau(
        c,
        w.id,
        {
          name: 'Foyer West',
          kopf_links: null,
          kopf_rechts: null,
          ebenen: [
            {
              id: null,
              titel: 'Eingang',
              titel_en: null,
              symbole: { links: ['wc'], mitte: [], rechts: ['bar'] },
            },
          ],
        },
        it_,
        null,
      ),
    );
    const symbol = (
      await q('SELECT id FROM wegweiser_symbole WHERE bereich_id = $1 AND art = $2', [a, 'wc'])
    ).rows[0].id;
    await voll((c) =>
      addRegel(c, w.id, symbol, { art: 'zeit', tage: [1], von: '08:00', bis: '10:00' }, it_, null),
    );
    const r = await voll((c) => inBereichKopieren(c, 'wegweiser', w.id, b, it_, null));
    const s = await q(
      `SELECT s.art, s.seite, (SELECT count(*)::int FROM wegweiser_regeln g WHERE g.symbol_id = s.id) AS regeln
         FROM wegweiser_symbole s JOIN wegweiser_ebenen e ON e.id = s.ebene_id
        WHERE e.wegweiser_id = $1 AND s.bereich_id = $2 ORDER BY s.art`,
      [r.id, b],
    );
    expect(s.rows).toEqual([
      { art: 'bar', seite: 'rechts', regeln: 0 },
      { art: 'wc', seite: 'links', regeln: 1 },
    ]);
  });
});

describe('Verschieben in einen anderen Bereich', () => {
  it('nicht, solange der alte Bereich es nutzt – mit Begründung', async () => {
    expect(await voll((c) => umzugHindernisse(c, 'playlist', playlist))).toEqual([
      'Ist im Zeitplan der Gruppen „Foyer“ eingeplant.',
    ]);
    expect(await voll((c) => umzugHindernisse(c, 'medium', medium))).toEqual([
      'Steht in den Playlists „Foyer“.',
      'Steht auf den Seiten „Hinweis“.',
    ]);
    await expect(
      voll((c) => inBereichVerschieben(c, 'playlist', playlist, b, it_, null)),
    ).rejects.toThrow(/noch verwendet: Ist im Zeitplan der Gruppen „Foyer“ eingeplant/);
  });

  it('verschiebt; die Medien des Originals bleiben im alten Bereich, Protokoll in beiden', async () => {
    await q('DELETE FROM zeitplan_eintraege WHERE playlist_id = $1', [playlist]);
    const r = await voll((c) => inBereichVerschieben(c, 'playlist', playlist, b, it_, null));
    expect((await q('SELECT 1 FROM playlists WHERE id = $1', [playlist])).rowCount).toBe(0);
    expect(
      (await q('SELECT bereich_id FROM playlists WHERE id = $1', [r.id])).rows[0].bereich_id,
    ).toBe(b);
    expect(
      (await q('SELECT bereich_id FROM medien WHERE id = $1', [medium])).rows[0].bereich_id,
    ).toBe(a);
    const log = await q(
      "SELECT bereich_id FROM audit_log WHERE aktion = 'in_bereich_verschoben' ORDER BY id",
    );
    expect(log.rows.map((x) => x.bereich_id)).toEqual([a, b]);
  });

  it('ein freies Medium wandert mit seinen Varianten', async () => {
    await q("INSERT INTO medien_varianten (medium_id, art, sha256) VALUES ($1, 'vorschau', $2)", [
      frei,
      sha(2),
    ]);
    const r = await voll((c) => inBereichVerschieben(c, 'medium', frei, b, it_, null));
    expect((await q('SELECT 1 FROM medien WHERE id = $1', [frei])).rowCount).toBe(0);
    const v = await q('SELECT art FROM medien_varianten WHERE medium_id = $1', [r.id]);
    expect(v.rows).toEqual([{ art: 'vorschau' }]);
  });
});
