// Template slides per group (decision 12/2026): which groups get no dates for a "Fokus" slide.
// From 0.73.0 the venues of the slide decide, not the display groups of the group.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import { addVorlage, createEintraege, createPlaylist } from '../../src/lib/server/inhalte.ts';
import { spielplanLaden } from '../../src/lib/server/manifest/bauen.ts';
import { vorlagenHinweise, vorlagenZeilen } from '../../src/lib/server/vorlagen-pruefung.ts';
import { gruppenPlan, pruefen } from '../../src/lib/server/zeitplan-ansicht.ts';
import { createTestDb, type TestDb } from './setup.ts';

const red = { id: '00000000-0000-4000-8000-000000000002', anzeigename: '[Name Redaktion]' };
let db: TestDb;
let bereich: string;
let passend: string;
let andere: string;
let ohne: string;
let playlist: string;
let folie: string;
const inB = <T>(fn: Parameters<typeof withContext<T>>[2]) =>
  withContext(db.appPool, { bereiche: [bereich], voll: false, standorte: [] } as DbContext, fn);

beforeAll(async () => {
  db = await createTestDb();
  bereich = (
    await db.owner.query<{ id: string }>("SELECT id FROM bereiche WHERE kuerzel = 'intern'")
  ).rows[0]!.id;
  const g = await db.owner.query<{ id: string; name: string }>(
    `INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Gruppe A'), ($1, 'Gruppe B'), ($1, 'Gruppe C')
     RETURNING id, name`,
    [bereich],
  );
  const id = (n: string) => g.rows.find((r) => r.name === n)!.id;
  passend = id('Gruppe A');
  andere = id('Gruppe B');
  ohne = id('Gruppe C');
  const prod = await db.owner.query<{ id: string }>(
    `INSERT INTO spielplan_produktionen (schluessel, titel) VALUES (md5('pruef-x'), 'Produktion X')
     RETURNING id`,
  );
  // One date in the window, one beyond it.
  await db.owner.query(
    `INSERT INTO spielplan_termine (auff_nr, produktion_id, beginn, spielstaette)
     VALUES ('p1', $1, now() + interval '2 days', 'Spielstätte A'),
            ('p2', $1, now() + interval '40 days', 'Spielstätte A')`,
    [prod.rows[0]!.id],
  );
  const p = await inB((c) =>
    createPlaylist(c, { bereichId: bereich, name: 'Im Fokus', ausrichtung: 'beides' }, red, null),
  );
  playlist = p.id;
  folie = await inB(
    async (c) =>
      (
        await addVorlage(
          c,
          playlist,
          {
            vorlage: 'fokus',
            produktion: prod.rows[0]!.id,
            termine: 3,
            bild: false,
            besetzung: false,
            leer: 'ueberspringen',
            titel: null,
            untertitel: null,
          },
          red,
          null,
        )
      ).id,
  );
  await inB((c) =>
    createEintraege(
      c,
      [passend, andere, ohne],
      {
        playlistId: playlist,
        art: 'fest',
        tage: [1, 2, 3, 4, 5, 6, 7],
        von: '08:00',
        bis: '18:00',
      },
      red,
      null,
    ),
  );
});

afterAll(async () => {
  await db?.drop();
});

const einstellen = (e: Record<string, unknown>) =>
  db.owner.query('UPDATE folien SET einstellungen = einstellungen || $2::jsonb WHERE id = $1', [
    folie,
    JSON.stringify(e),
  ]);

