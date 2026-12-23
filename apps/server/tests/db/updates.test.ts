// Image updates (migration 0011, spec 6.6): upload, release in rings, target in the manifest,
// new signature after a certificate renewal.
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zstdCompressSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createIntermediate,
  createRoot,
  issueManifestCert,
  type PemPaar,
} from '../../src/lib/server/ca/ca.ts';
import { manifesteBauen } from '../../src/lib/server/manifest/bauen.ts';
import {
  signaturPruefen,
  signiererAus,
  type Signierer,
} from '../../src/lib/server/manifest/signatur.ts';
import { dateiPfad } from '../../src/lib/server/medien/ablage.ts';
import {
  freigeben,
  paketHochladen,
  ringSetzen,
  uebersicht,
} from '../../src/lib/server/update/verwalten.ts';
import { withContext } from '../../src/lib/server/db/context.ts';
import { updatePruefen } from '../../src/lib/server/update/pruefen.ts';
import {
  freigabeSetzen,
  pruefungAnlegen,
  updateRingSetzen,
  updatesSeite,
} from '../../src/lib/server/update/seite.ts';
import { createTestDb, type TestDb } from './setup.ts';

const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
let db: TestDb;
let medien: string;
let wurzel: PemPaar;
let zwischen: PemPaar;
let signierer: Signierer;
let bildschirm: string;
let bereich: string;
const it_ = { id: '00000000-0000-4000-8000-000000000003', anzeigename: '[Name IT]' };
const alsIt = <T>(fn: Parameters<typeof withContext<T>>[2]) =>
  withContext(db.appPool, { bereiche: [bereich], voll: true, standorte: [] }, fn);

async function paket(version: string): Promise<string> {
  const ordner = await mkdtemp(join(tmpdir(), 'update-'));
  const system = Buffer.alloc(4096, version);
  const gepackt = zstdCompressSync(system);
  const kernel = Buffer.from(`kernel-${version}`);
  await writeFile(join(ordner, 'system.raw.zst'), gepackt);
  await writeFile(join(ordner, 'kernel.efi'), kernel);
  await writeFile(
    join(ordner, 'inhalt.json'),
    JSON.stringify({
      art: 'infobildschirme-update',
      version,
      system: {
        datei: 'system.raw.zst',
        sha256: sha(gepackt),
        groesse: gepackt.length,
        entpackt_sha256: sha(system),
        entpackt_groesse: system.length,
      },
      kernel: { datei: 'kernel.efi', sha256: sha(kernel), groesse: kernel.length },
    }),
  );
  return ordner;
}

async function manifestUpdate(): Promise<
  { version: string; zertifikat: string; inhalt: string; signatur: string } | undefined
> {
  const { rows } = await db.owner.query<{ inhalt: string }>(
    'SELECT inhalt FROM manifeste WHERE bildschirm_id = $1',
    [bildschirm],
  );
  const u = JSON.parse(rows[0]!.inhalt).update;
  return u ? { ...u, version: JSON.parse(u.inhalt).version } : undefined;
}

beforeAll(async () => {
  db = await createTestDb();
  medien = await mkdtemp(join(tmpdir(), 'update-medien-'));
  wurzel = await createRoot('Test Wurzel');
  zwischen = await createIntermediate(wurzel, 'Test Zwischen');
  const m = await issueManifestCert(zwischen);
  signierer = signiererAus(m.keyPem, m.certPem + zwischen.certPem);
  bereich = (
    await db.owner.query<{ id: string }>("SELECT id FROM bereiche WHERE kuerzel = 'oeffentlich'")
  ).rows[0]!.id;
  const g = await db.owner.query<{ id: string }>(
    "INSERT INTO gruppen (bereich_id, name) VALUES ($1, 'Foyer') RETURNING id",
    [bereich],
  );
  const s = await db.owner.query<{ id: string }>(
    "INSERT INTO standorte (kuerzel, name) VALUES ('standort-a', 'Standort A') RETURNING id",
  );
  bildschirm = (
    await db.owner.query<{ id: string }>(
      `INSERT INTO bildschirme (bereich_id, gruppe_id, standort_id, name, ausrichtung, aufloesung)
       VALUES ($1, $2, $3, 'Foyer', 'quer', '1920x1080') RETURNING id`,
      [bereich, g.rows[0]!.id, s.rows[0]!.id],
    )
  ).rows[0]!.id;
  await db.owner.query(
    `INSERT INTO player (bildschirm_id, geraetekennung, zertifikat_seriennummer, zertifikat_fingerabdruck,
                         zertifikat_gueltig_bis, version)
     VALUES ($1, $2, 'ab12', $3, now() + interval '1 year', 'infobildschirme-agent/0.12.0')`,
    [bildschirm, 'a'.repeat(64), Buffer.alloc(32, 1)],
  );
});

