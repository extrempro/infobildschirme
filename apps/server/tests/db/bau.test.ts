// Build from the admin UI (spec 6.6): one open job, the build service fetches,
// logs and ends it; the update package goes into the check, the stick expires after 24 hours.
import { mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  auftraegeVerwaist,
  auftragAbbrechen,
  auftragLaeuft,
  auftragAnlegen,
  auftragBeenden,
  auftragHolen,
  BauFehler,
  AUFTRAEGE_BEHALTEN,
  bauAufraeumen,
  bauListe,
  installerFuerDownload,
  logAnhaengen,
  LOG_ZEICHEN,
} from '../../src/lib/server/bau.ts';
import { withContext } from '../../src/lib/server/db/context.ts';
import { createTestDb, type TestDb } from './setup.ts';

let db: TestDb;
let ausgabe: string;
let medien: string;
const von = { id: '00000000-0000-4000-8000-000000000001', anzeigename: '[Name IT]' };
const app = <T>(fn: Parameters<typeof withContext<T>>[2]) =>
  withContext(db.appPool, { bereiche: [], voll: false, standorte: [] }, fn);
const opts = () => ({ ausgabe, medien, updateMaxBytes: 1024 * 1024 });

beforeAll(async () => {
  db = await createTestDb();
  ausgabe = await mkdtemp(join(tmpdir(), 'bau-ausgabe-'));
  medien = await mkdtemp(join(tmpdir(), 'bau-medien-'));
});
afterAll(async () => {
  await db.drop();
  await rm(ausgabe, { recursive: true, force: true });
  await rm(medien, { recursive: true, force: true });
});