describe('Vorlagen-Folien je Gruppe', () => {
  it('zählt die Termine der Spielstätten der Folie im Fenster, in jeder Gruppe gleich', async () => {
    let z = await inB((c) => vorlagenZeilen(c, [playlist]));
    expect(z.map((x) => [x.gruppe, x.termine])).toEqual([
      ['Gruppe A', 1],
      ['Gruppe B', 1],
      ['Gruppe C', 1],
    ]);
    expect(vorlagenHinweise(z)).toEqual([]);
    await einstellen({ spielstaetten: ['Spielstätte B'] });
    z = await inB((c) => vorlagenZeilen(c, [playlist]));
    expect(z.map((x) => x.termine)).toEqual([0, 0, 0]);
    expect(vorlagenHinweise(z).map((x) => [x.gruppe_id, x.folie_id])).toEqual([
      [passend, folie],
      [andere, folie],
      [ohne, folie],
    ]);
  });

  it('übernommene Spielstätten: „Bitte prüfen“, bis die Folie gespeichert ist', async () => {
    await einstellen({ spielstaetten: ['Spielstätte A'], pruefen: true });
    const z = await inB((c) => vorlagenZeilen(c, [playlist], passend));
    expect(z.map((x) => [x.pruefen, x.termine])).toEqual([[true, 1]]);
    expect(vorlagenHinweise(z).map((x) => x.text)).toEqual([
      expect.stringContaining('Spielstätten bitte prüfen'),
    ]);
    await einstellen({ pruefen: false });
  });

  it('die Prüfung der Gruppe nennt die übersprungene Folie', async () => {
    const heute = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(
      new Date(),
    );
    await einstellen({ spielstaetten: ['Spielstätte B'] });
    const gp = await inB((c) => gruppenPlan(c, andere, heute, heute));
    const h = pruefen(gp!, []).filter((x) => x.art === 'vorlage');
    expect(h).toHaveLength(1);
    expect(h[0]!.text).toContain('wird in der Gruppe „Gruppe B“ übersprungen');
    await einstellen({ spielstaetten: [] });
    const ok = await inB((c) => gruppenPlan(c, passend, heute, heute));
    expect(pruefen(ok!, []).filter((x) => x.art === 'vorlage')).toEqual([]);
  });
});

describe('Automatische Auswahl je Gruppe (Spec 7.4)', () => {
  it('zählt passende Produktionen und warnt, wo keine passt', async () => {
    const p = await inB((c) =>
      createPlaylist(c, { bereichId: bereich, name: 'Auswahl', ausrichtung: 'beides' }, red, null),
    );
    const auswahl = (spielstaetten: string[]) => ({
      vorlage: 'auswahl' as const,
      spielstaetten,
      sparten: [],
      anzahl: 5,
      tage: 30,
      ausschliessen: [],
      termine: 60,
      bild: true,
      besetzung: true,
    });
    await inB((c) => addVorlage(c, p.id, auswahl([]), red, null));
    await inB((c) => addVorlage(c, p.id, auswahl(['Spielstätte B']), red, null));
    await inB((c) =>
      createEintraege(
        c,
        [passend, andere],
        { playlistId: p.id, art: 'fest', tage: [1, 2, 3, 4, 5, 6, 7], von: '18:00', bis: '22:00' },
        red,
        null,
      ),
    );
    const z = await inB((c) => vorlagenZeilen(c, [p.id]));
    // The date in the window matches the open selection, not the one for venue B – in both
    // groups alike (from 0.73.0).
    expect(z.map((x) => [x.gruppe, x.vorlage, x.termine])).toEqual([
      ['Gruppe A', 'auswahl', 1],
      ['Gruppe A', 'auswahl', 0],
      ['Gruppe B', 'auswahl', 1],
      ['Gruppe B', 'auswahl', 0],
    ]);
    const h = vorlagenHinweise(z);
    expect(h).toHaveLength(2);
    // With a selection the snapshot also loads later dates of productions playing in the
    // window (the manifest keeps them only for selected ones); `tag` counts from today.
    const ohne = await spielplanLaden(db.jobsPool);
    const mit = await spielplanLaden(db.jobsPool, [], true);
    expect(ohne.termine.map((t) => [t.id, t.tag])).toEqual([['p1', 2]]);
    expect(mit.termine.map((t) => [t.id, t.tag])).toEqual([
      ['p1', 2],
      ['p2', 40],
    ]);
    expect(h[0]!.text).toContain('findet in der Gruppe „Gruppe A“ keine Produktion');
  });
});