afterAll(async () => {
  await db?.drop();
  await rm(medien, { recursive: true, force: true });
});

describe('Image-Updates', () => {
  it('lädt hoch: geprüft, signiert, Dateien im Medienspeicher, Protokoll; noch nicht freigegeben', async () => {
    const ordner = await paket('0.13.0');
    const inhalt = await paketHochladen(db.owner, medien, ordner, signierer);
    expect(await readFile(dateiPfad(medien, inhalt.dateien[0]!.sha256))).toEqual(
      await readFile(join(ordner, 'system.raw.zst')),
    );
    const { rows } = await db.owner.query<{
      ring: number | null;
      umschlag: { inhalt: string; signatur: string; zertifikat: string };
    }>("SELECT ring, umschlag FROM image_updates WHERE version = '0.13.0'");
    expect(rows[0]!.ring).toBeNull();
    const u = rows[0]!.umschlag;
    expect(signaturPruefen(u.inhalt, u.signatur, u.zertifikat, wurzel.certPem)).toBe(true);
    const a = await db.owner.query(
      "SELECT anzeigename FROM audit_log WHERE modul = 'updates' AND aktion = 'hochgeladen'",
    );
    expect(a.rows[0]).toEqual({ anzeigename: 'IT (Kommandozeile)' });
    await expect(paketHochladen(db.owner, medien, ordner, signierer)).rejects.toThrow(
      'gibt es schon',
    );
    await manifesteBauen(db.jobsPool, signierer);
    expect(await manifestUpdate()).toBeUndefined();
  });

  it('gibt in Ringen frei: Bildschirm in Ring 2 bekommt erst die Freigabe für alle', async () => {
    await freigeben(db.owner, '0.13.0', 0);
    await manifesteBauen(db.jobsPool, signierer);
    expect(await manifestUpdate()).toBeUndefined();
    await ringSetzen(db.owner, 'S-01', 0);
    await manifesteBauen(db.jobsPool, signierer);
    expect((await manifestUpdate())?.version).toBe('0.13.0');
    await ringSetzen(db.owner, 'S-01', 2);
    await freigeben(db.owner, '0.13.0', 2);
    await manifesteBauen(db.jobsPool, signierer);
    expect((await manifestUpdate())?.version).toBe('0.13.0');
    // Withdrawn: gone from the manifest again.
    await freigeben(db.owner, '0.13.0', null);
    await manifesteBauen(db.jobsPool, signierer);
    expect(await manifestUpdate()).toBeUndefined();
    await expect(freigeben(db.owner, '9.9.9', 1)).rejects.toThrow('gibt es nicht');
    await expect(ringSetzen(db.owner, 'S-99', 1)).rejects.toThrow('gibt es nicht');
    await expect(ringSetzen(db.owner, 'Foyer', 1)).rejects.toThrow('Kürzel');
  });

  it('signiert nach neuem Manifest-Zertifikat neu, Inhalt bleibt', async () => {
    await freigeben(db.owner, '0.13.0', 2);
    await manifesteBauen(db.jobsPool, signierer);
    const vorher = (await manifestUpdate())!;
    const neu = await issueManifestCert(zwischen);
    const neuSignierer = signiererAus(neu.keyPem, neu.certPem + zwischen.certPem);
    await manifesteBauen(db.jobsPool, neuSignierer);
    const nachher = (await manifestUpdate())!;
    expect(nachher.inhalt).toBe(vorher.inhalt);
    expect(nachher.zertifikat).toBe(neuSignierer.zertifikat);
    expect(
      signaturPruefen(nachher.inhalt, nachher.signatur, nachher.zertifikat, wurzel.certPem),
    ).toBe(true);
  });

  it('Übersicht zeigt Ring, Version und Rückmeldung je Bildschirm', async () => {
    await db.owner.query(
      `INSERT INTO player_update_stand (player_id, version, zustand, meldung)
       SELECT id, '0.13.0', 'laedt', NULL FROM player WHERE bildschirm_id = $1`,
      [bildschirm],
    );
    const u = await uebersicht(db.owner);
    expect(u.updates.map((x) => [x.version, x.ring])).toEqual([['0.13.0', 2]]);
    expect(u.bildschirme[0]).toMatchObject({
      kuerzel: 'S-01',
      ring: 2,
      player_version: 'infobildschirme-agent/0.12.0',
      update_version: '0.13.0',
      zustand: 'laedt',
    });
  });

  it('Rechte: Anwendung nur Freigabe, Worker nur Umschlag und neue Updates', async () => {
    await expect(db.appPool.query("UPDATE image_updates SET umschlag = '{}'")).rejects.toThrow(
      /permission/,
    );
    // The app may delete (0.26.0, only via updateLoeschen); the worker may not.
    await expect(db.jobsPool.query('DELETE FROM image_updates')).rejects.toThrow(/permission/);
    await expect(db.jobsPool.query('UPDATE image_updates SET ring = 0')).rejects.toThrow(
      /permission/,
    );
    await expect(db.appPool.query("UPDATE update_pruefungen SET status = 'ok'")).rejects.toThrow(
      /permission/,
    );
  });

  it('Verwaltung: Upload wird vom Worker geprüft, signiert und angelegt', async () => {
    const ordner = await paket('0.14.0');
    const tar = join(ordner, 'paket.tar');
    execFileSync('tar', ['-C', ordner, '-cf', tar, 'inhalt.json', 'system.raw.zst', 'kernel.efi']);
    const hochladen = async (quelle: string) => {
      const datei = `${randomUUID()}.part`;
      await mkdir(join(medien, 'eingang'), { recursive: true });
      await copyFile(quelle, join(medien, 'eingang', datei));
      const sha256 = sha(await readFile(quelle));
      await alsIt((c) =>
        pruefungAnlegen(c, { datei, dateiname: 'paket.tar', groesse: 1, sha256 }, it_, null),
      );
      const { rows } = await db.owner.query<{ id: string }>(
        'SELECT id FROM update_pruefungen WHERE datei = $1',
        [datei],
      );
      await updatePruefen(db.jobsPool, medien, rows[0]!.id, signierer);
      const p = await db.owner.query<{
        status: string;
        meldung: string | null;
        version: string | null;
      }>('SELECT status, meldung, version FROM update_pruefungen WHERE id = $1', [rows[0]!.id]);
      expect(await stat(join(medien, 'eingang', datei)).catch(() => null)).toBeNull();
      return p.rows[0]!;
    };
    expect(await hochladen(tar)).toEqual({ status: 'ok', meldung: null, version: '0.14.0' });
    const u = await db.owner.query("SELECT ring FROM image_updates WHERE version = '0.14.0'");
    expect(u.rows[0]).toEqual({ ring: null });
    // Same version again, and something that is no package
    expect(await hochladen(tar)).toMatchObject({
      status: 'fehler',
      meldung: 'Update 0.14.0 gibt es schon',
    });
    expect(await hochladen(join(ordner, 'inhalt.json'))).toMatchObject({ status: 'fehler' });
    // Without a signer nothing is recorded
    const ohne = await paket('0.15.0');
    execFileSync('tar', [
      '-C',
      ohne,
      '-cf',
      join(ohne, 'p.tar'),
      'inhalt.json',
      'system.raw.zst',
      'kernel.efi',
    ]);
    const datei = `${randomUUID()}.part`;
    await copyFile(join(ohne, 'p.tar'), join(medien, 'eingang', datei));
    await alsIt((c) =>
      pruefungAnlegen(
        c,
        { datei, dateiname: 'p.tar', groesse: 1, sha256: 'a'.repeat(64) },
        it_,
        null,
      ),
    );
    const id = (
      await db.owner.query<{ id: string }>('SELECT id FROM update_pruefungen WHERE datei = $1', [
        datei,
      ])
    ).rows[0]!.id;
    await updatePruefen(db.jobsPool, medien, id, null);
    const r = await db.owner.query('SELECT status, meldung FROM update_pruefungen WHERE id = $1', [
      id,
    ]);
    expect(r.rows[0]).toMatchObject({
      status: 'fehler',
      meldung: expect.stringContaining('Manifest-Zertifikat'),
    });
  });

  it('Verwaltung: Freigabe, Ring und Übersicht mit Ziel, Warnung und Protokoll', async () => {
    await alsIt((c) => freigabeSetzen(c, '0.14.0', 0, it_, null));
    await alsIt((c) => updateRingSetzen(c, bildschirm, 0, it_, null));
    const seite = await alsIt((c) => updatesSeite(c));
    expect(seite.bildschirme[0]).toMatchObject({
      ring: 0,
      ziel: '0.14.0',
      player_version: '0.12.0',
    });
    const u = seite.updates.find((x) => x.version === '0.14.0')!;
    expect(u.ring).toBe(0);
    // Ring 1 right after ring 0: warning; ring 2 skips ring 1.
    expect(u.warnungen[1]).toMatch(/erst seit 0 Stunden/);
    expect(u.warnungen[2]).toMatch(/Ring 1 \(Pilot\) hat diese Version noch nicht/);
    expect(seite.pruefungen.some((p) => p.version === '0.14.0' && p.status === 'ok')).toBe(true);
    const a = await db.owner.query<{ aktion: string }>(
      "SELECT aktion FROM audit_log WHERE modul = 'updates' AND benutzer_id = $1 ORDER BY id",
      [it_.id],
    );
    expect(a.rows.map((x) => x.aktion)).toEqual(
      expect.arrayContaining(['hochgeladen', 'freigegeben', 'ring_gesetzt']),
    );
    await expect(alsIt((c) => freigabeSetzen(c, '9.9.9', 1, it_, null))).rejects.toThrow(
      'gibt es nicht',
    );
  });

  it('Secure Boot und Baudatum: aus dem Paket gespeichert und auf der Seite', async () => {
    const ordner = await paket('9.0.0');
    const sb = await createRoot('Test Secure Boot', 3);
    await writeFile(join(ordner, 'secure-boot.pem'), sb.certPem);
    // build time (0.139.0): stored, not part of the signed content
    const inhalt = JSON.parse(await readFile(join(ordner, 'inhalt.json'), 'utf8')) as object;
    await writeFile(
      join(ordner, 'inhalt.json'),
      JSON.stringify({ ...inhalt, gebaut_am: '2026-12-20T10:00:00Z' }),
    );
    const tar = join(ordner, 'paket.tar');
    execFileSync('tar', [
      '-C',
      ordner,
      '-cf',
      tar,
      'inhalt.json',
      'system.raw.zst',
      'kernel.efi',
      'secure-boot.pem',
    ]);
    const datei = `${randomUUID()}.part`;
    await mkdir(join(medien, 'eingang'), { recursive: true });
    await copyFile(tar, join(medien, 'eingang', datei));
    const paketSha = sha(await readFile(tar));
    await alsIt((c) =>
      pruefungAnlegen(
        c,
        { datei, dateiname: 'paket.tar', groesse: 1, sha256: paketSha },
        it_,
        null,
      ),
    );
    const { rows } = await db.owner.query<{ id: string }>(
      'SELECT id FROM update_pruefungen WHERE datei = $1',
      [datei],
    );
    await updatePruefen(db.jobsPool, medien, rows[0]!.id, signierer);
    const fp = createHash('sha256')
      .update(Buffer.from(sb.certPem.replace(/-----[^-]+-----|\s/g, ''), 'base64'))
      .digest('hex');
    const seite = await alsIt((c) => updatesSeite(c));
    const u = seite.updates.find((x) => x.version === '9.0.0')!;
    expect(u.secure_boot).toMatchObject({ name: 'Test Secure Boot', fingerabdruck: fp });
    expect(u.secure_boot_anders_als).toBeNull();
    expect(u.gebaut_am?.toISOString()).toBe('2026-12-20T10:00:00.000Z');
    const signiert = await db.owner.query<{ inhalt: string }>(
      "SELECT umschlag ->> 'inhalt' AS inhalt FROM image_updates WHERE version = '9.0.0'",
    );
    expect(JSON.parse(signiert.rows[0]!.inhalt)).toEqual(inhalt);
    expect(seite.updates.find((x) => x.version === '0.14.0')!.gebaut_am).toBeNull();
    // older versions without a certificate show none; three years ahead: no hint yet
    expect(seite.updates.find((x) => x.version === '0.14.0')!.secure_boot).toBeNull();
    expect(seite.secureBoot).toBeNull();
    await db.owner.query("DELETE FROM image_updates WHERE version = '9.0.0'");
  });
});
