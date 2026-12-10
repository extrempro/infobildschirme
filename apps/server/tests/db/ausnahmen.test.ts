// Exceptions (spec 9.1, stage 2): closing days by hand for the area or a group.
import { manifestPruefen } from '@infobildschirme/manifest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import { createAusnahme, deleteAusnahme, listAusnahmen } from '../../src/lib/server/inhalte.ts';
import { bestandLaden, manifestFuer } from '../../src/lib/server/manifest/bauen.ts';
import { gruppenPlan } from '../../src/lib/server/zeitplan-ansicht.ts';
import { createTestDb, type TestDb } from './setup.ts';

const red = { id: '00000000-0000-4000-8000-000000000002', anzeigename: '[Name Redaktion]' };
let db: TestDb;
let bereichA: string;
let bereichB: string;
let gruppeA: string;
let gruppeB: string;
const ctx = (bereiche: string[]): DbContext => ({ bereiche, voll: false, standorte: [] });
const inA = <T>(fn: Parameters<typeof withContext<T>>[2]) =>
  withContext(db.appPool, ctx([bereichA]), fn);

function tag(offset: number): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(
    new Date(Date.now() + offset * 86_400_000),
  );
}

const neu = (teil: Partial<Parameters<typeof createAusnahme>[1]> = {}) =>
  inA((c) =>
    createAusnahme(
      c,
      {
        bereichId: bereichA,
        gruppeId: null,
        name: 'Betriebsferien',
        von: tag(5),
        bis: tag(7),
        wirkung: 'aus',
        ...teil,
      },
      red,
      null,
    ),
  );

beforeAll(async () => {
  db = await createTestDb();
  const { rows } = await db.owner.query<{ id: string; kuerzel: string }>(
    "SELECT id, kuerzel FROM bereiche WHERE kuerzel IN ('oeffentlich', 'intern')",
  );
  bereichA = rows.find((r) => r.kuerzel === 'oeffentlich')!.id;
  bereichB = rows.find((r) => r.kuerzel === 'intern')!.id;
  const g = await db.owner.query<{ id: string; bereich_id: string }>(
    `INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Foyer'), ($2, 'Kantine') RETURNING id, bereich_id`,
    [bereichA, bereichB],
  );
  gruppeA = g.rows.find((r) => r.bereich_id === bereichA)!.id;
  gruppeB = g.rows.find((r) => r.bereich_id === bereichB)!.id;
});

afterAll(async () => {
  await db?.drop();
});

