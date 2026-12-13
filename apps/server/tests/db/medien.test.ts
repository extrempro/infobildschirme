// Media overview and details (migration 0051, from 0.85.0): search and filters with counts,
// usage, file facts, replacing the file, and „usable until“ in the manifest.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import {
  addFolie,
  createEintrag,
  createMedium,
  createPlaylist,
  InhaltFehler,
  mediumErsetzen,
  updateMedium,
} from '../../src/lib/server/inhalte.ts';
import {
  dateiFakten,
  medienSeite,
  mediumVerwendung,
  sucheLesen,
} from '../../src/lib/server/medien-liste.ts';
import { bestandLaden } from '../../src/lib/server/manifest/bauen.ts';
import { createTestDb, type TestDb } from './setup.ts';

const red = { id: '00000000-0000-4000-8000-000000000002', anzeigename: '[Name Redaktion]' };
let db: TestDb;
let bereichA: string;
let bereichB: string;
const ctx = (bereiche: string[]): DbContext => ({ bereiche, voll: false, standorte: [] });
const inA = <T>(fn: Parameters<typeof withContext<T>>[2]) =>
  withContext(db.appPool, ctx([bereichA]), fn);
let sha = 100;
const neueSha = () => (sha += 1).toString(16).padStart(64, '0');

async function medium(bereich: string, name: string, art: 'bild' | 'video' = 'bild') {
  const s = neueSha();
  const m = await withContext(db.appPool, ctx([bereich]), (c) =>
    createMedium(
      c,
      { bereichId: bereich, name, art, datei: { sha256: s, mime: 'image/png', groesse: 1000 } },
      red,
      null,
    ),
  );
  return { ...m, sha256: s };
}

async function fertig(id: string, s: string) {
  await db.owner.query(`UPDATE dateien SET breite = 1920, hoehe = 1080 WHERE sha256 = $1`, [s]);
  await db.owner.query(`UPDATE medien SET status = 'fertig' WHERE id = $1`, [id]);
  await db.owner.query(
    `INSERT INTO medien_varianten (medium_id, art, sha256) VALUES ($1, 'quer', $2), ($1, 'hoch', $2)`,
    [id, s],
  );
}

beforeAll(async () => {
  db = await createTestDb();
  const { rows } = await db.owner.query<{ id: string; kuerzel: string }>(
    "SELECT id, kuerzel FROM bereiche WHERE kuerzel IN ('oeffentlich', 'intern')",
  );
  bereichA = rows.find((r) => r.kuerzel === 'oeffentlich')!.id;
  bereichB = rows.find((r) => r.kuerzel === 'intern')!.id;
});

afterAll(async () => {
  await db?.drop();
});

describe('Übersicht', () => {
  it('Suche, Filter mit Anzahl, Sortierung und Seiten – nur im eigenen Bereich', async () => {
    const a = await medium(bereichA, 'Plakat Alpha');
    await medium(bereichA, 'Plakat Beta');
    await medium(bereichA, 'Trailer Gamma', 'video');
    await medium(bereichB, 'Plakat Fremd');
    const p = await inA((c) =>
      createPlaylist(c, { bereichId: bereichA, name: 'Liste M', ausrichtung: 'beides' }, red, null),
    );
    await inA((c) => addFolie(c, p.id, a.id, red, null));

    const alle = await inA((c) => medienSeite(c, sucheLesen(new URLSearchParams(''))));
    expect(alle.treffer).toBe(3);
    expect(alle.medien.map((m) => m.name)).not.toContain('Plakat Fremd');
    expect(alle.anzahl).toMatchObject({ alle: 3, bilder: 2, videos: 1, unbenutzt: 2 });

    const plakat = await inA((c) =>
      medienSeite(c, sucheLesen(new URLSearchParams('q=plakat&sort=name'))),
    );
    expect(plakat.medien.map((m) => m.name)).toEqual(['Plakat Alpha', 'Plakat Beta']);
    expect(plakat.anzahl.videos).toBe(0);

    const kurz = await inA((c) =>
      medienSeite(c, sucheLesen(new URLSearchParams(`q=M-${a.nummer}`))),
    );
    expect(kurz.medien.map((m) => m.id)).toEqual([a.id]);
    expect(kurz.medien[0]!.verwendet).toBe(1);

    const unbenutzt = await inA((c) =>
      medienSeite(c, sucheLesen(new URLSearchParams('filter=unbenutzt'))),
    );
    expect(unbenutzt.medien.map((m) => m.name).sort()).toEqual(['Plakat Beta', 'Trailer Gamma']);

    const eins = await inA((c) => medienSeite(c, sucheLesen(new URLSearchParams('anzahl=1'))));
    expect(eins.medien).toHaveLength(1);
    expect(eins.treffer).toBe(3);
  });
});

