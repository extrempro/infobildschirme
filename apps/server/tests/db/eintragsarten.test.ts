// Kinds of schedule entries (spec 9.1, stage 2): special entries, entries from the
// performance schedule, extended shutdown time, admission per area.
import { manifestPruefen } from '@infobildschirme/manifest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import {
  createEintrag,
  createPlaylist,
  listZeitplaene,
  setAbschaltzeit,
} from '../../src/lib/server/inhalte.ts';
import { bestandLaden, manifestFuer } from '../../src/lib/server/manifest/bauen.ts';
import { einlassListe, einlassSetzen } from '../../src/lib/server/spielplan/einstellung.ts';
import { createTestDb, type TestDb } from './setup.ts';

const red = { id: '00000000-0000-4000-8000-000000000002', anzeigename: '[Name Redaktion]' };
let db: TestDb;
let bereichA: string;
let bereichB: string;
let gruppe: string;
let kantine: string;
let playlist: string;
const ctx = (bereiche: string[], voll = false): DbContext => ({ bereiche, voll, standorte: [] });
const inA = <T>(fn: Parameters<typeof withContext<T>>[2]) =>
  withContext(db.appPool, ctx([bereichA]), fn);

/** Local date in Berlin, offset in days from today. */
function tag(offset: number): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(
    new Date(Date.now() + offset * 86_400_000),
  );
}

beforeAll(async () => {
  db = await createTestDb();
  const { rows } = await db.owner.query<{ id: string; kuerzel: string }>(
    "SELECT id, kuerzel FROM bereiche WHERE kuerzel IN ('oeffentlich', 'intern')",
  );
  bereichA = rows.find((r) => r.kuerzel === 'oeffentlich')!.id;
  bereichB = rows.find((r) => r.kuerzel === 'intern')!.id;
  const g = await db.owner.query<{ id: string; name: string }>(
    `INSERT INTO gruppen (bereich_id, name)
     VALUES ($1, 'Foyer'), ($1, 'Kantine') RETURNING id, name`,
    [bereichA],
  );
  gruppe = g.rows.find((r) => r.name === 'Foyer')!.id;
  kantine = g.rows.find((r) => r.name === 'Kantine')!.id;
  playlist = (
    await inA((c) =>
      createPlaylist(c, { bereichId: bereichA, name: 'Abend', ausrichtung: 'beides' }, red, null),
    )
  ).id;
});

afterAll(async () => {
  await db?.drop();
});

describe('Sonder-Einträge', () => {
  it('nur heute oder später, Ende am selben Tag, keine Überschneidung am Datum', async () => {
    const neu = (datum: string, von: string, bis: string) =>
      inA((c) =>
        createEintrag(
          c,
          { gruppeId: gruppe, playlistId: playlist, art: 'sonder', datum, von, bis },
          red,
          null,
        ),
      );
    await expect(neu(tag(-1), '10:00', '12:00')).rejects.toThrow(/Vergangenheit/);
    await expect(neu(tag(3), '20:00', '02:00')).rejects.toThrow(/endet am selben Tag/);
    const e = await neu(tag(3), '18:00', '00:00');
    expect(e.warnung).toBeNull();
    await expect(neu(tag(3), '23:00', '23:30')).rejects.toThrow(/Sonder-Eintrag „Abend“/);
    // Another day is fine; it does not collide with fixed entries either.
    await neu(tag(4), '18:00', '19:00');
    await inA((c) =>
      createEintrag(
        c,
        { gruppeId: gruppe, playlistId: playlist, von: '07:00', bis: '22:00' },
        red,
        null,
      ),
    );
    const plan = (await inA((c) => listZeitplaene(c))).find((x) => x.id === gruppe)!;
    expect(
      plan.eintraege.filter((x) => x.art === 'sonder').map((x) => [x.datum, x.von, x.bis]),
    ).toEqual([
      [tag(3), '18:00', '24:00'],
      [tag(4), '18:00', '19:00'],
    ]);
  });

  it('die Datenbank lässt keine gemischten Felder zu', async () => {
    const einfuegen = (felder: string, werte: string) =>
      db.owner.query(
        `INSERT INTO zeitplan_eintraege (bereich_id, gruppe_id, playlist_id, ${felder})
         VALUES ($1, $2, $3, ${werte})`,
        [bereichA, gruppe, playlist],
      );
    await expect(
      einfuegen('art, tage, von, bis', "'sonder', '{1}', '10:00', '11:00'"),
    ).rejects.toThrow(/felder_check/);
    await expect(
      einfuegen('modus, tage, von, bis', "'spielplan', '{1}', '10:00', '11:00'"),
    ).rejects.toThrow(/felder_check/);
    await expect(einfuegen('tage, von', "'{1}', '10:00'")).rejects.toThrow(/felder_check/);
  });
});

