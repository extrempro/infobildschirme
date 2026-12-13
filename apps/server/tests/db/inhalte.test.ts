// Contents (migration 0004): Row Level Security per area, area guard rails, rights of the
// worker and gateway roles, and the rules of slides and schedule entries.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import {
  addFolie,
  addVorlage,
  createEintrag,
  createMedium,
  createPlaylist,
  deleteMedium,
  deletePlaylist,
  getPlaylist,
  InhaltFehler,
  listMedien,
  listPlaylists,
  folienOrdnen,
  FolienFehler,
  folienVerschieben,
  moveFolie,
  removeFolie,
  setAbschaltzeit,
  setDauer,
  updateVorlage,
  vorhandenesMedium,
} from '../../src/lib/server/inhalte.ts';
import { bestandLaden, manifestFuer } from '../../src/lib/server/manifest/bauen.ts';
import { manifestPruefen } from '@infobildschirme/manifest';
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
let sha = 0;

async function medium(bereich: string, name: string, art: 'bild' | 'video' = 'bild') {
  sha += 1;
  return withContext(db.appPool, ctx([bereich]), (c) =>
    createMedium(
      c,
      {
        bereichId: bereich,
        name,
        art,
        datei: { sha256: sha.toString(16).padStart(64, '0'), mime: 'image/png', groesse: 10 },
      },
      red,
      null,
    ),
  );
}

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