describe('Ausnahmen', () => {
  it('prüft Zeitraum und Namen und lehnt Überschneidungen für dasselbe Ziel ab', async () => {
    await expect(neu({ von: tag(-3), bis: tag(-1) })).rejects.toThrow(/Vergangenheit/);
    await expect(neu({ von: tag(3), bis: tag(2) })).rejects.toThrow(/vor dem Beginn/);
    await expect(neu({ von: tag(1), bis: tag(400) })).rejects.toThrow(/höchstens ein Jahr/);
    await expect(neu({ name: '  ' })).rejects.toThrow(/Namen/);
    await neu();
    await expect(neu({ name: 'Spielpause', von: tag(7), bis: tag(9) })).rejects.toThrow(
      /Überschneidet sich mit „Betriebsferien“/,
    );
    // For one group on the same days: allowed (it beats the one for the area).
    await neu({ name: 'Kasse geöffnet', gruppeId: gruppeA, wirkung: 'wochenplan' });
    // A group of another area is refused.
    await expect(neu({ gruppeId: gruppeB })).rejects.toThrow();
    const liste = await inA((c) => listAusnahmen(c));
    expect(liste.map((a) => [a.name, a.gruppe, a.wirkung])).toEqual([
      ['Betriebsferien', null, 'aus'],
      ['Kasse geöffnet', 'Foyer', 'wochenplan'],
    ]);
  });

  it('andere Bereiche sehen und ändern nichts; Löschen steht im Protokoll', async () => {
    const inB = <T>(fn: Parameters<typeof withContext<T>>[2]) =>
      withContext(db.appPool, ctx([bereichB]), fn);
    expect(await inB((c) => listAusnahmen(c))).toEqual([]);
    await expect(
      inB((c) =>
        createAusnahme(
          c,
          {
            bereichId: bereichA,
            gruppeId: null,
            name: 'Fremd',
            von: tag(20),
            bis: tag(20),
            wirkung: 'aus',
          },
          red,
          null,
        ),
      ),
    ).rejects.toThrow(/Bereich/);
    const [erste] = await inA((c) => listAusnahmen(c));
    await expect(inB((c) => deleteAusnahme(c, erste!.id, red, null))).rejects.toThrow(
      /gibt es nicht mehr/,
    );
    await inA((c) => deleteAusnahme(c, erste!.id, red, null));
    const log = await db.owner.query<{ aktion: string }>(
      "SELECT aktion FROM audit_log WHERE aktion LIKE 'ausnahme_%' ORDER BY id",
    );
    expect(log.rows.map((r) => r.aktion)).toEqual([
      'ausnahme_angelegt',
      'ausnahme_angelegt',
      'ausnahme_geloescht',
    ]);
  });

  it('Manifest: Ausnahmen des Bereichs und der Gruppe für die nächsten 60 Tage', async () => {
    await neu({ name: 'Heiligabend', von: tag(10), bis: tag(10) });
    await neu({ name: 'Später', von: tag(70), bis: tag(71) });
    const ort = await db.owner.query<{ id: string }>(
      "INSERT INTO standorte (kuerzel, name) VALUES ('standort-a', 'Standort A') RETURNING id",
    );
    const b = await db.owner.query<{ id: string }>(
      `INSERT INTO bildschirme (bereich_id, gruppe_id, standort_id, name, ausrichtung, aufloesung)
       VALUES ($1, $2, $3, 'Ausnahmen', 'quer', '1920x1080') RETURNING id`,
      [bereichA, gruppeA, ort.rows[0]!.id],
    );
    const bestand = await bestandLaden(db.jobsPool);
    const zeile = bestand.bildschirme.find((z) => z.id === b.rows[0]!.id)!;
    zeile.player_version = 'infobildschirme-agent/0.22.0';
    const m = manifestPruefen(manifestFuer(zeile, bestand));
    expect(m.ausnahmen?.map((a) => [a.von, a.wirkung, a.gruppe])).toEqual([
      [tag(5), 'wochenplan', true],
      [tag(10), 'aus', false],
    ]);
  });

  it('Plan der Gruppe für Woche und Prüfung: nur sichtbar im eigenen Bereich', async () => {
    const gp = await inA((c) => gruppenPlan(c, gruppeA, tag(0), tag(60)));
    expect(gp?.gruppe.name).toBe('Foyer');
    expect(gp?.plan.ausnahmen?.map((a) => [a.von, a.wirkung, a.gruppe])).toEqual([
      [tag(5), 'wochenplan', true],
      [tag(10), 'aus', false],
    ]);
    expect(gp?.bildschirme.map((b) => b.name)).toEqual(['Ausnahmen']);
    const fremd = await withContext(db.appPool, ctx([bereichB]), (c) =>
      gruppenPlan(c, gruppeA, tag(0), tag(60)),
    );
    expect(fremd).toBeNull();
  });

  it('die Datenbank lässt kein Ende vor dem Beginn und keine fremde Wirkung zu', async () => {
    const einfuegen = (von: string, bis: string, wirkung: string) =>
      db.owner.query(
        `INSERT INTO zeitplan_ausnahmen (bereich_id, name, von, bis, wirkung)
         VALUES ($1, 'x', $2, $3, $4)`,
        [bereichA, von, bis, wirkung],
      );
    await expect(einfuegen('2027-12-26', '2027-12-24', 'aus')).rejects.toThrow();
    await expect(einfuegen('2027-12-24', '2027-12-24', 'feiertag')).rejects.toThrow();
  });
});
