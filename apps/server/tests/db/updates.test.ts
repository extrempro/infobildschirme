// Image updates (migration 0011, spec 6.6): upload, release in rings, target in the manifest,
// new signature after a certificate renewal.
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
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
import { createTestDb, type TestDb } from './setup.ts';

const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
let db: TestDb;
let medien: string;
let wurzel: PemPaar;
let zwischen: PemPaar;
let signierer: Signierer;
let bildschirm: string;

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
  const bereich = (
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
    expect(await readFile(dateiPfad(medien, inhalt.system.sha256))).toEqual(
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

  it('die Anwendung liest, ändert aber nichts an Updates', async () => {
    await expect(db.appPool.query('UPDATE image_updates SET ring = 0')).rejects.toThrow(
      /permission/,
    );
    await expect(db.jobsPool.query('UPDATE image_updates SET ring = 0')).rejects.toThrow(
      /permission/,
    );
  });
});
