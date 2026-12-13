// Look of the templates (decision 12/2026): settings, fonts as files, manifest with all dates
// of "Fokus" productions.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext, type DbContext } from '../../src/lib/server/db/context.ts';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  darstellungLaden,
  logoSetzen,
  schriftSetzen,
  texteSpeichern,
} from '../../src/lib/server/darstellung.ts';
import { dateienAufraeumen, logoPruefen } from '../../src/lib/server/jobs/auftraege.ts';
import { darstellungBestand } from '../../src/lib/server/manifest/bauen.ts';
import { speichern } from '../../src/lib/server/medien/ablage.ts';
import { addVorlage, createEintraege, createPlaylist } from '../../src/lib/server/inhalte.ts';
import { bestandLaden } from '../../src/lib/server/manifest/bauen.ts';
import { createTestDb, type TestDb } from './setup.ts';

const it_ = { id: '00000000-0000-4000-8000-000000000001', anzeigename: '[Name IT]' };
let db: TestDb;
let voll: DbContext;
const SCHRIFT = 'c'.repeat(64);
const als = <T>(fn: Parameters<typeof withContext<T>>[2]) => withContext(db.appPool, voll, fn);

beforeAll(async () => {
  db = await createTestDb();
  const { rows } = await db.owner.query<{ id: string }>('SELECT id FROM bereiche');
  voll = { bereiche: rows.map((r) => r.id), voll: true, standorte: [] };
});

afterAll(async () => {
  await db?.drop();
});

describe('Darstellung', () => {
  it('speichert Texte und Schriften getrennt, mit Protokoll; die Anwendung legt die Datei an', async () => {
    await als((c) =>
      texteSpeichern(
        c,
        {
          farben: ['#123456'],
          kopf: [{ sparte: null, links: 'Haus', rechts: 'Allgemein' }],
          fuss: 'www.example.com',
          qr: true,
        },
        it_,
        null,
      ),
    );
    await als((c) => schriftSetzen(c, 'titel', { sha256: SCHRIFT, groesse: 2048 }, it_, null));
    const d = await als((c) => darstellungLaden(c));
    expect(d).toEqual({
      farben: ['#123456'],
      kopf: [{ sparte: null, links: 'Haus', rechts: 'Allgemein' }],
      fuss: 'www.example.com',
      qr: true,
      wichtig: null,
      schriften: { titel: SCHRIFT, text: null },
      logo: null,
    });
    const datei = await db.owner.query('SELECT mime, groesse FROM dateien WHERE sha256 = $1', [
      SCHRIFT,
    ]);
    expect(datei.rows).toEqual([{ mime: 'font/woff2', groesse: '2048' }]);
    // Texts again: the font stays
    await als((c) => texteSpeichern(c, { farben: [], kopf: [], fuss: null, qr: false }, it_, null));
    expect((await als((c) => darstellungLaden(c))).schriften.titel).toBe(SCHRIFT);
    const log = await db.owner.query<{ aktion: string }>(
      "SELECT aktion FROM audit_log WHERE modul = 'darstellung' ORDER BY id",
    );
    expect(log.rows.map((r) => r.aktion)).toEqual(['geaendert', 'schrift_titel', 'geaendert']);
  });

  it('Manifest-Bestand: Schrift als Datei, alle kommenden Termine der Fokus-Produktion', async () => {
    const bereich = voll.bereiche[0]!;
    const prod = await db.owner.query<{ id: string }>(
      `INSERT INTO spielplan_produktionen (schluessel, titel, sparte, besetzung)
       VALUES (md5('darstellung-x'), 'Produktion X', 'Sparte A', '[{"rolle":"Partie","namen":["[Name]"]}]'),
              (md5('darstellung-y'), 'Produktion Y', NULL, '[]')
       RETURNING id`,
    );
    const [x, y] = prod.rows.map((r) => r.id) as [string, string];
    await db.owner.query(
      `INSERT INTO spielplan_termine (auff_nr, produktion_id, beginn, anzeigegruppen) VALUES
         ('x1', $1, now() + interval '2 days', '{A}'),
         ('x2', $1, now() + interval '90 days', '{A}'),
         ('y1', $2, now() + interval '3 days', '{A}'),
         ('y2', $2, now() + interval '90 days', '{A}')`,
      [x, y],
    );
    const g = await db.owner.query<{ id: string }>(
      "INSERT INTO gruppen (bereich_id, name, anzeigegruppen) VALUES ($1, 'Gruppe A', '{A}') RETURNING id",
      [bereich],
    );
    const p = await withContext(
      db.appPool,
      { bereiche: [bereich], voll: false, standorte: [] },
      (c) =>
        createPlaylist(c, { bereichId: bereich, name: 'Fokus', ausrichtung: 'beides' }, it_, null),
    );
    await withContext(
      db.appPool,
      { bereiche: [bereich], voll: false, standorte: [] },
      async (c) => {
        await addVorlage(
          c,
          p.id,
          {
            vorlage: 'fokus',
            produktion: x,
            termine: 60,
            bild: false,
            besetzung: true,
            leer: 'ueberspringen',
            titel: null,
            untertitel: null,
          },
          it_,
          null,
        );
        await createEintraege(
          c,
          [g.rows[0]!.id],
          {
            playlistId: p.id,
            art: 'fest',
            tage: [1, 2, 3, 4, 5, 6, 7],
            von: '00:00',
            bis: '24:00',
          },
          it_,
          null,
        );
      },
    );
    const b = await bestandLaden(db.jobsPool);
    // Fokus production: also beyond the 30 days; others only inside
    expect(b.spielplan!.termine.map((t) => t.id).sort()).toEqual(['x1', 'x2', 'y1']);
    const px = b.spielplan!.produktionen.find((q) => q.id === x)!;
    expect([px.sparte, px.besetzung]).toEqual([
      'Sparte A',
      [{ rolle: 'Partie', namen: ['[Name]'] }],
    ]);
    expect(b.darstellung!.schriften.titel).toEqual({
      sha256: SCHRIFT,
      groesse: 2048,
      mime: 'font/woff2',
    });
    expect(b.darstellung!.farben).toEqual(['#2f5bd3']);
  });

  it('eine Änderung meldet die Inhalte (Manifeste neu bauen)', async () => {
    const hoerer = await db.owner.connect();
    try {
      const meldungen: string[] = [];
      hoerer.on('notification', (n) => meldungen.push(n.channel));
      await hoerer.query('LISTEN signage_inhalte');
      await als((c) =>
        texteSpeichern(c, { farben: ['#000000'], kopf: [], fuss: null, qr: false }, it_, null),
      );
      await new Promise((r) => setTimeout(r, 100));
      expect(meldungen).toContain('signage_inhalte');
    } finally {
      hoerer.release();
    }
  });
});

