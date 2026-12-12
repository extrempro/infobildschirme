// Wayfinding (migration 0037): own collection per area with RLS, structure keeps symbol ids,
// switching by hand, rules and differences per screen, and the view in the manifest.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import { InhaltFehler } from '../../src/lib/server/inhalte.ts';
import { bestandLaden, manifestFuer, versionHinweis } from '../../src/lib/server/manifest/bauen.ts';
import {
  addRegel,
  angleichen,
  createWegweiser,
  deleteRegel,
  deleteWegweiser,
  getWegweiser,
  listWegweiser,
  schalten,
  setBildschirmWegweiser,
  setWegweiserAbschaltung,
  updateAufbau,
  type Aufbau,
} from '../../src/lib/server/wegweiser.ts';
import { createTestDb, type TestDb } from './setup.ts';

const red = { id: '00000000-0000-4000-8000-000000000007', anzeigename: '[Name Redaktion]' };
let db: TestDb;
let a: string;
let b: string;
let bildschirm1: string;
let bildschirm2: string;
let fremd: string;
const ctx = (bereiche: string[]): DbContext => ({ bereiche, voll: false, standorte: [] });
const inA = <T>(fn: Parameters<typeof withContext<T>>[2]) => withContext(db.appPool, ctx([a]), fn);
const voll = <T>(fn: Parameters<typeof withContext<T>>[2]) =>
  withContext(db.appPool, { bereiche: [a], voll: true, standorte: [] }, fn);
const inB = <T>(fn: Parameters<typeof withContext<T>>[2]) => withContext(db.appPool, ctx([b]), fn);

const aufbau = (ids: (string | null)[] = [null, null]): Aufbau => ({
  name: 'Foyer West',
  kopf_links: 'Ebene',
  kopf_rechts: null,
  ebenen: [
    {
      id: ids[0] ?? null,
      titel: 'Eingang',
      titel_en: 'Entrance',
      symbole: { links: ['garderobe'], mitte: [], rechts: ['wc', 'aufzug'] },
    },
    {
      id: ids[1] ?? null,
      titel: '1. Rang',
      titel_en: null,
      symbole: { links: ['bar'], mitte: ['information'], rechts: [] },
    },
  ],
});

beforeAll(async () => {
  db = await createTestDb();
  const r = await db.owner.query<{ id: string; kuerzel: string }>(
    "SELECT id, kuerzel FROM bereiche WHERE kuerzel IN ('oeffentlich', 'intern')",
  );
  a = r.rows.find((x) => x.kuerzel === 'oeffentlich')!.id;
  b = r.rows.find((x) => x.kuerzel === 'intern')!.id;
  const s = await db.owner.query<{ id: string }>(
    "INSERT INTO standorte (kuerzel, name) VALUES ('standort-a', 'Standort A') RETURNING id",
  );
  const neu = async (bereich: string, name: string) => {
    const g = await db.owner.query<{ id: string }>(
      'INSERT INTO gruppen (bereich_id, name) VALUES ($1, $2) RETURNING id',
      [bereich, `Gruppe ${name}`],
    );
    return (
      await db.owner.query<{ id: string }>(
        `INSERT INTO bildschirme (bereich_id, gruppe_id, standort_id, name, ausrichtung, drehung)
         VALUES ($1, $2, $3, $4, 'hoch', 90) RETURNING id`,
        [bereich, g.rows[0]!.id, s.rows[0]!.id, name],
      )
    ).rows[0]!.id;
  };
  bildschirm1 = await neu(a, 'Treppe 1');
  bildschirm2 = await neu(a, 'Treppe 2');
  fremd = await neu(b, 'Büro');
});

afterAll(async () => {
  await db?.drop();
});

