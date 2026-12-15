// Notes (migration 0059, 0.98.0): notes run at groups. The role „Hinweise schreiben“ sees only
// groups released for it in its area and writes only notes there – also not via SQL; editors
// may use every group of their area. The manifest carries the notes of a screen's group.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import {
  gruppeHinweiseSetzen,
  hinweisAendern,
  hinweisAnlegen,
  hinweisBeenden,
  hinweiseAufraeumen,
  hinweiseLaden,
  hinweisLaden,
  hinweisLoeschen,
  hinweisOrte,
  vorlageLoeschen,
  vorlagenLaden,
  vorlageSpeichern,
  type HinweisDaten,
} from '../../src/lib/server/hinweise.ts';
import { InhaltFehler } from '../../src/lib/server/inhalte.ts';
import { bestandLaden, manifestFuer } from '../../src/lib/server/manifest/bauen.ts';
import { createTestDb, type TestDb } from './setup.ts';

const red = { id: '00000000-0000-4000-8000-000000000007', anzeigename: '[Name Redaktion]' };
const personal = { id: '00000000-0000-4000-8000-000000000009', anzeigename: '[Name Personal]' };
let db: TestDb;
let a: string;
let b: string;
let foyer: string;
let treppe: string;
let kantine: string;
let bildschirm: string;
const stunde = 3_600_000;
const h = (gruppen: string[], x: Partial<HinweisDaten> = {}): HinweisDaten => ({
  titel: 'Garderobe oben geschlossen',
  text: 'Bitte die untere nutzen.',
  symbol: 'garderobe',
  art: 'band',
  gruppen,
  ab: new Date(Date.now() - stunde),
  bis: new Date(Date.now() + 5 * stunde),
  ...x,
});
const redaktion = (bereich: string): DbContext => ({
  bereiche: [bereich],
  voll: false,
  standorte: [],
});
const inBereich = <T>(bereich: string, fn: Parameters<typeof withContext<T>>[2]) =>
  withContext(db.appPool, redaktion(bereich), fn);
const alsPersonal = <T>(fn: Parameters<typeof withContext<T>>[2], bereiche = [a]) =>
  withContext(db.appPool, { bereiche: [], voll: false, standorte: [], hinweise: bereiche }, fn);

