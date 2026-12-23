// Updates live (spec 6.6): progress per player and notifications to the open pages.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import { abonnieren, ereignisStrom } from '../../src/lib/server/live.ts';
import {
  UpdateFehler,
  updateErneutSenden,
  updateJetztSenden,
  updatesSeite,
} from '../../src/lib/server/update/seite.ts';
import { createTestDb, type TestDb } from './setup.ts';

let db: TestDb;
let player: string;
let bereich: string;
let altUrl: string | undefined;

beforeAll(async () => {
  db = await createTestDb();
  altUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = db.ownerUrl;
  const b = await db.owner.query<{ id: string }>(
    "SELECT id FROM bereiche WHERE kuerzel = 'oeffentlich'",
  );
  bereich = b.rows[0]!.id;
  const g = await db.owner.query<{ id: string }>(
    "INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Gruppe A') RETURNING id",
    [b.rows[0]!.id],
  );
  const s = await db.owner.query<{ id: string }>(
    "INSERT INTO standorte (kuerzel, name) VALUES ('standort-a', 'Standort A') RETURNING id",
  );
  const bs = await db.owner.query<{ id: string }>(
    `INSERT INTO bildschirme (bereich_id, gruppe_id, standort_id, name, ausrichtung)
     VALUES ($1, $2, $3, 'Foyer', 'quer') RETURNING id`,
    [b.rows[0]!.id, g.rows[0]!.id, s.rows[0]!.id],
  );
  player = (
    await db.owner.query<{ id: string }>(
      `INSERT INTO player (bildschirm_id, geraetekennung, zertifikat_seriennummer,
                           zertifikat_fingerabdruck, zertifikat_gueltig_bis, version)
       VALUES ($1, $2, 'cd34', $3, now() + interval '1 year', 'infobildschirme-agent/0.40.0')
       RETURNING id`,
      [bs.rows[0]!.id, 'b'.repeat(64), Buffer.alloc(32, 9)],
    )
  ).rows[0]!.id;
});