describe('Wegweiser', () => {
  it('sieht und ändert nur der eigene Bereich', async () => {
    const w = await inA((c) => createWegweiser(c, a, 'Foyer', red, null));
    await inB((c) => createWegweiser(c, b, 'Intern', red, null));
    expect((await inA((c) => listWegweiser(c))).map((x) => x.name)).toEqual(['Foyer']);
    expect(await inB((c) => getWegweiser(c, w.id))).toBeNull();
    await expect(inB((c) => updateAufbau(c, w.id, aufbau(), red, null))).rejects.toThrow(
      InhaltFehler,
    );
    await expect(inB((c) => createWegweiser(c, a, 'Fremd', red, null))).rejects.toThrow();
    // a new wayfinding view starts with one level
    expect((await inA((c) => getWegweiser(c, w.id)))!.ebenen.map((e) => e.titel)).toEqual([
      'Eingang',
    ]);
  });

  it('Aufbau speichern behält Symbole mit ihren Schaltungen', async () => {
    const w = await inA((c) => createWegweiser(c, a, 'Treppenhaus', red, null));
    const erst = (await inA((c) => getWegweiser(c, w.id)))!;
    await inA((c) => updateAufbau(c, w.id, aufbau([erst.ebenen[0]!.id, null]), red, null));
    let g = (await inA((c) => getWegweiser(c, w.id)))!;
    expect(g.name).toBe('Foyer West');
    expect(g.ebenen.map((e) => [e.titel, e.symbole.map((s) => `${s.seite}:${s.art}`)])).toEqual([
      ['Eingang', ['links:garderobe', 'rechts:wc', 'rechts:aufzug']],
      ['1. Rang', ['links:bar', 'mitte:information']],
    ]);
    const wc = g.ebenen[0]!.symbole.find((s) => s.art === 'wc')!;
    await inA((c) => schalten(c, w.id, wc.id, 'aus', null, red, null));
    // swap levels and remove the lift: the WC keeps its id and its switching
    const neu = aufbau([g.ebenen[1]!.id, g.ebenen[0]!.id]);
    neu.ebenen = [
      { ...neu.ebenen[1]!, titel: '1. Rang', symbole: { links: ['bar'], mitte: [], rechts: [] } },
      { ...neu.ebenen[0]!, symbole: { links: ['garderobe'], mitte: [], rechts: ['wc'] } },
    ];
    neu.ebenen[0]!.id = g.ebenen[1]!.id;
    neu.ebenen[1]!.id = g.ebenen[0]!.id;
    await inA((c) => updateAufbau(c, w.id, neu, red, null));
    g = (await inA((c) => getWegweiser(c, w.id)))!;
    expect(g.ebenen.map((e) => e.titel)).toEqual(['1. Rang', 'Eingang']);
    const wcNeu = g.ebenen[1]!.symbole.find((s) => s.art === 'wc')!;
    expect(wcNeu.id).toBe(wc.id);
    expect(wcNeu.hand).toBe(false);
    expect(g.ebenen[1]!.symbole.some((s) => s.art === 'aufzug')).toBe(false);
  });

  it('Schalten, Zeitpläne und Abweichungen ergeben das Manifest', async () => {
    const w = await inA((c) => createWegweiser(c, a, 'Haupttreppe', red, null));
    const erst = (await inA((c) => getWegweiser(c, w.id)))!;
    await inA((c) => updateAufbau(c, w.id, aufbau([erst.ebenen[0]!.id, null]), red, null));
    const g = (await inA((c) => getWegweiser(c, w.id)))!;
    const sym = (art: string) => g.ebenen.flatMap((e) => e.symbole).find((s) => s.art === art)!;

    // screens only of the same area; a screen of another area is refused
    await expect(inB((c) => setBildschirmWegweiser(c, fremd, w.id, red, null))).rejects.toThrow(
      InhaltFehler,
    );
    // without the right „Verwaltung“ the screen is not changed
    await expect(
      inA((c) => setBildschirmWegweiser(c, bildschirm1, w.id, red, null)),
    ).rejects.toThrow(/nicht ändern/);
    await voll((c) => setBildschirmWegweiser(c, bildschirm1, w.id, red, null));
    await voll((c) => setBildschirmWegweiser(c, bildschirm2, w.id, red, null));

    await inA((c) => schalten(c, w.id, sym('garderobe').id, 'aus', null, red, null));
    await inA((c) =>
      addRegel(
        c,
        w.id,
        sym('bar').id,
        { art: 'zeit', tage: [6, 5, 5], von: '18:00', bis: '24:00' },
        red,
        null,
      ),
    );
    await expect(
      inA((c) =>
        addRegel(
          c,
          w.id,
          sym('bar').id,
          { art: 'zeit', tage: [1], von: '18:00', bis: '17:00' },
          red,
          null,
        ),
      ),
    ).rejects.toThrow(/nach dem Anfang/);
    await inA((c) =>
      addRegel(
        c,
        w.id,
        sym('information').id,
        { art: 'vorstellung', spielstaette: 'saal a', vorlauf_min: 60, nachlauf_min: 15 },
        red,
        null,
      ),
    );
    // only screen 2: the WC is off
    await inA((c) => schalten(c, w.id, sym('wc').id, 'aus', bildschirm2, red, null));
    await expect(
      inA((c) => schalten(c, w.id, sym('wc').id, 'aus', fremd, red, null)),
    ).rejects.toThrow(InhaltFehler);

    const p = await db.owner.query<{ id: string }>(
      `INSERT INTO spielplan_produktionen (schluessel, titel) VALUES (md5('wegweiser'), 'Produktion X')
       RETURNING id`,
    );
    await db.owner.query(
      `INSERT INTO spielplan_termine (auff_nr, produktion_id, beginn, ende, spielstaette) VALUES
         ('w1', $1, now() + interval '1 day', now() + interval '1 day 2 hours', 'Saal A'),
         ('w2', $1, now() + interval '2 days', NULL, 'Saal B'),
         ('w3', $1, now() - interval '20 hours', now() - interval '18 hours', 'Saal A')`,
      [p.rows[0]!.id],
    );

    const bestand = await bestandLaden(db.jobsPool);
    const fuer = (id: string, version = 'infobildschirme-agent/0.57.0') =>
      manifestFuer(
        { ...bestand.bildschirme.find((x) => x.id === id)!, player_version: version },
        bestand,
      );
    const m1 = fuer(bildschirm1).wegweiser!;
    const z = (m: typeof m1, art: string) =>
      m.ebenen.flatMap((e) => e.symbole).find((s) => s.art === art)!;
    expect(m1.kopf_links).toBe('Ebene');
    expect(m1.ebenen.map((e) => e.titel_en)).toEqual(['Entrance', null]);
    expect(z(m1, 'garderobe').zustand).toBe('aus');
    expect(z(m1, 'wc').zustand).toBe('an');
    expect(z(m1, 'bar')).toMatchObject({
      zustand: 'plan',
      regeln: [{ art: 'zeit', tage: [5, 6], von: '18:00', bis: '24:00' }],
    });
    // one window: Saal A tomorrow (case ignored), from 60 min before to 15 min after; the
    // past one is left out
    const info = z(m1, 'information');
    expect(info.zustand).toBe('plan');
    expect(info.regeln).toHaveLength(1);
    const f = info.regeln[0]!;
    expect(f.art).toBe('fenster');
    if (f.art === 'fenster') {
      expect(Date.parse(f.bis) - Date.parse(f.von)).toBe((60 + 120 + 15) * 60_000);
    }
    expect(z(fuer(bildschirm2).wegweiser!, 'wc').zustand).toBe('aus');
    // older players do not get the view
    expect(fuer(bildschirm1, 'infobildschirme-agent/0.56.0').wegweiser).toBeUndefined();
    const alt = {
      ...bestand.bildschirme.find((x) => x.id === bildschirm1)!,
      player_version: 'infobildschirme-agent/0.56.0',
    };
    expect(versionHinweis(alt, bestand, manifestFuer(alt, bestand))?.ab).toBe('0.57.0');

    // „Angleichen“ removes the differences of screen 2; „plan“ follows the rules again
    await inA((c) => angleichen(c, w.id, bildschirm2, red, null));
    await inA((c) => schalten(c, w.id, sym('garderobe').id, 'plan', null, red, null));
    const g2 = (await inA((c) => getWegweiser(c, w.id)))!;
    expect(g2.abweichungen).toEqual([]);
    expect(g2.bildschirme.map((x) => x.name)).toEqual(['Treppe 1', 'Treppe 2']);
    const regel = g2.ebenen.flatMap((e) => e.symbole).find((s) => s.art === 'bar')!.regeln[0]!;
    await inA((c) => deleteRegel(c, w.id, regel.id, red, null));

    // in use: not deletable
    await expect(inA((c) => deleteWegweiser(c, w.id, red, null))).rejects.toThrow(/Treppe 1/);
    await voll((c) => setBildschirmWegweiser(c, bildschirm1, null, red, null));
    await voll((c) => setBildschirmWegweiser(c, bildschirm2, null, red, null));
    await inA((c) => deleteWegweiser(c, w.id, red, null));
    expect(await inA((c) => getWegweiser(c, w.id))).toBeNull();

    const audit = await db.owner.query<{ aktion: string }>(
      "SELECT DISTINCT aktion FROM audit_log WHERE aktion LIKE 'wegweiser_%' ORDER BY aktion",
    );
    expect(audit.rows.map((r) => r.aktion)).toEqual([
      'wegweiser_angeglichen',
      'wegweiser_angelegt',
      'wegweiser_geaendert',
      'wegweiser_geloescht',
      'wegweiser_geschaltet',
      'wegweiser_gesetzt',
      'wegweiser_regel_angelegt',
      'wegweiser_regel_geloescht',
    ]);
  });
  it('Abschaltzeit: wie die Gruppe, eigene oder keine', async () => {
    const w = await inA((c) => createWegweiser(c, a, 'Nachtfoyer', red, null));
    await voll((c) => setBildschirmWegweiser(c, bildschirm1, w.id, red, null));
    await db.owner.query(
      `UPDATE gruppen SET abschalt_von = '22:00', abschalt_bis = '07:00'
        WHERE id = (SELECT gruppe_id FROM bildschirme WHERE id = $1)`,
      [bildschirm1],
    );
    const zeit = async (version = 'infobildschirme-agent/0.58.0') => {
      const bestand = await bestandLaden(db.jobsPool);
      const b = {
        ...bestand.bildschirme.find((x) => x.id === bildschirm1)!,
        player_version: version,
      };
      return manifestFuer(b, bestand).abschaltzeit;
    };
    expect(await zeit()).toMatchObject({ aus_ab: '22:00', an_um: '07:00' });
    await inA((c) => setWegweiserAbschaltung(c, w.id, { modus: 'keine' }, red, null));
    expect(await zeit()).toBeNull();
    await expect(
      inA((c) =>
        setWegweiserAbschaltung(
          c,
          w.id,
          {
            modus: 'eigen',
            aus_ab: '23:00',
            an_um: '23:00',
            wochenende: false,
            verlaengern: false,
          },
          red,
          null,
        ),
      ),
    ).rejects.toThrow(InhaltFehler);
    await inA((c) =>
      setWegweiserAbschaltung(
        c,
        w.id,
        { modus: 'eigen', aus_ab: '23:30', an_um: '06:00', wochenende: true, verlaengern: false },
        red,
        null,
      ),
    );
    expect(await zeit()).toEqual({ aus_ab: '23:30', an_um: '06:00', wochenende: true });
    // „Bei Vorstellungen an“ names its venues (from 0.73.0)
    const eigen = (spielstaetten: string[]) =>
      inA((c) =>
        setWegweiserAbschaltung(
          c,
          w.id,
          {
            modus: 'eigen',
            aus_ab: '23:30',
            an_um: '06:00',
            wochenende: false,
            verlaengern: true,
            spielstaetten,
          },
          red,
          null,
        ),
      );
    await expect(eigen([' '])).rejects.toThrow(/mindestens eine Spielstätte/);
    await eigen(['Spielstätte B', 'Spielstätte B']);
    expect(await zeit('infobildschirme-agent/0.73.0')).toEqual({
      aus_ab: '23:30',
      an_um: '06:00',
      wochenende: false,
      verlaengern: true,
      spielstaetten: ['Spielstätte B'],
    });
    expect((await inA((c) => getWegweiser(c, w.id)))!.abschalt_spielstaetten).toEqual([
      'Spielstätte B',
    ]);
    // older players without wayfinding view keep the group's time
    expect(await zeit('infobildschirme-agent/0.56.0')).toMatchObject({ aus_ab: '22:00' });
    expect((await inA((c) => getWegweiser(c, w.id)))!.abschalt_modus).toBe('eigen');
    // other areas cannot change it
    await expect(
      inB((c) => setWegweiserAbschaltung(c, w.id, { modus: 'keine' }, red, null)),
    ).rejects.toThrow(InhaltFehler);
    await voll((c) => setBildschirmWegweiser(c, bildschirm1, null, red, null));
  });
});
