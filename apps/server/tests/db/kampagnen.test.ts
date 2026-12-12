// Campaigns (spec 7.5): drafts per area, the steps, publishing, ending by hand and by the job.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import {
  beendenVonHand,
  einblendungSpeichern,
  entwurfLoeschen,
  getKampagne,
  grunddatenSpeichern,
  kampagneAnlegen,
  kampagnenBeenden,
  kampagnePruefen,
  listKampagnen,
  materialSpeichern,
  pruefDaten,
  veroeffentlichen,
  verteilungSpeichern,
  verteilungsstand,
} from '../../src/lib/server/kampagnen.ts';
import { ortsTag } from '@infobildschirme/manifest';
import { kampagnenLaden } from '../../src/lib/server/manifest/bauen.ts';
import { createTestDb, type TestDb } from './setup.ts';

const red = { id: '00000000-0000-4000-8000-000000000002', anzeigename: '[Name Redaktion]' };
let db: TestDb;
let oeffentlich: string;
let intern: string;
let gruppe: string;
let gruppeIntern: string;
let produktion: string;
let ohneTermine: string;
let bild: string;
let videoQuer: string;
let videoHoch: string;

const im = <T>(bereich: string, fn: Parameters<typeof withContext<T>>[2]) =>
  withContext(db.appPool, { bereiche: [bereich], voll: false, standorte: [] } as DbContext, fn);
const inOe = <T>(fn: Parameters<typeof withContext<T>>[2]) => im(oeffentlich, fn);

const heute = () => new Date().toISOString().slice(0, 10);
const inTagen = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

async function medium(art: 'bild' | 'video', varianten: string[], nr: number): Promise<string> {
  const sha = String(nr).padStart(64, '0');
  await db.owner.query(
    'INSERT INTO dateien (sha256, mime, groesse) VALUES ($1, $2, 100) ON CONFLICT DO NOTHING',
    [sha, art === 'bild' ? 'image/jpeg' : 'video/mp4'],
  );
  const m = await db.owner.query<{ id: string }>(
    `INSERT INTO medien (bereich_id, name, art, original, status)
     VALUES ($1, $2, $3, $4, 'fertig') RETURNING id`,
    [oeffentlich, `Medium ${nr}`, art, sha],
  );
  for (const v of varianten) {
    await db.owner.query(
      'INSERT INTO medien_varianten (medium_id, art, sha256) VALUES ($1, $2, $3)',
      [m.rows[0]!.id, v, sha],
    );
  }
  return m.rows[0]!.id;
}

async function fertigeKampagne(): Promise<string> {
  const { id } = await inOe((c) =>
    kampagneAnlegen(c, oeffentlich, { produktion, start: heute(), ende: null }, red, null),
  );
  await inOe((c) =>
    materialSpeichern(
      c,
      id,
      { quer: bild, hochformat: 'ausschnitt', hoch: null, rechte: inTagen(60) },
      red,
      null,
    ),
  );
  await inOe((c) =>
    verteilungSpeichern(
      c,
      id,
      { gruppen: [gruppe], haeufigkeit: 3, tageszeit: 'ganztags' },
      red,
      null,
    ),
  );
  return id;
}

beforeAll(async () => {
  db = await createTestDb();
  const b = await db.owner.query<{ id: string; kuerzel: string }>(
    'SELECT id, kuerzel FROM bereiche',
  );
  oeffentlich = b.rows.find((x) => x.kuerzel === 'oeffentlich')!.id;
  intern = b.rows.find((x) => x.kuerzel === 'intern')!.id;
  const g = await db.owner.query<{ id: string; bereich_id: string }>(
    `INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Gruppe A'), ($2, 'Gruppe B')
     RETURNING id, bereich_id`,
    [oeffentlich, intern],
  );
  gruppe = g.rows.find((r) => r.bereich_id === oeffentlich)!.id;
  gruppeIntern = g.rows.find((r) => r.bereich_id === intern)!.id;
  const s = await db.owner.query<{ id: string }>(
    "INSERT INTO standorte (kuerzel, name) VALUES ('standort-a', 'Standort A') RETURNING id",
  );
  await db.owner.query(
    `INSERT INTO bildschirme (bereich_id, gruppe_id, standort_id, name, ausrichtung, drehung)
     VALUES ($1, $2, $3, 'Bildschirm hoch', 'hoch', 90)`,
    [oeffentlich, gruppe, s.rows[0]!.id],
  );
  const p = await db.owner.query<{ id: string; titel: string }>(
    `INSERT INTO spielplan_produktionen (schluessel, titel) VALUES
       (md5('kampagne-x'), 'Produktion X'), (md5('kampagne-y'), 'Produktion Y')
     RETURNING id, titel`,
  );
  produktion = p.rows.find((r) => r.titel === 'Produktion X')!.id;
  ohneTermine = p.rows.find((r) => r.titel === 'Produktion Y')!.id;
  await db.owner.query(
    `INSERT INTO spielplan_termine (auff_nr, produktion_id, beginn, spielstaette)
     VALUES ('k1', $1, now() + interval '3 days', 'Spielstätte A'),
            ('k2', $1, now() + interval '10 days', 'Spielstätte A')`,
    [produktion],
  );
  bild = await medium('bild', ['quer', 'hoch'], 1);
  videoQuer = await medium('video', ['quer'], 2);
  videoHoch = await medium('video', ['hoch'], 3);
});

