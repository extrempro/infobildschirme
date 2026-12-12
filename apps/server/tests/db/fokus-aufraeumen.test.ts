// Single focus slides without dates (0.56.0): marked when the production has no upcoming
// performances or left the API, removed after the period; „show without dates“ stays.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import { addVorlage, createPlaylist, getPlaylist } from '../../src/lib/server/inhalte.ts';
import { fokusAufraeumen } from '../../src/lib/server/jobs/auftraege.ts';
import { createTestDb, type TestDb } from './setup.ts';

const red = { id: '00000000-0000-4000-8000-000000000002', anzeigename: '[Name Redaktion]' };
let db: TestDb;
let bereich: string;
const ctx = (): DbContext => ({ bereiche: [bereich], voll: false, standorte: [] });
const fokus = (produktion: string, leer: 'ueberspringen' | 'zeigen' = 'ueberspringen') => ({
  vorlage: 'fokus' as const,
  produktion,
  termine: 2,
  bild: true,
  besetzung: false,
  leer,
  titel: null,
  untertitel: null,
});

beforeAll(async () => {
  db = await createTestDb();
  bereich = (
    await db.owner.query<{ id: string }>("SELECT id FROM bereiche WHERE kuerzel = 'oeffentlich'")
  ).rows[0]!.id;
});

afterAll(async () => {
  await db?.drop();
});

describe('fokus_aufraeumen', () => {
  it('markiert, entfernt nach der Frist, schließt die Lücke und protokolliert', async () => {
    const p = await db.owner.query<{ id: string; titel: string }>(
      `INSERT INTO spielplan_produktionen (schluessel, titel)
       VALUES (md5('gespielt'), 'Produktion Gespielt'), (md5('kommt'), 'Produktion Kommt'),
              (md5('ankuendigung'), 'Produktion Ankündigung')
       RETURNING id, titel`,
    );
    const id = (t: string) => p.rows.find((r) => r.titel === t)!.id;
    await db.owner.query(
      `INSERT INTO spielplan_termine (auff_nr, produktion_id, beginn) VALUES ('K-1', $1, now() + interval '5 days')`,
      [id('Produktion Kommt')],
    );
    const pl = await withContext(db.appPool, ctx(), async (c) => {
      const l = await createPlaylist(
        c,
        { bereichId: bereich, name: 'Foyer', ausrichtung: 'beides' },
        red,
        null,
      );
      await addVorlage(c, l.id, fokus(id('Produktion Gespielt')), red, null);
      await addVorlage(c, l.id, fokus(id('Produktion Kommt')), red, null);
      await addVorlage(c, l.id, fokus(id('Produktion Ankündigung'), 'zeigen'), red, null);
      return l;
    });

    // first run: only the played one is marked, nothing removed
    expect(await fokusAufraeumen(db.jobsPool)).toBe(0);
    const markiert = await db.owner.query<{ produktion: string; seit: Date | null }>(
      `SELECT einstellungen ->> 'produktion' AS produktion, ohne_termine_seit AS seit FROM folien`,
    );
    expect(markiert.rows.filter((r) => r.seit !== null).map((r) => r.produktion)).toEqual([
      id('Produktion Gespielt'),
    ]);
    const d = await withContext(db.appPool, ctx(), (c) => getPlaylist(c, pl.id));
    expect(d!.folienliste[0]!.ohne_termine_seit).not.toBeNull();

    // after the period: removed, positions 0, 1, log entry
    await db.owner.query(
      "UPDATE folien SET ohne_termine_seit = now() - interval '15 days' WHERE ohne_termine_seit IS NOT NULL",
    );
    expect(await fokusAufraeumen(db.jobsPool)).toBe(1);
    const rest = await db.owner.query<{ produktion: string; position: number }>(
      `SELECT f.einstellungen ->> 'produktion' AS produktion, pf.position
         FROM playlist_folien pf JOIN folien f ON f.id = pf.folie_id
        WHERE pf.playlist_id = $1 ORDER BY pf.position`,
      [pl.id],
    );
    expect(rest.rows).toEqual([
      { produktion: id('Produktion Kommt'), position: 0 },
      { produktion: id('Produktion Ankündigung'), position: 1 },
    ]);
    const log = await db.owner.query<{ aktion: string; details: { produktion: string } }>(
      "SELECT aktion, details FROM audit_log WHERE aktion = 'fokus_folie_aufgeraeumt'",
    );
    expect(log.rows.map((r) => r.details.produktion)).toEqual(['Produktion Gespielt']);

    // dates come back: the mark goes away
    await db.owner.query(
      "UPDATE folien SET ohne_termine_seit = now() WHERE einstellungen ->> 'produktion' = $1",
      [id('Produktion Kommt')],
    );
    await fokusAufraeumen(db.jobsPool);
    const z = await db.owner.query('SELECT 1 FROM folien WHERE ohne_termine_seit IS NOT NULL');
    expect(z.rowCount).toBe(0);
  });
});