describe('Einträge aus dem Spielplan', () => {
  it('einer je Tag und Gruppe; mindestens eine Spielstätte (0.73.0)', async () => {
    const neu = (gruppeId: string, spielstaetten: string[]) =>
      inA((c) =>
        createEintrag(
          c,
          { gruppeId, playlistId: playlist, art: 'spielplan', spielstaetten },
          red,
          null,
        ),
      );
    expect((await neu(gruppe, ['Spielstätte A', ' Spielstätte A '])).warnung).toBeNull();
    await expect(neu(gruppe, ['Spielstätte A'])).rejects.toThrow(
      /schon einen Eintrag aus dem Spielplan/,
    );
    await expect(neu(kantine, [' '])).rejects.toThrow(/mindestens eine Spielstätte/);
    const gespeichert = await db.owner.query<{ spielstaetten: string[] }>(
      "SELECT spielstaetten FROM zeitplan_eintraege WHERE gruppe_id = $1 AND modus = 'spielplan'",
      [gruppe],
    );
    expect(gespeichert.rows.map((r) => r.spielstaetten)).toEqual([['Spielstätte A']]);
  });

  it('Manifest: Vorstellungen der Spielstätten, ohne Ende 3 Stunden, Einlass und Verlängerung', async () => {
    await expect(
      inA((c) =>
        setAbschaltzeit(
          c,
          gruppe,
          { aus_ab: '23:00', an_um: '06:00', wochenende: false, verlaengern: true },
          red,
          null,
        ),
      ),
    ).rejects.toThrow(/mindestens eine Spielstätte/);
    await inA((c) =>
      setAbschaltzeit(
        c,
        gruppe,
        {
          aus_ab: '23:00',
          an_um: '06:00',
          wochenende: false,
          verlaengern: true,
          spielstaetten: ['Spielstätte B'],
        },
        red,
        null,
      ),
    );
    const prod = await db.owner.query<{ id: string }>(
      `INSERT INTO spielplan_produktionen (schluessel, titel)
       VALUES ('${'e'.repeat(32)}', 'Produktion X') RETURNING id`,
    );
    await db.owner.query(
      `INSERT INTO spielplan_termine (auff_nr, produktion_id, beginn, ende, spielstaette) VALUES
         ('e1', $1, now() + interval '1 day', now() + interval '1 day 2 hours', 'Spielstätte A'),
         ('e2', $1, now() + interval '2 days', NULL, 'Spielstätte B'),
         ('e3', $1, now() + interval '2 days 1 hour', NULL, 'Spielstätte C'),
         ('e4', $1, now() - interval '20 hours', NULL, 'Spielstätte A'),
         ('e5', $1, now() - interval '3 days', NULL, 'Spielstätte A')`,
      [prod.rows[0]!.id],
    );
    const ort = await db.owner.query<{ id: string }>(
      "INSERT INTO standorte (kuerzel, name) VALUES ('standort-e', 'Standort E') RETURNING id",
    );
    const b = await db.owner.query<{ id: string }>(
      `INSERT INTO bildschirme (bereich_id, gruppe_id, standort_id, name, ausrichtung, aufloesung)
       VALUES ($1, $2, $3, 'Eintragsarten', 'quer', '1920x1080') RETURNING id`,
      [bereichA, gruppe, ort.rows[0]!.id],
    );
    await withContext(db.appPool, ctx([bereichA, bereichB], true), (c) =>
      einlassSetzen(c, bereichA, '45', red, null),
    );

    const bestand = await bestandLaden(db.jobsPool);
    const zeile = bestand.bildschirme.find((z) => z.id === b.rows[0]!.id)!;
    zeile.player_version = 'infobildschirme-agent/0.21.0';
    const m = manifestPruefen(manifestFuer(zeile, bestand));
    expect(m.zeitplan.map((e) => (e.art === 'sonder' ? 'sonder' : e.modus)).sort()).toEqual([
      'fest',
      'sonder',
      'sonder',
      'spielplan',
    ]);
    expect(m.abschaltzeit).toMatchObject({ verlaengern: true });
    expect(m.einlass_minuten).toBe(45);
    // e4 (yesterday or today, up to 20 hours ago) counts, e5 (3 days ago) and e3 (venue of
    // neither the entry nor the shutdown time) do not. Players 0.73.0 and later get the venue.
    const v = m.vorstellungen!;
    expect(v).toHaveLength(3);
    expect(v.some((x) => 'spielstaette' in x)).toBe(false);
    zeile.player_version = 'infobildschirme-agent/0.73.0';
    expect(
      manifestPruefen(manifestFuer(zeile, bestand)).vorstellungen!.map((x) => x.spielstaette),
    ).toEqual(['Spielstätte A', 'Spielstätte A', 'Spielstätte B']);
    zeile.player_version = 'infobildschirme-agent/0.21.0';
    const dauer = v.map((x) => (Date.parse(x.ende) - Date.parse(x.beginn)) / 3_600_000);
    expect(dauer).toEqual([3, 2, 3]);

    // Older players get neither.
    zeile.player_version = 'infobildschirme-agent/0.20.0';
    const alt = manifestPruefen(manifestFuer(zeile, bestand));
    expect(alt.zeitplan.map((e) => e.art === 'standard' && e.modus)).toEqual(['fest']);
    expect(alt.vorstellungen).toBeUndefined();
  });
});

describe('Einlass je Bereich', () => {
  it('ändert nur die IT, 0 bis 240 Minuten, mit Protokoll', async () => {
    const it_ = ctx([bereichA, bereichB], true);
    await expect(
      withContext(db.appPool, it_, (c) => einlassSetzen(c, bereichB, '241', red, null)),
    ).rejects.toThrow(/0 bis 240/);
    await expect(
      withContext(db.appPool, it_, (c) => einlassSetzen(c, bereichB, 'viel', red, null)),
    ).rejects.toThrow(/ganzen Minuten/);
    await withContext(db.appPool, it_, (c) => einlassSetzen(c, bereichB, '30', red, null));
    const liste = await withContext(db.appPool, it_, (c) => einlassListe(c));
    expect(liste.find((x) => x.id === bereichB)?.minuten).toBe(30);
    // Editors of the area see it but cannot change it.
    await expect(inA((c) => einlassSetzen(c, bereichA, '10', red, null))).rejects.toThrow(
      /gibt es nicht/,
    );
    const log = await db.owner.query<{ details: unknown }>(
      "SELECT details FROM audit_log WHERE aktion = 'einlass_geaendert' AND bereich_id = $1",
      [bereichB],
    );
    expect(log.rows.map((r) => r.details)).toEqual([{ vorher: 60, nachher: 30 }]);
  });
});