beforeAll(async () => {
  db = await createTestDb();
  const r = await db.owner.query<{ id: string; kuerzel: string }>(
    "SELECT id, kuerzel FROM bereiche WHERE kuerzel IN ('oeffentlich', 'intern')",
  );
  a = r.rows.find((x) => x.kuerzel === 'oeffentlich')!.id;
  b = r.rows.find((x) => x.kuerzel === 'intern')!.id;
  const gruppe = async (bereich: string, name: string, frei: boolean) =>
    (
      await db.owner.query<{ id: string }>(
        'INSERT INTO gruppen (bereich_id, name, hinweise) VALUES ($1, $2, $3) RETURNING id',
        [bereich, name, frei],
      )
    ).rows[0]!.id;
  foyer = await gruppe(a, 'Foyer', true);
  treppe = await gruppe(a, 'Treppenhaus', false);
  kantine = await gruppe(b, 'Kantine', true);
  const st = await db.owner.query<{ id: string }>(
    "INSERT INTO standorte (kuerzel, name) VALUES ('standort-a', 'Standort A') RETURNING id",
  );
  for (const [name, ausrichtung, drehung] of [
    ['Eingang', 'quer', 0],
    ['Kasse', 'hoch', 90],
  ] as const) {
    const x = await db.owner.query<{ id: string }>(
      `INSERT INTO bildschirme (bereich_id, gruppe_id, standort_id, name, ausrichtung, drehung)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [a, foyer, st.rows[0]!.id, name, ausrichtung, drehung],
    );
    bildschirm ??= x.rows[0]!.id;
  }
});

afterAll(async () => {
  await db?.drop();
});

describe('Hinweise', () => {
  it('die Rolle sieht nur freigegebene Gruppen ihres Bereichs, mit Zahl der Bildschirme', async () => {
    const orte = await alsPersonal((c) => hinweisOrte(c));
    expect(orte).toEqual([
      {
        id: a,
        name: expect.any(String),
        gruppen: [{ id: foyer, name: 'Foyer', quer: 1, hoch: 1, freigegeben: true }],
      },
    ]);
    // the screens themselves stay hidden
    expect((await alsPersonal((c) => c.query('SELECT id FROM bildschirme'))).rowCount).toBe(0);
    // the editors see every group of their area
    const alle = await inBereich(a, (c) => hinweisOrte(c));
    expect(alle[0]!.gruppen.map((g) => g.name)).toEqual(['Foyer', 'Treppenhaus']);
  });

  it('anlegen, ändern, beenden, löschen – mit Protokoll', async () => {
    const id = await alsPersonal((c) => hinweisAnlegen(c, h([foyer]), personal, null));
    const g = await alsPersonal((c) => hinweisLaden(c, id));
    expect(g).toMatchObject({ status: 'laeuft', bildschirme: 2, gruppen: [{ name: 'Foyer' }] });
    await alsPersonal((c) =>
      hinweisAendern(c, id, h([foyer], { art: 'folie', symbol: null }), personal, null),
    );
    expect(await alsPersonal((c) => hinweisLaden(c, id))).toMatchObject({
      art: 'folie',
      symbol: null,
    });
    await expect(alsPersonal((c) => hinweisLoeschen(c, id, personal, null))).rejects.toThrow(
      /Beende/,
    );
    await alsPersonal((c) => hinweisBeenden(c, id, personal, null));
    const liste = await alsPersonal((c) => hinweiseLaden(c));
    expect(liste.abgelaufen.map((x) => x.id)).toEqual([id]);
    await alsPersonal((c) => hinweisLoeschen(c, id, personal, null));
    expect(await alsPersonal((c) => hinweisLaden(c, id))).toBeNull();
    const log = await db.owner.query<{ aktion: string }>(
      "SELECT aktion FROM audit_log WHERE aktion LIKE 'hinweis_%' ORDER BY id",
    );
    expect(log.rows.map((x) => x.aktion)).toEqual([
      'hinweis_angelegt',
      'hinweis_geaendert',
      'hinweis_beendet',
      'hinweis_geloescht',
    ]);
  });

  it('ein eben begonnener Hinweis ist nach „Beenden“ sofort abgelaufen', async () => {
    const jetzt = new Date();
    const id = await alsPersonal((c) =>
      hinweisAnlegen(c, h([foyer], { titel: 'Eben begonnen', ab: jetzt }), personal, null),
    );
    await alsPersonal((c) => hinweisBeenden(c, id, personal, null, jetzt));
    const g = await alsPersonal((c) => hinweisLaden(c, id, jetzt));
    expect(g).toMatchObject({ status: 'abgelaufen' });
    expect(g!.bis.getTime()).toBe(jetzt.getTime());
    expect(g!.ab.getTime()).toBe(jetzt.getTime() - 1000);
    await alsPersonal((c) => hinweisLoeschen(c, id, personal, null));
  });

  it('nicht freigegebene oder fremde Gruppen bleiben für die Rolle zu', async () => {
    await expect(
      alsPersonal((c) => hinweisAnlegen(c, h([treppe]), personal, null)),
    ).rejects.toThrow(InhaltFehler);
    await expect(
      alsPersonal((c) => hinweisAnlegen(c, h([kantine]), personal, null)),
    ).rejects.toThrow(InhaltFehler);
    // also not via SQL
    await expect(
      alsPersonal(async (c) => {
        const x = await c.query<{ id: string }>(
          `INSERT INTO hinweise (bereich_id, titel, art, ab, bis)
           VALUES ($1, 'X', 'band', now(), now() + interval '1 hour') RETURNING id`,
          [a],
        );
        await c.query(
          'INSERT INTO hinweis_gruppen (hinweis_id, gruppe_id, bereich_id) VALUES ($1, $2, $3)',
          [x.rows[0]!.id, treppe, a],
        );
      }),
    ).rejects.toThrow(/row-level security/);
  });

  it('die Redaktion darf in jede Gruppe; das sieht die Rolle nicht', async () => {
    const id = await inBereich(a, (c) => hinweisAnlegen(c, h([foyer, treppe]), red, null));
    expect(await alsPersonal((c) => hinweisLaden(c, id))).toBeNull();
    const geaendert = await alsPersonal((c) =>
      c.query("UPDATE hinweise SET titel = 'X' WHERE id = $1", [id]),
    );
    expect(geaendert.rowCount).toBe(0);
    // mixed areas are refused
    await expect(
      withContext(db.appPool, { bereiche: [a, b], voll: false, standorte: [] }, (c) =>
        hinweisAnlegen(c, h([foyer, kantine]), red, null),
      ),
    ).rejects.toThrow(/einem Bereich/);
    await inBereich(a, (c) => hinweisBeenden(c, id, red, null));
  });

  it('höchstens drei gleichzeitig je Gruppe', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      ids.push(
        await inBereich(a, (c) => hinweisAnlegen(c, h([foyer], { titel: `H${i}` }), red, null)),
      );
    }
    await expect(inBereich(a, (c) => hinweisAnlegen(c, h([foyer]), red, null))).rejects.toThrow(
      /schon 3 Hinweise/,
    );
    // later, when the others have ended, it fits
    const spaeter = h([foyer], {
      ab: new Date(Date.now() + 6 * stunde),
      bis: new Date(Date.now() + 8 * stunde),
    });
    const geplant = await inBereich(a, (c) => hinweisAnlegen(c, spaeter, red, null));
    expect((await inBereich(a, (c) => hinweiseLaden(c))).geplant.map((x) => x.id)).toEqual([
      geplant,
    ]);
    for (const id of ids) await inBereich(a, (c) => hinweisBeenden(c, id, red, null));
    await inBereich(a, (c) => hinweisLoeschen(c, geplant, red, null));
  });

  it('das Manifest trägt die Hinweise der Gruppe', async () => {
    const id = await alsPersonal((c) =>
      hinweisAnlegen(
        c,
        h([foyer], { titel: 'Aufzug außer Betrieb', art: 'folie' }),
        personal,
        null,
      ),
    );
    const bestand = await bestandLaden(db.jobsPool);
    const z = bestand.bildschirme.find((x) => x.id === bildschirm)!;
    expect(manifestFuer(z, bestand).hinweise).toEqual([
      expect.objectContaining({ id, art: 'folie', titel: 'Aufzug außer Betrieb' }),
    ]);
    await alsPersonal((c) => hinweisBeenden(c, id, personal, null));
  });

  it('räumt nach 30 Tagen auf', async () => {
    await db.owner.query(
      `INSERT INTO hinweise (bereich_id, titel, art, ab, bis)
       VALUES ($1, 'Alt', 'band', now() - interval '40 days', now() - interval '31 days')`,
      [a],
    );
    expect(await hinweiseAufraeumen(db.jobsPool)).toBe(1);
    const rest = await db.owner.query("SELECT 1 FROM hinweise WHERE titel = 'Alt'");
    expect(rest.rowCount).toBe(0);
  });

  it('Vorlagen: die Redaktion pflegt, die Rolle liest', async () => {
    const v = { titel: 'Bar heute geschlossen', text: null, symbol: 'bar' as const, bereich: a };
    const id = await inBereich(a, (c) => vorlageSpeichern(c, null, v, red, null));
    await expect(inBereich(a, (c) => vorlageSpeichern(c, null, v, red, null))).rejects.toThrow(
      /gibt es schon/,
    );
    expect((await alsPersonal((c) => vorlagenLaden(c))).map((x) => x.titel)).toEqual([
      'Bar heute geschlossen',
    ]);
    await expect(
      alsPersonal((c) =>
        c.query("INSERT INTO hinweis_vorlagen (bereich_id, titel) VALUES ($1, 'X')", [a]),
      ),
    ).rejects.toThrow(/row-level security/);
    expect(await inBereich(b, (c) => vorlagenLaden(c))).toEqual([]);
    await inBereich(a, (c) => vorlageLoeschen(c, id, red, null));
  });

  it('Freigabe je Gruppe mit Protokoll', async () => {
    await inBereich(a, (c) => gruppeHinweiseSetzen(c, treppe, true, red, null));
    expect((await alsPersonal((c) => hinweisOrte(c)))[0]!.gruppen.map((g) => g.name)).toEqual([
      'Foyer',
      'Treppenhaus',
    ]);
    await inBereich(a, (c) => gruppeHinweiseSetzen(c, treppe, false, red, null));
    const log = await db.owner.query("SELECT 1 FROM audit_log WHERE aktion = 'gruppe_hinweise'");
    expect(log.rowCount).toBe(2);
    // another area cannot switch it
    await expect(
      inBereich(b, (c) => gruppeHinweiseSetzen(c, foyer, false, red, null)),
    ).rejects.toThrow(InhaltFehler);
  });
});