describe('Bau-Aufträge', () => {
  it('nur ein offener Auftrag, mindestens eine Art', async () => {
    await expect(
      app((c) =>
        auftragAnlegen(c, { version: '1.2.3', update: false, installer: false }, von, null),
      ),
    ).rejects.toBeInstanceOf(BauFehler);
    await app((c) =>
      auftragAnlegen(c, { version: '1.2.3', update: true, installer: true }, von, null),
    );
    await expect(
      app((c) =>
        auftragAnlegen(c, { version: '1.2.3', update: true, installer: false }, von, null),
      ),
    ).rejects.toThrow('Es läuft schon ein Bau');
  });

  it('Bau-Dienst holt, protokolliert und beendet: Update in die Prüfung, Stick zum Download', async () => {
    const a = (await app((c) => auftragHolen(c)))!;
    expect(a).toMatchObject({ version: '1.2.3', mit_update: true, mit_installer: true });
    expect(await app((c) => auftragHolen(c))).toBeNull();
    expect(await app((c) => logAnhaengen(c, a.id, ['Zeile 1', 'Zeile\n2']))).toBe(true);
    await app((c) =>
      logAnhaengen(c, a.id, ['x'.repeat(2000)].concat(Array(150).fill('y'.repeat(1990)))),
    );
    const [liste] = await app((c) => bauListe(c));
    expect(liste!.log.length).toBeLessThanOrEqual(LOG_ZEICHEN);
    expect(liste!.status).toBe('laeuft');

    await writeFile(join(ausgabe, 'infobildschirme-update_1.2.3.tar'), 'paket');
    await writeFile(join(ausgabe, 'infobildschirme-installer_1.2.3.raw'), 'stick');
    expect(await app((c) => auftragBeenden(c, a.id, { ok: true }, opts()))).toBe(true);
    const [fertig] = await app((c) => bauListe(c));
    expect(fertig).toMatchObject({
      status: 'fertig',
      installer_datei: 'infobildschirme-installer_1.2.3.raw',
    });
    expect(fertig!.installer_bis!.getTime() - Date.now()).toBeGreaterThan(23 * 3600_000);
    const p = await db.owner.query<{
      dateiname: string;
      status: string;
      erstellt_von_name: string;
    }>('SELECT dateiname, status, erstellt_von_name FROM update_pruefungen WHERE id = $1', [
      fertig!.update_pruefung,
    ]);
    expect(p.rows[0]).toEqual({
      dateiname: 'infobildschirme-update_1.2.3.tar',
      status: 'pruefen',
      erstellt_von_name: '[Name IT]',
    });
    expect((await readdir(join(medien, 'eingang'))).length).toBe(1);
    // the package moved into the check, the stick stays
    expect(await readdir(ausgabe)).toEqual(['infobildschirme-installer_1.2.3.raw']);
    expect(await app((c) => installerFuerDownload(c, a.id, ausgabe))).toMatchObject({ groesse: 5 });
    // ended jobs take no more log or result
    expect(await app((c) => logAnhaengen(c, a.id, ['spät']))).toBe(false);
    expect(await app((c) => auftragBeenden(c, a.id, { ok: true }, opts()))).toBe(false);
  });

  it('nur Agent-Paket: kommt wie ein Update-Paket in die Prüfung (0.136.0)', async () => {
    await app((c) =>
      auftragAnlegen(
        c,
        { version: '1.2.3', update: false, installer: false, agent: true },
        von,
        null,
      ),
    );
    const a = (await app((c) => auftragHolen(c)))!;
    expect(a).toMatchObject({ mit_update: false, mit_installer: false, mit_agent: true });
    await writeFile(join(ausgabe, 'infobildschirme-agent_1.2.3.tar'), 'paket');
    await app((c) => auftragBeenden(c, a.id, { ok: true }, opts()));
    expect((await app((c) => bauListe(c)))[0]).toMatchObject({ status: 'fertig', mit_agent: true });
    const p = await db.owner.query<{ status: string }>(
      "SELECT status FROM update_pruefungen WHERE dateiname = 'infobildschirme-agent_1.2.3.tar'",
    );
    expect(p.rows).toEqual([{ status: 'pruefen' }]);
    expect(await readdir(ausgabe)).not.toContain('infobildschirme-agent_1.2.3.tar');
  });

  it('fehlende Datei oder Fehler des Baus enden als Fehler', async () => {
    await app((c) =>
      auftragAnlegen(c, { version: '1.2.4', update: false, installer: true }, von, null),
    );
    const a = (await app((c) => auftragHolen(c)))!;
    await app((c) => auftragBeenden(c, a.id, { ok: true }, opts()));
    const [x] = await app((c) => bauListe(c));
    expect(x).toMatchObject({
      status: 'fehler',
      meldung: 'Installations-Stick infobildschirme-installer_1.2.4.raw fehlt.',
    });

    await app((c) =>
      auftragAnlegen(c, { version: '1.2.5', update: true, installer: false }, von, null),
    );
    const b = (await app((c) => auftragHolen(c)))!;
    await app((c) => auftragBeenden(c, b.id, { ok: false, meldung: 'Code 1' }, opts()));
    const [y] = await app((c) => bauListe(c));
    expect(y).toMatchObject({ status: 'fehler', meldung: 'Code 1' });
  });

  it('IT bricht ab: wartend oder laufend; Bau-Dienst erfährt es und kann nichts mehr melden (0.122.0)', async () => {
    // waiting job
    const w = await app((c) =>
      auftragAnlegen(c, { version: '1.3.0', update: true, installer: false }, von, null),
    );
    expect(await app((c) => auftragAbbrechen(c, w, von, null))).toBe(true);
    expect(await app((c) => auftragHolen(c))).toBeNull();
    // running job
    await app((c) =>
      auftragAnlegen(c, { version: '1.3.0', update: true, installer: false }, von, null),
    );
    const a = (await app((c) => auftragHolen(c)))!;
    expect(await app((c) => auftragLaeuft(c, a.id))).toBe(true);
    expect(await app((c) => auftragAbbrechen(c, a.id, von, null))).toBe(true);
    expect(await app((c) => auftragLaeuft(c, a.id))).toBe(false);
    expect(await app((c) => logAnhaengen(c, a.id, ['zu spät']))).toBe(false);
    expect(await app((c) => auftragBeenden(c, a.id, { ok: true }, opts()))).toBe(false);
    const [x] = await app((c) => bauListe(c));
    expect(x).toMatchObject({ status: 'fehler', meldung: 'Abgebrochen von [Name IT]' });
    // twice: nothing to cancel
    expect(await app((c) => auftragAbbrechen(c, a.id, von, null))).toBe(false);
    const audit = await db.owner.query(
      `SELECT count(*)::int AS n FROM audit_log WHERE aktion = 'bau_abgebrochen'`,
    );
    expect(audit.rows[0].n).toBe(2);
    // a new build is possible right away
    await app((c) =>
      auftragAnlegen(c, { version: '1.3.0', update: true, installer: false }, von, null),
    );
    const b = (await app((c) => auftragHolen(c)))!;
    // the build service restarts during the build: the job ends at its next start
    expect(await app((c) => auftraegeVerwaist(c))).toBe(1);
    const [y] = await app((c) => bauListe(c));
    expect(y).toMatchObject({
      id: b.id,
      status: 'fehler',
      meldung: 'Abgebrochen: Bau-Dienst wurde während des Baus neu gestartet',
    });
    expect(await app((c) => auftraegeVerwaist(c))).toBe(0);
  });

  it('Aufräumen (Worker): Stick nach Ablauf gelöscht, hängender Auftrag beendet', async () => {
    await db.owner.query(
      "UPDATE bau_auftraege SET installer_bis = now() - interval '1 minute' WHERE installer_datei IS NOT NULL",
    );
    await app((c) =>
      auftragAnlegen(c, { version: '1.2.6', update: true, installer: false }, von, null),
    );
    await app((c) => auftragHolen(c));
    await db.owner.query(
      "UPDATE bau_auftraege SET gestartet_am = now() - interval '4 hours' WHERE status = 'laeuft'",
    );
    expect(await bauAufraeumen(db.jobsPool, ausgabe)).toBe(1);
    await expect(stat(join(ausgabe, 'infobildschirme-installer_1.2.3.raw'))).rejects.toThrow();
    const { rows } = await db.owner.query<{ status: string; meldung: string }>(
      "SELECT status, meldung FROM bau_auftraege WHERE version = '1.2.6'",
    );
    expect(rows[0]).toEqual({
      status: 'fehler',
      meldung: 'Abgebrochen: keine Rückmeldung vom Bau-Dienst',
    });
    const { rows: n } = await db.owner.query(
      'SELECT 1 FROM bau_auftraege WHERE installer_datei IS NOT NULL',
    );
    expect(n).toHaveLength(0);
  });

  it('behält nur die letzten Aufträge', async () => {
    await db.owner.query(
      `INSERT INTO bau_auftraege (version, mit_update, mit_installer, erstellt_von_name, status,
                                  erstellt_am, beendet_am, log)
       SELECT '9.' || g || '.0', true, false, '[Name IT]', 'fertig',
              now() - make_interval(days => g), now() - make_interval(days => g), 'x'
         FROM generate_series(1, 30) g`,
    );
    const vorher = Number(
      (await db.owner.query<{ n: string }>('SELECT count(*) AS n FROM bau_auftraege')).rows[0]!.n,
    );
    expect(vorher).toBeGreaterThan(AUFTRAEGE_BEHALTEN);
    await bauAufraeumen(db.jobsPool, ausgabe);
    const { rows } = await db.owner.query<{ version: string }>(
      'SELECT version FROM bau_auftraege ORDER BY erstellt_am DESC',
    );
    expect(rows).toHaveLength(AUFTRAEGE_BEHALTEN);
    // the newest stay, the oldest are gone
    expect(rows.some((r) => r.version === '9.30.0')).toBe(false);
  });
});