describe('Inhalte je Bereich (RLS)', () => {
  it('Medien und Playlists sieht nur der eigene Bereich', async () => {
    await medium(bereichA, 'Plakat A');
    await medium(bereichB, 'Plakat B');
    await inA((c) =>
      createPlaylist(c, { bereichId: bereichA, name: 'Liste A', ausrichtung: 'beides' }, red, null),
    );
    const a = await inA(async (c) => ({ m: await listMedien(c), p: await listPlaylists(c) }));
    expect(a.m.map((m) => m.name)).toEqual(['Plakat A']);
    expect(a.p.map((p) => p.name)).toEqual(['Liste A']);
    const leer = await withContext(db.appPool, ctx([]), async (c) => ({
      m: await listMedien(c),
      p: await listPlaylists(c),
    }));
    expect(leer).toEqual({ m: [], p: [] });
  });

  it('in einem fremden Bereich lässt sich nichts anlegen', async () => {
    await expect(
      inA((c) =>
        createPlaylist(c, { bereichId: bereichB, name: 'Fremd', ausrichtung: 'quer' }, red, null),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it('ein Medium aus Bereich B kommt nicht in eine Playlist aus Bereich A', async () => {
    const b = await medium(bereichB, 'Nur B');
    const p = await inA((c) =>
      createPlaylist(
        c,
        { bereichId: bereichA, name: 'Gemischt', ausrichtung: 'beides' },
        red,
        null,
      ),
    );
    // Not visible in area A: the medium does not exist from there.
    await expect(inA((c) => addFolie(c, p.id, b.id, red, null))).rejects.toThrow(InhaltFehler);
    // Even with both areas in context the composite foreign key refuses it.
    await expect(
      withContext(db.appPool, ctx([bereichA, bereichB]), (c) => addFolie(c, p.id, b.id, red, null)),
    ).rejects.toThrow(/anderen Bereich/);
  });

  it('eine Playlist aus Bereich A lässt sich keiner Gruppe aus Bereich B zuweisen', async () => {
    const p = await inA((c) =>
      createPlaylist(c, { bereichId: bereichA, name: 'Nur A', ausrichtung: 'beides' }, red, null),
    );
    await expect(
      withContext(db.appPool, ctx([bereichA, bereichB]), (c) =>
        createEintrag(
          c,
          { gruppeId: gruppeB, playlistId: p.id, von: '07:00', bis: '22:00' },
          red,
          null,
        ),
      ),
    ).rejects.toThrow(/anderen Bereich/);
  });
});

describe('Dubletten (Spec 7.1)', () => {
  it('findet dieselbe Datei nur im eigenen, sichtbaren Bereich', async () => {
    const m = await medium(bereichA, 'Dublette A');
    const datei = sha.toString(16).padStart(64, '0');
    expect(await inA((c) => vorhandenesMedium(c, bereichA, datei))).toEqual({
      id: m.id,
      name: 'Dublette A',
    });
    // another area: no duplicate there, and not visible from there
    expect(
      await withContext(db.appPool, ctx([bereichB]), (c) => vorhandenesMedium(c, bereichB, datei)),
    ).toBeNull();
    expect(
      await withContext(db.appPool, ctx([bereichB]), (c) => vorhandenesMedium(c, bereichA, datei)),
    ).toBeNull();
  });
});

describe('Folien', () => {
  it('Reihenfolge mit Pfeilen, Dauer nur für Bilder, Lücken schließen sich', async () => {
    const [x, y, z] = [
      await medium(bereichA, 'X'),
      await medium(bereichA, 'Y'),
      await medium(bereichA, 'Z', 'video'),
    ];
    const p = await inA((c) =>
      createPlaylist(
        c,
        { bereichId: bereichA, name: 'Reihenfolge', ausrichtung: 'beides' },
        red,
        null,
      ),
    );
    for (const m of [x, y, z]) await inA((c) => addFolie(c, p.id, m.id, red, null));
    const namen = async () =>
      (await inA((c) => getPlaylist(c, p.id)))!.folienliste.map((f) => [f.medium, f.position]);
    expect(await namen()).toEqual([
      ['X', 0],
      ['Y', 1],
      ['Z', 2],
    ]);

    const folien = (await inA((c) => getPlaylist(c, p.id)))!.folienliste;
    await inA((c) => moveFolie(c, p.id, folien[2]!.id, 'hoch'));
    expect(await namen()).toEqual([
      ['X', 0],
      ['Z', 1],
      ['Y', 2],
    ]);
    await inA((c) => moveFolie(c, p.id, folien[0]!.id, 'hoch')); // already first: unchanged
    expect(await namen()).toEqual([
      ['X', 0],
      ['Z', 1],
      ['Y', 2],
    ]);

    await inA((c) => setDauer(c, p.id, folien[0]!.id, 20));
    await expect(inA((c) => setDauer(c, p.id, folien[0]!.id, 2))).rejects.toThrow(
      /zwischen 3 und 600/,
    );
    await expect(inA((c) => setDauer(c, p.id, folien[2]!.id, 20))).rejects.toThrow(
      /nur bei Bildern und Vorlagen/,
    );

    await inA((c) => removeFolie(c, p.id, folien[0]!.id, red, null));
    expect(await namen()).toEqual([
      ['Z', 0],
      ['Y', 1],
    ]);
  });

  it('ein verwendetes Medium lässt sich nicht löschen', async () => {
    const m = await medium(bereichA, 'Verwendet');
    const p = await inA((c) =>
      createPlaylist(
        c,
        { bereichId: bereichA, name: 'Mit Medium', ausrichtung: 'beides' },
        red,
        null,
      ),
    );
    await inA((c) => addFolie(c, p.id, m.id, red, null));
    await expect(inA((c) => deleteMedium(c, m.id, red, null))).rejects.toThrow(/„Mit Medium“/);
    await inA((c) => deletePlaylist(c, p.id, red, null));
    await inA((c) => deleteMedium(c, m.id, red, null));
  });

  it('gleicher Name je Bereich nur einmal', async () => {
    await inA((c) =>
      createPlaylist(c, { bereichId: bereichA, name: 'Doppelt', ausrichtung: 'beides' }, red, null),
    );
    await expect(
      inA((c) =>
        createPlaylist(
          c,
          { bereichId: bereichA, name: 'Doppelt', ausrichtung: 'beides' },
          red,
          null,
        ),
      ),
    ).rejects.toThrow(/gibt es in diesem Bereich schon/);
  });
});

describe('Zeitplan', () => {
  it('lehnt Überschneidungen ab und warnt vor der Abschaltzeit', async () => {
    const p = await inA((c) =>
      createPlaylist(c, { bereichId: bereichA, name: 'Tag', ausrichtung: 'beides' }, red, null),
    );
    await inA((c) =>
      setAbschaltzeit(
        c,
        gruppeA,
        { aus_ab: '23:00', an_um: '06:00', wochenende: false },
        red,
        null,
      ),
    );
    const e = await inA((c) =>
      createEintrag(
        c,
        { gruppeId: gruppeA, playlistId: p.id, von: '07:00', bis: '22:00' },
        red,
        null,
      ),
    );
    expect(e.warnung).toBeNull();
    await expect(
      inA((c) =>
        createEintrag(
          c,
          { gruppeId: gruppeA, playlistId: p.id, von: '21:00', bis: '23:00' },
          red,
          null,
        ),
      ),
    ).rejects.toThrow(/Überschneidet sich mit „Tag“ \(täglich 07:00–22:00\)/);
    const nacht = await inA((c) =>
      createEintrag(
        c,
        { gruppeId: gruppeA, playlistId: p.id, von: '22:00', bis: '00:30' },
        red,
        null,
      ),
    );
    expect(nacht.warnung).toMatch(/Abschaltzeit/);
    // The playlist cannot be deleted while it is scheduled.
    await expect(inA((c) => deletePlaylist(c, p.id, red, null))).rejects.toThrow(/Beende zuerst/);
  });

  it('Abschaltzeit mit gleicher Uhrzeit wird abgelehnt', async () => {
    await expect(
      inA((c) =>
        setAbschaltzeit(
          c,
          gruppeA,
          { aus_ab: '06:00', an_um: '06:00', wochenende: false },
          red,
          null,
        ),
      ),
    ).rejects.toThrow(/unterscheiden/);
  });
});

describe('Rechte der Rollen', () => {
  it('der Worker ändert an Medien nur Status und Meldung', async () => {
    const m = await medium(bereichA, 'Worker');
    await db.jobsPool.query("UPDATE medien SET status = 'fertig' WHERE id = $1", [m.id]);
    await expect(
      db.jobsPool.query("UPDATE medien SET name = 'x' WHERE id = $1", [m.id]),
    ).rejects.toThrow(/permission denied/);
    await expect(db.jobsPool.query('DELETE FROM playlists')).rejects.toThrow(/permission denied/);
  });

  it('die Anwendung schreibt keine Manifeste, das Gateway liest nur über seine Funktion', async () => {
    await expect(
      withContext(db.appPool, { bereiche: [bereichA], voll: true }, (c) =>
        c.query('DELETE FROM manifeste'),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(db.gatewayPool.query('SELECT * FROM manifeste')).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      db.gatewayPool.query(
        "SELECT * FROM gateway_manifest('00000000-0000-4000-8000-000000000000')",
      ),
    ).resolves.toMatchObject({ rowCount: 0 });
  });
});

describe('Vorlagen-Folien', () => {
  it('Fokus und Monat: anlegen, ändern, Hinweise, Dauer, Manifest mit Schnappschuss', async () => {
    const prod = await db.owner.query<{ id: string }>(
      `INSERT INTO spielplan_produktionen (schluessel, titel, untertitel, leitung)
       VALUES (md5('vorlage-x'), 'Produktion X', 'Oper', '[{"rolle":"Inszenierung","namen":["[Name]"]}]')
       RETURNING id`,
    );
    const x = prod.rows[0]!.id;
    await db.owner.query(
      `INSERT INTO spielplan_termine (auff_nr, produktion_id, beginn, spielstaette, kartenstatus)
       VALUES ('v1', $1, now() + interval '2 days', 'Großes Haus', 'Ausverkauft'),
              ('v2', $1, now() + interval '3 days', 'Großes Haus', 'Tickets')`,
      [x],
    );
    const p = await inA((c) =>
      createPlaylist(
        c,
        { bereichId: bereichA, name: 'Mit Vorlagen', ausrichtung: 'beides' },
        red,
        null,
      ),
    );
    const fokus = {
      vorlage: 'fokus' as const,
      produktion: x,
      termine: 2,
      bild: true,
      besetzung: true,
      leer: 'ueberspringen' as const,
      titel: null,
      untertitel: null,
    };
    const f = await inA((c) => addVorlage(c, p.id, fokus, red, null));
    await inA((c) => addVorlage(c, p.id, { vorlage: 'monat', leer: 'hinweis' }, red, null));
    // unknown production is refused
    await expect(
      inA((c) =>
        addVorlage(
          c,
          p.id,
          { ...fokus, produktion: '00000000-0000-4000-8000-000000000999' },
          red,
          null,
        ),
      ),
    ).rejects.toThrow(InhaltFehler);

    let liste = (await inA((c) => getPlaylist(c, p.id)))!.folienliste;
    expect(liste.map((z) => [z.art, z.vorlage, z.produktion, z.produktion_termine])).toEqual([
      ['vorlage', 'fokus', 'Produktion X', 2],
      ['vorlage', 'monat', null, 0],
    ]);
    expect(liste[0]!.produktion_bild).toBe(false);
    await inA((c) => setDauer(c, p.id, f.id, 15));
    await inA((c) => updateVorlage(c, p.id, f.id, { ...fokus, titel: 'Eigener Titel' }, red, null));
    liste = (await inA((c) => getPlaylist(c, p.id)))!.folienliste;
    expect(liste[0]!.einstellungen).toMatchObject({ titel: 'Eigener Titel', termine: 2 });
    expect(liste[0]!.dauer_ms).toBe(15_000);
    // the kind of template cannot change
    await expect(
      inA((c) => updateVorlage(c, p.id, f.id, { vorlage: 'monat', leer: 'hinweis' }, red, null)),
    ).rejects.toThrow(/gibt es nicht mehr/);

    // Area B sees neither the slides nor can change them.
    const fremd = await withContext(db.appPool, ctx([bereichB]), (c) => getPlaylist(c, p.id));
    expect(fremd).toBeNull();

    // Manifest of a screen in a group
    const g = await db.owner.query<{ id: string }>(
      `INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Vorlagen') RETURNING id`,
      [bereichA],
    );
    const gruppe = g.rows[0]!.id;
    await inA((c) =>
      createEintrag(
        c,
        {
          gruppeId: gruppe,
          playlistId: p.id,
          tage: [1, 2, 3, 4, 5, 6, 7],
          von: '00:00',
          bis: '24:00',
        },
        red,
        null,
      ),
    );
    const ort = await db.owner.query<{ id: string }>(
      "INSERT INTO standorte (kuerzel, name) VALUES ('standort-v', 'Standort V') RETURNING id",
    );
    const b = await db.owner.query<{ id: string }>(
      `INSERT INTO bildschirme (bereich_id, gruppe_id, standort_id, name, ausrichtung, aufloesung)
       VALUES ($1, $2, $3, 'Vorlagen-Test', 'quer', '1920x1080') RETURNING id`,
      [bereichA, gruppe, ort.rows[0]!.id],
    );
    const bestand = await bestandLaden(db.jobsPool);
    const zeile = bestand.bildschirme.find((z) => z.id === b.rows[0]!.id)!;
    zeile.player_version = 'infobildschirme-agent/0.12.0';
    const m = manifestPruefen(manifestFuer(zeile, bestand));
    // the month needs a newer player and is left out
    expect(m.playlists[0]!.folien.map((z) => (z.art === 'vorlage' ? z.vorlage : z.art))).toEqual([
      'fokus',
    ]);
    expect(m.playlists[0]!.folien[0]).toMatchObject({ titel: 'Eigener Titel', dauer_ms: 15_000 });
    // all dates of the focus production (no venue chosen = all, from 0.73.0)
    expect(m.spielplan!.termine.map((t) => [t.id, t.kartenstatus])).toEqual([
      ['v1', 'Ausverkauft'],
      ['v2', null],
    ]);
    expect(m.spielplan!.produktionen.map((z) => [z.titel, z.bild])).toEqual([
      ['Produktion X', null],
    ]);
  });

  it('die Datenbank lässt keine Vorlage mit Medium und kein Medium ohne Medium zu', async () => {
    await expect(
      db.owner.query("INSERT INTO folien (bereich_id, art, dauer_ms) VALUES ($1, 'bild', 1000)", [
        bereichA,
      ]),
    ).rejects.toThrow(/folien_vorlage_medium_check/);
    await expect(
      db.owner.query(
        "INSERT INTO folien (bereich_id, art, vorlage, dauer_ms) VALUES ($1, 'vorlage', 'woche', 1000)",
        [bereichA],
      ),
    ).rejects.toThrow(/vorlage_check/);
  });

  it('Spielplan-Bilder schreibt nur der Worker', async () => {
    await expect(
      db.appPool.query(
        "INSERT INTO spielplan_bilder (produktion_id, url, status) SELECT id, 'https://example.com/a.jpg', 'fehler' FROM spielplan_produktionen LIMIT 1",
      ),
    ).rejects.toThrow(/permission denied/);
    await db.jobsPool.query(
      "INSERT INTO spielplan_bilder (produktion_id, url, status, fehler) SELECT id, 'https://example.com/a.jpg', 'fehler', 'Test' FROM spielplan_produktionen LIMIT 1",
    );
    const r = await db.appPool.query('SELECT count(*)::int AS n FROM spielplan_bilder');
    expect(r.rows[0].n).toBe(1);
  });

  it('Reihenfolge und Dauer in einem Schritt; Einfügen an einer Stelle (0.91.0)', async () => {
    const p = await inA((c) =>
      createPlaylist(c, { bereichId: bereichA, name: 'Ordnen', ausrichtung: 'beides' }, red, null),
    );
    const [x, y, z] = [
      await medium(bereichA, 'OX'),
      await medium(bereichA, 'OY'),
      await medium(bereichA, 'OZ'),
    ];
    const ids: string[] = [];
    for (const m of [x, y, z]) ids.push((await inA((c) => addFolie(c, p.id, m.id, red, null))).id);
    const stand = async () =>
      (await inA((c) => getPlaylist(c, p.id)))!.folienliste.map((f) => [f.medium, f.dauer_ms]);

    const r = await inA((c) =>
      folienOrdnen(c, p.id, [ids[2]!, ids[0]!, ids[1]!], new Map([[ids[0]!, 15]]), red, null),
    );
    expect(r.geaendert).toBe(2);
    expect(await stand()).toEqual([
      ['OZ', 10_000],
      ['OX', 15_000],
      ['OY', 10_000],
    ]);
    // nothing changed: nothing written
    expect(
      (await inA((c) => folienOrdnen(c, p.id, [ids[2]!, ids[0]!, ids[1]!], new Map(), red, null)))
        .geaendert,
    ).toBe(0);
    // a list that does not match (missing slide, foreign id) is refused
    await expect(
      inA((c) => folienOrdnen(c, p.id, [ids[0]!, ids[1]!], new Map(), red, null)),
    ).rejects.toThrow(/inzwischen geändert/);
    // an invalid duration names its slide
    const fehler = await inA((c) =>
      folienOrdnen(c, p.id, [ids[0]!, ids[1]!, ids[2]!], new Map([[ids[1]!, 1]]), red, null),
    ).catch((e: unknown) => e);
    expect(fehler).toBeInstanceOf(FolienFehler);
    expect((fehler as FolienFehler).folie).toBe(ids[1]);
    expect((await stand()).map((s) => s[0])).toEqual(['OZ', 'OX', 'OY']);

    // just added slides go to the chosen place
    const neu = (await inA((c) => addFolie(c, p.id, x.id, red, null))).id;
    await inA((c) => folienVerschieben(c, p.id, [neu], 1));
    expect((await stand()).map((s) => s[0])).toEqual(['OZ', 'OX', 'OX', 'OY']);
    const pos = (await inA((c) => getPlaylist(c, p.id)))!.folienliste.map((f) => [
      f.id,
      f.position,
    ]);
    expect(pos[1]).toEqual([neu, 1]);
    const audit = await db.owner.query<{ aktion: string }>(
      "SELECT aktion FROM audit_log WHERE aktion = 'folien_geordnet'",
    );
    expect(audit.rowCount).toBe(1);
  });
});