afterAll(async () => {
  if (altUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = altUrl;
  await db?.drop();
});

const stand = (bytes: number | null, gesamt: number | null, zustand = 'laedt') =>
  db.gatewayPool.query('SELECT gateway_update_stand($1, $2, $3, $4, $5, $6) AS ok', [
    player,
    '0.41.0',
    zustand,
    null,
    bytes,
    gesamt,
  ]);

const warten = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('Updates live', () => {
  it('speichert den Fortschritt und zeigt ihn auf der Seite', async () => {
    await stand(300, 1000);
    const s = await withContext(
      db.appPool,
      { bereiche: [bereich], voll: true, standorte: [] } as DbContext,
      (c) => updatesSeite(c),
    );
    expect(s.bildschirme[0]).toMatchObject({
      zustand: 'laedt',
      update_version: '0.41.0',
      bytes: 300,
      gesamt: 1000,
    });
    expect(s.bildschirme[0]!.seit).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('meldet jede Änderung an die abonnierten Seiten', async () => {
    let n = 0;
    const ab = abonnieren('signage_updates_live', () => (n += 1));
    // the first call comes on connecting
    for (let i = 0; i < 50 && n === 0; i++) await warten(50);
    const vorher = n;
    await stand(600, 1000);
    for (let i = 0; i < 50 && n === vorher; i++) await warten(50);
    expect(n).toBeGreaterThan(vorher);
    ab();
  });

  it('Server-Sent Events: Stand sofort und nach jeder Änderung, Ende beim Abbruch', async () => {
    let lesen = 0;
    const abbruch = new AbortController();
    const antwort = ereignisStrom(
      'signage_updates_live',
      async () => ({ nr: ++lesen }),
      abbruch.signal,
      { buendeln: 20 },
    );
    expect(antwort.headers.get('content-type')).toBe('text/event-stream; charset=utf-8');
    const leser = antwort.body!.getReader();
    const text = new TextDecoder();
    let puffer = '';
    const naechstes = async () => {
      while (!/event: stand\ndata: [^\n]*\n\n/.test(puffer)) {
        const { value, done } = await leser.read();
        if (done) throw new Error('Strom zu Ende');
        puffer += text.decode(value);
      }
      const m = /event: stand\ndata: ([^\n]*)\n\n/.exec(puffer)!;
      puffer = puffer.slice(m.index + m[0].length);
      return JSON.parse(m[1]!) as { nr: number };
    };
    expect((await naechstes()).nr).toBe(1);
    await warten(300);
    await stand(900, 1000);
    expect((await naechstes()).nr).toBeGreaterThan(1);
    abbruch.abort();
    const ende = await leser.read();
    expect(ende.done).toBe(true);
  });
});

describe('Update jetzt einspielen', () => {
  const it_ = { id: '00000000-0000-4000-8000-000000000001', anzeigename: '[Name IT]' };
  const voll = <T>(fn: Parameters<typeof withContext<T>>[2]) =>
    withContext(db.appPool, { bereiche: [bereich], voll: true, standorte: [] } as DbContext, fn);

  it('nur bei wartendem Update: Knopf auf der Seite, Befehl und Protokoll', async () => {
    await stand(null, null, 'laedt');
    let s = await voll((c) => updatesSeite(c));
    expect(s.bildschirme[0]!.jetzt).toBeNull();
    const id = s.bildschirme[0]!.id;
    await expect(voll((c) => updateJetztSenden(c, id, it_, null))).rejects.toBeInstanceOf(
      UpdateFehler,
    );

    await stand(null, null, 'wartet');
    s = await voll((c) => updatesSeite(c));
    expect(s.bildschirme[0]!.jetzt).toBe('0.41.0');
    expect(await voll((c) => updateJetztSenden(c, id, it_, null))).toEqual({
      version: '0.41.0',
      name: 'Foyer',
      paket: 'image',
    });
    const b = await db.owner.query<{ art: string }>(
      'SELECT art FROM befehle WHERE bildschirm_id = $1',
      [id],
    );
    expect(b.rows.map((r) => r.art)).toEqual(['update_jetzt']);
  });

  it('erneut versuchen nur nach Fehler und ab Agent 0.122.0', async () => {
    const id = (await voll((c) => updatesSeite(c))).bildschirme[0]!.id;
    await stand(null, null, 'fehler');
    // agent 0.40.0 does not know the command yet
    expect((await voll((c) => updatesSeite(c))).bildschirme[0]!.erneut).toBeNull();
    await db.owner.query(
      "UPDATE player SET version = 'infobildschirme-agent/0.122.0' WHERE id = $1",
      [player],
    );
    await db.gatewayPool.query('SELECT gateway_update_stand($1, $2, $3, $4, $5, $6)', [
      player,
      '0.123.0',
      'wartet',
      null,
      null,
      null,
    ]);
    expect((await voll((c) => updatesSeite(c))).bildschirme[0]!.erneut).toBeNull();
    await expect(voll((c) => updateErneutSenden(c, id, it_, null))).rejects.toBeInstanceOf(
      UpdateFehler,
    );
    await db.gatewayPool.query('SELECT gateway_update_stand($1, $2, $3, $4, $5, $6)', [
      player,
      '0.123.0',
      'zurueckgesetzt',
      'zurück auf 0.122.0',
      null,
      null,
    ]);
    expect((await voll((c) => updatesSeite(c))).bildschirme[0]!.erneut).toBe('0.123.0');
    expect(await voll((c) => updateErneutSenden(c, id, it_, null))).toEqual({
      version: '0.123.0',
      name: 'Foyer',
      paket: 'image',
    });
    const b = await db.owner.query<{ art: string }>(
      'SELECT art FROM befehle WHERE bildschirm_id = $1 ORDER BY erstellt_am',
      [id],
    );
    expect(b.rows.map((r) => r.art)).toContain('update_erneut');
  });
});