describe('Details', () => {
  it('Verwendung mit Folie, Angaben speichern, Dateifakten', async () => {
    const m = await medium(bereichA, 'Detail Delta');
    await fertig(m.id, m.sha256);
    const p = await inA((c) =>
      createPlaylist(c, { bereichId: bereichA, name: 'Liste D', ausrichtung: 'beides' }, red, null),
    );
    const andere = await medium(bereichA, 'Füller');
    await inA((c) => addFolie(c, p.id, andere.id, red, null));
    await inA((c) => addFolie(c, p.id, m.id, red, null));
    expect(await inA((c) => mediumVerwendung(c, m.id))).toEqual([
      { art: 'playlist', id: p.id, name: 'Liste D', stelle: 'Folie 2' },
    ]);

    await inA((c) =>
      updateMedium(
        c,
        m.id,
        { name: 'Detail Delta', nachweis: 'Foto: [Name]', nutzbarBis: '2030-01-31' },
        red,
        null,
      ),
    );
    const f = (await inA((c) => dateiFakten(c, m.id)))!;
    expect(f).toMatchObject({
      sha256: m.sha256,
      mime: 'image/png',
      groesse: 1000,
      breite: 1920,
      hoehe: 1080,
      nachweis: 'Foto: [Name]',
      nutzbar_bis: '2030-01-31',
      erstellt_von: null,
    });
    expect(f.varianten.map((v) => v.art).sort()).toEqual(['hoch', 'quer']);

    // empty values reset, wrong dates are refused
    await inA((c) =>
      updateMedium(c, m.id, { name: 'Detail Delta', nachweis: '', nutzbarBis: null }, red, null),
    );
    expect(await inA((c) => dateiFakten(c, m.id))).toMatchObject({
      nachweis: null,
      nutzbar_bis: null,
    });
    // other areas see nothing
    const fremd = await withContext(db.appPool, ctx([bereichB]), (c) => dateiFakten(c, m.id));
    expect(fremd).toBeNull();
  });

  it('nach „Nutzbar bis“ fehlt das Medium im Manifest', async () => {
    const m = await medium(bereichA, 'Ablauf Epsilon');
    await fertig(m.id, m.sha256);
    const p = await inA((c) =>
      createPlaylist(c, { bereichId: bereichA, name: 'Liste E', ausrichtung: 'beides' }, red, null),
    );
    await inA((c) => addFolie(c, p.id, m.id, red, null));
    const g = await db.owner.query<{ id: string }>(
      `INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Gruppe E') RETURNING id`,
      [bereichA],
    );
    await inA((c) =>
      createEintrag(
        c,
        {
          gruppeId: g.rows[0]!.id,
          playlistId: p.id,
          tage: [1, 2, 3, 4, 5, 6, 7],
          von: '00:00',
          bis: '24:00',
        },
        red,
        null,
      ),
    );
    const folien = async () =>
      (await bestandLaden(db.jobsPool)).folien.filter((f) => f.playlist_id === p.id).length;
    expect(await folien()).toBeGreaterThan(0);
    await db.owner.query(
      `UPDATE medien SET nutzbar_bis = (now() AT TIME ZONE 'Europe/Berlin')::date WHERE id = $1`,
      [m.id],
    );
    expect(await folien()).toBeGreaterThan(0);
    await db.owner.query(`UPDATE medien SET nutzbar_bis = nutzbar_bis - 1 WHERE id = $1`, [m.id]);
    expect(await folien()).toBe(0);
  });

  it('Datei ersetzen: gleiche Art, neue Datei, Status neu', async () => {
    const m = await medium(bereichA, 'Ersetzen Zeta');
    await fertig(m.id, m.sha256);
    await expect(
      inA((c) =>
        mediumErsetzen(
          c,
          m.id,
          { sha256: neueSha(), mime: 'video/mp4', groesse: 5, art: 'video' },
          red,
          null,
        ),
      ),
    ).rejects.toThrow(InhaltFehler);
    await expect(
      inA((c) =>
        mediumErsetzen(
          c,
          m.id,
          { sha256: m.sha256, mime: 'image/png', groesse: 1000, art: 'bild' },
          red,
          null,
        ),
      ),
    ).rejects.toThrow('dieselbe Datei');
    const neu = neueSha();
    await inA((c) =>
      mediumErsetzen(
        c,
        m.id,
        { sha256: neu, mime: 'image/jpeg', groesse: 2000, art: 'bild' },
        red,
        null,
      ),
    );
    const r = await db.owner.query<{ original: string; status: string }>(
      'SELECT original, status FROM medien WHERE id = $1',
      [m.id],
    );
    expect(r.rows[0]).toEqual({ original: neu, status: 'neu' });
    const audit = await db.owner.query(
      "SELECT 1 FROM audit_log WHERE aktion = 'medium_ersetzt' AND objekt = $1",
      [`M-${String(m.nummer).padStart(2, '0')}`],
    );
    expect(audit.rowCount).toBe(1);
  });
});