describe('Logo (ab 0.51.0)', () => {
  let root: string;
  const log = () => undefined;
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'logo-db-'));
  });
  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });
  const svg = (farbe: string) =>
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"><rect width="20" height="10" fill="${farbe}"/></svg>`,
    );

  it('Verwaltung legt das Original ab, der Worker rechnet um und setzt nur das Ergebnis', async () => {
    const original = await speichern(root, svg('#123456'));
    await als((c) => logoSetzen(c, { sha256: original, mime: 'image/svg+xml' }, it_, null));
    expect((await als((c) => darstellungLaden(c))).logo).toEqual({
      original,
      mime: 'image/svg+xml',
      datei: null,
      fehler: null,
    });
    // the worker may not change the settings itself
    await expect(
      db.jobsPool.query("UPDATE einstellungen SET wert = '{}' WHERE schluessel = 'darstellung'"),
    ).rejects.toThrow();
    expect(await logoPruefen(db.jobsPool, root, log)).toBe(true);
    const logo = (await als((c) => darstellungLaden(c))).logo!;
    expect(logo.fehler).toBeNull();
    expect(logo.datei).toMatch(/^[0-9a-f]{64}$/);
    const datei = await db.owner.query(
      'SELECT mime, breite, hoehe FROM dateien WHERE sha256 = $1',
      [logo.datei],
    );
    expect(datei.rows).toMatchObject([{ mime: 'image/webp', breite: 1024 }]);
    expect(Math.abs((datei.rows[0] as { hoehe: number }).hoehe - 512)).toBeLessThanOrEqual(1);
    // nothing left to do; the colours set before stay
    expect(await logoPruefen(db.jobsPool, root, log)).toBe(false);
    expect((await darstellungBestand(db.owner)).logo).toEqual({
      sha256: logo.datei,
      groesse: expect.any(Number) as number,
      mime: 'image/webp',
    });
    // the clean-up keeps the logo
    await db.owner.query(
      "UPDATE dateien SET erstellt_am = now() - interval '2 days' WHERE sha256 = $1",
      [logo.datei],
    );
    await dateienAufraeumen(db.jobsPool, root);
    expect(
      (await db.owner.query('SELECT 1 FROM dateien WHERE sha256 = $1', [logo.datei])).rowCount,
    ).toBe(1);
  });

  it('ein neues Original während des Umrechnens: das alte Ergebnis wird verworfen', async () => {
    const a = await speichern(root, svg('#654321'));
    const b = await speichern(root, svg('#111111'));
    await als((c) => logoSetzen(c, { sha256: b, mime: 'image/svg+xml' }, it_, null));
    const r = await db.jobsPool.query<{ ok: boolean }>(
      'SELECT darstellung_logo_fertig($1, $2, NULL) AS ok',
      [a, 'f'.repeat(64)],
    );
    expect(r.rows[0]!.ok).toBe(false);
    expect((await als((c) => darstellungLaden(c))).logo?.datei).toBeNull();
    // unclear results are refused
    await expect(
      db.jobsPool.query('SELECT darstellung_logo_fertig($1, NULL, NULL)', [b]),
    ).rejects.toThrow();
  });

  it('unlesbare Datei: Fehler am Logo; Entfernen mit Protokoll', async () => {
    const kaputt = await speichern(root, Buffer.from('<svg><kaputt'));
    await als((c) => logoSetzen(c, { sha256: kaputt, mime: 'image/svg+xml' }, it_, null));
    expect(await logoPruefen(db.jobsPool, root, log)).toBe(true);
    const logo = (await als((c) => darstellungLaden(c))).logo!;
    expect(logo.datei).toBeNull();
    expect(logo.fehler).toMatch(/SVG/);
    await als((c) => logoSetzen(c, null, it_, null));
    expect((await als((c) => darstellungLaden(c))).logo).toBeNull();
    const aktionen = await db.owner.query<{ aktion: string }>(
      "SELECT aktion FROM audit_log WHERE modul = 'darstellung' AND aktion LIKE 'logo%' ORDER BY id",
    );
    expect(aktionen.rows.map((x) => x.aktion)).toEqual(['logo', 'logo', 'logo', 'logo_entfernt']);
  });
});