afterAll(async () => {
  await db?.drop();
});

describe('Kampagnen', () => {
  it('legt einen Entwurf an, nur im eigenen Bereich sichtbar', async () => {
    const { id } = await inOe((c) =>
      kampagneAnlegen(c, oeffentlich, { produktion, start: heute(), ende: null }, red, null),
    );
    const k = await inOe((c) => getKampagne(c, id));
    expect(k).toMatchObject({
      status: 'entwurf',
      produktion: 'Produktion X',
      termine: 2,
      hochformat: 'ausschnitt',
      einblendung: 'termine',
    });
    expect(await im(intern, (c) => getKampagne(c, id))).toBeNull();
    expect((await im(intern, (c) => listKampagnen(c))).length).toBe(0);
    // another area cannot write into it
    await expect(
      im(intern, (c) =>
        c.query('INSERT INTO kampagnen (bereich_id, produktion_id, start) VALUES ($1, $2, $3)', [
          oeffentlich,
          produktion,
          heute(),
        ]),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it('gibt es nur in Bereichen mit der Funktion Kampagnen', async () => {
    await expect(
      im(intern, (c) =>
        kampagneAnlegen(c, intern, { produktion, start: heute(), ende: null }, red, null),
      ),
    ).rejects.toThrow(/gibt es Kampagnen nicht/);
  });

  it('prüft die Formate: Hochformat-Video nicht als Querformat und umgekehrt', async () => {
    const { id } = await inOe((c) =>
      kampagneAnlegen(c, oeffentlich, { produktion, start: heute(), ende: null }, red, null),
    );
    await expect(
      inOe((c) =>
        materialSpeichern(
          c,
          id,
          { quer: videoHoch, hochformat: 'keins', hoch: null, rechte: inTagen(30) },
          red,
          null,
        ),
      ),
    ).rejects.toThrow(/im Hochformat/);
    await expect(
      inOe((c) =>
        materialSpeichern(
          c,
          id,
          { quer: videoQuer, hochformat: 'datei', hoch: videoQuer, rechte: inTagen(30) },
          red,
          null,
        ),
      ),
    ).rejects.toThrow(/im Querformat/);
    await inOe((c) =>
      materialSpeichern(
        c,
        id,
        { quer: videoQuer, hochformat: 'datei', hoch: videoHoch, rechte: inTagen(30) },
        red,
        null,
      ),
    );
    expect(await inOe((c) => getKampagne(c, id))).toMatchObject({
      quer_medium_id: videoQuer,
      hoch_medium_id: videoHoch,
      hochformat: 'datei',
    });
  });

  it('„Ausschnitt“ aus einem Video lässt den Worker das Hochformat rechnen', async () => {
    const { id } = await inOe((c) =>
      kampagneAnlegen(c, oeffentlich, { produktion, start: heute(), ende: null }, red, null),
    );
    await inOe((c) =>
      materialSpeichern(
        c,
        id,
        { quer: videoQuer, hochformat: 'ausschnitt', hoch: null, rechte: inTagen(30) },
        red,
        null,
      ),
    );
    const m = await db.owner.query<{ hoch_ausschnitt: boolean; status: string }>(
      'SELECT hoch_ausschnitt, status FROM medien WHERE id = $1',
      [videoQuer],
    );
    expect(m.rows[0]).toEqual({ hoch_ausschnitt: true, status: 'neu' });
    await db.owner.query("UPDATE medien SET status = 'fertig' WHERE id = $1", [videoQuer]);
  });

  it('nimmt nur Gruppen des eigenen Bereichs', async () => {
    const { id } = await inOe((c) =>
      kampagneAnlegen(c, oeffentlich, { produktion, start: heute(), ende: null }, red, null),
    );
    await expect(
      inOe((c) =>
        verteilungSpeichern(
          c,
          id,
          { gruppen: [gruppeIntern], haeufigkeit: 2, tageszeit: 'ab16' },
          red,
          null,
        ),
      ),
    ).rejects.toThrow(/Gruppen dieses Bereichs/);
  });

  it('meldet Fehlendes und sperrt das Veröffentlichen', async () => {
    const { id } = await inOe((c) =>
      kampagneAnlegen(
        c,
        oeffentlich,
        { produktion: ohneTermine, start: heute(), ende: null },
        red,
        null,
      ),
    );
    const h = await inOe(async (c) => {
      const k = (await getKampagne(c, id))!;
      return kampagnePruefen(k, await pruefDaten(c, k));
    });
    const fehler = h.filter((x) => x.schwere === 'fehler').map((x) => x.text);
    expect(fehler).toEqual([
      'Die Produktion hat keine kommenden Vorstellungen.',
      'Das Querformat fehlt.',
      '„Rechte bis“ fehlt.',
      'Wähle mindestens eine Gruppe.',
    ]);
    await expect(inOe((c) => veroeffentlichen(c, id, 'sofort', red, null))).rejects.toThrow(
      /Noch nicht vollständig/,
    );
  });

  it('warnt bei „nicht zeigen“ mit den Bildschirmen im Hochformat', async () => {
    const id = await fertigeKampagne();
    await inOe((c) =>
      materialSpeichern(
        c,
        id,
        { quer: bild, hochformat: 'keins', hoch: null, rechte: inTagen(5) },
        red,
        null,
      ),
    );
    const h = await inOe(async (c) => {
      const k = (await getKampagne(c, id))!;
      return kampagnePruefen(k, await pruefDaten(c, k));
    });
    expect(h.filter((x) => x.schwere === 'fehler')).toEqual([]);
    expect(h.map((x) => x.text)).toContain(
      'Im Hochformat nicht gezeigt – betrifft den Bildschirm: Bildschirm hoch.',
    );
    // rights end on day 5, the last performance is on day 10
    expect(h.some((x) => x.schwere === 'info' && x.text.startsWith('Endet am Rechte-Ende'))).toBe(
      true,
    );
  });

  it('veröffentlicht sofort oder nachts, protokolliert Änderungen, beendet von Hand', async () => {
    const id = await fertigeKampagne();
    const jetzt = new Date();
    await inOe((c) => veroeffentlichen(c, id, 'nacht', red, null, jetzt));
    let k = (await inOe((c) => getKampagne(c, id)))!;
    expect(k.status).toBe('veroeffentlicht');
    expect(k.aktiv_ab!.getTime()).toBeGreaterThan(jetzt.getTime());
    await inOe((c) =>
      einblendungSpeichern(
        c,
        id,
        { einblendung: 'text', text: 'Tickets an der Kasse', kartenstatus: false },
        red,
        null,
      ),
    );
    await expect(inOe((c) => entwurfLoeschen(c, id, red, null))).rejects.toThrow(/Nur Entwürfe/);
    await inOe((c) => beendenVonHand(c, id, red, null));
    k = (await inOe((c) => getKampagne(c, id)))!;
    expect(k).toMatchObject({ status: 'beendet', beendet_grund: 'hand' });
    await expect(
      inOe((c) =>
        grunddatenSpeichern(c, id, { produktion, start: heute(), ende: null }, red, null),
      ),
    ).rejects.toThrow(/beendet/);
    const a = await db.owner.query<{ aktion: string }>(
      `SELECT aktion FROM audit_log WHERE modul = 'kampagnen' AND objekt = $1 ORDER BY zeit, aktion`,
      [`K-${String(k.nummer).padStart(2, '0')}`],
    );
    expect(a.rows.map((r) => r.aktion)).toEqual([
      'angelegt',
      'veroeffentlicht',
      'geaendert',
      'beendet',
    ]);
  });

  it('löscht Entwürfe', async () => {
    const { id } = await inOe((c) =>
      kampagneAnlegen(c, oeffentlich, { produktion, start: heute(), ende: null }, red, null),
    );
    await inOe((c) => entwurfLoeschen(c, id, red, null));
    expect(await inOe((c) => getKampagne(c, id))).toBeNull();
  });

  it('der Worker beendet nach dem Rechte-Ende und protokolliert ohne Person', async () => {
    const id = await fertigeKampagne();
    await inOe((c) => veroeffentlichen(c, id, 'sofort', red, null));
    // rights already over (set directly; the check would refuse it)
    await db.owner.query('UPDATE kampagnen SET rechte_bis = current_date - 1 WHERE id = $1', [id]);
    const n = await kampagnenBeenden(db.jobsPool);
    expect(n).toBeGreaterThanOrEqual(1);
    const k = (await inOe((c) => getKampagne(c, id)))!;
    expect(k).toMatchObject({ status: 'beendet', beendet_grund: 'rechte' });
    const a = await db.owner.query<{ benutzer_id: string | null }>(
      `SELECT benutzer_id FROM audit_log
        WHERE modul = 'kampagnen' AND aktion = 'beendet' AND objekt = $1`,
      [`K-${String(k.nummer).padStart(2, '0')}`],
    );
    expect(a.rows).toEqual([{ benutzer_id: null }]);
    // the worker may write only campaign entries into the log
    await expect(
      db.jobsPool.query(
        "INSERT INTO audit_log (modul, aktion, ergebnis) VALUES ('benutzer', 'x', 'ok')",
      ),
    ).rejects.toThrow();
  });

  it('der Worker beendet, wenn keine Vorstellung mehr kommt – auch mit eigenem Ende', async () => {
    const id = await fertigeKampagne();
    await inOe((c) => veroeffentlichen(c, id, 'sofort', red, null));
    await db.owner.query(
      'UPDATE kampagnen SET produktion_id = $2, ende = current_date + 30 WHERE id = $1',
      [id, ohneTermine],
    );
    await kampagnenBeenden(db.jobsPool);
    expect(await inOe((c) => getKampagne(c, id))).toMatchObject({
      status: 'beendet',
      beendet_grund: 'vorstellung',
    });
  });

  it('der Worker lädt veröffentlichte Kampagnen fürs Manifest; Verteilungsstand', async () => {
    const id = await fertigeKampagne();
    expect((await kampagnenLaden(db.jobsPool)).some((k) => k.id === id)).toBe(false);
    await inOe((c) => veroeffentlichen(c, id, 'sofort', red, null));
    const k = (await kampagnenLaden(db.jobsPool)).find((x) => x.id === id)!;
    expect(k).toMatchObject({
      gruppen: [gruppe],
      hochformat: 'ausschnitt',
      quer: { sha256: '1'.padStart(64, '0'), mime: 'image/jpeg', art: 'bild', groesse: 100 },
      quer_hoch: { sha256: '1'.padStart(64, '0') },
      hoch: null,
    });
    expect(k.termine.map((t) => typeof t.beginn)).toEqual(['string', 'string']);
    expect(new Date(k.aktiv_ab).getTime()).toBeLessThanOrEqual(Date.now());
    expect(k.letzte_vorstellung).toBe(ortsTag(new Date(Date.now() + 10 * 86_400_000)));

    // screen of the group: ready once its player runs a manifest that contains the campaign
    const b = await db.owner.query<{ id: string }>(
      "SELECT id FROM bildschirme WHERE name = 'Bildschirm hoch'",
    );
    const stand = () => inOe((c) => verteilungsstand(c, [id]));
    expect((await stand()).get(id)).toEqual({ bereit: 0, gesamt: 1 });
    await db.owner.query(
      `INSERT INTO manifeste (bildschirm_id, version, inhalt, signatur, zertifikat)
       VALUES ($1, $2, $3, 'x', 'x')
       ON CONFLICT (bildschirm_id) DO UPDATE SET version = EXCLUDED.version, inhalt = EXCLUDED.inhalt`,
      [b.rows[0]!.id, 'a'.repeat(32), `{"kampagnen":[{"id":"${id}"}]}`],
    );
    expect((await stand()).get(id)).toEqual({ bereit: 0, gesamt: 1 });
    await db.owner.query(
      `UPDATE bildschirme SET messwerte = jsonb_build_object('manifest_version', $2::text) WHERE id = $1`,
      [b.rows[0]!.id, 'a'.repeat(32)],
    );
    expect((await stand()).get(id)).toEqual({ bereit: 1, gesamt: 1 });
    await inOe((c) => beendenVonHand(c, id, red, null));
  });

  it('der Worker lässt laufende Kampagnen in Ruhe', async () => {
    const id = await fertigeKampagne();
    await inOe((c) => veroeffentlichen(c, id, 'sofort', red, null));
    await kampagnenBeenden(db.jobsPool);
    expect((await inOe((c) => getKampagne(c, id)))!.status).toBe('veroeffentlicht');
  });
});
