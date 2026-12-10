// Backup and restore with the real tools (spec 12.2): pg_dump, GnuPG and tar, as in the
// worker image. Skipped when pg_dump is older than the server (it would refuse).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dateiPfad, speichern } from '../../src/lib/server/medien/ablage.ts';
import {
  DATEI_DB,
  DATEI_INFO,
  DATEI_MEDIEN,
  pgWerkzeug,
  sicherungAusfuehren,
  sicherungPruefen,
  type SicherungsKonfig,
} from '../../src/lib/server/sicherung/lauf.ts';
import { signieren } from '../../src/lib/server/sicherung/s3.ts';
import { infoLesen, wiederherstellen } from '../../src/lib/server/sicherung/zurueck.ts';
import { createTestDb, type TestDb } from '../db/setup.ts';

const SCHLUESSEL = 'test-passphrase-nur-fuer-tests';
let db: TestDb;
let owner: pg.Pool;
let pfad: string;
let medien: string;
let k: SicherungsKonfig;
let s3: Server;
const hochgeladen = new Map<string, Buffer>();
let geeignet = true;

function hauptversion(text: string): number {
  return Number(/(\d+)(\.\d+)?/.exec(text)?.[1] ?? 0);
}

async function datei(inhalt: string): Promise<string> {
  const sha = await speichern(medien, Buffer.from(inhalt));
  await owner.query(
    "INSERT INTO dateien (sha256, mime, groesse) VALUES ($1, 'image/webp', $2) ON CONFLICT DO NOTHING",
    [sha, Buffer.byteLength(inhalt)],
  );
  return sha;
}

async function lauf(): Promise<string> {
  const r = await owner.query<{ id: string }>(
    "INSERT INTO sicherungen (art) VALUES ('kommando') RETURNING id",
  );
  const status = await sicherungAusfuehren(owner, k, r.rows[0]!.id, () => undefined);
  const o = await owner.query<{ ordner: string; meldung: string | null }>(
    'SELECT ordner, meldung FROM sicherungen WHERE id = $1',
    [r.rows[0]!.id],
  );
  // the message says why, e.g. a tool that is missing or too old
  expect({ status, meldung: status === 'ok' ? null : o.rows[0]!.meldung }).toEqual({
    status: 'ok',
    meldung: null,
  });
  return o.rows[0]!.ordner;
}

function entschluesseln(datei: string): Buffer {
  return execFileSync(
    'gpg',
    [
      '--homedir',
      join(pfad, '.gnupg'),
      '--batch',
      '--pinentry-mode',
      'loopback',
      '--passphrase',
      SCHLUESSEL,
      '--decrypt',
      datei,
    ],
    { stdio: ['ignore', 'pipe', 'ignore'] },
  );
}

beforeAll(async () => {
  db = await createTestDb();
  owner = new pg.Pool({
    connectionString: db.ownerUrl,
    max: 2,
    application_name: 'infobildschirme-sicherung',
  });
  const server = (await owner.query<{ v: string }>('SHOW server_version')).rows[0]!.v;
  try {
    geeignet =
      hauptversion(execFileSync(pgWerkzeug('pg_dump'), ['--version']).toString()) >=
      hauptversion(server);
    execFileSync('gpg', ['--version']);
  } catch {
    geeignet = false;
  }
  pfad = await mkdtemp(join(tmpdir(), 'sicherung-'));
  medien = await mkdtemp(join(tmpdir(), 'sicherung-medien-'));
  // invented object storage: checks the signature and keeps the objects
  s3 = createServer((req, res) => {
    const teile: Buffer[] = [];
    req.on('data', (d: Buffer) => teile.push(d));
    req.on('end', () => {
      const koerper = Buffer.concat(teile);
      const h = req.headers as Record<string, string>;
      const hash = createHash('sha256').update(koerper).digest('hex');
      const erwartet = signieren({
        methode: req.method!,
        pfad: decodeURIComponent(req.url!),
        headers: {
          host: h.host!,
          ...(req.method === 'PUT' ? { 'content-length': h['content-length']! } : {}),
        },
        payloadHash: h['x-amz-content-sha256']!,
        region: 'eu-test-1',
        zugriff: 'ZUGRIFF',
        geheim: 'GEHEIM',
        zeit: new Date(
          h['x-amz-date']!.replace(
            /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/,
            '$1-$2-$3T$4:$5:$6Z',
          ),
        ),
      });
      if (
        erwartet.authorization !== h.authorization ||
        (req.method === 'PUT' && hash !== h['x-amz-content-sha256'])
      ) {
        res.statusCode = 403;
        res.end('<Error><Code>SignatureDoesNotMatch</Code></Error>');
        return;
      }
      if (req.method === 'PUT') hochgeladen.set(req.url!, koerper);
      else hochgeladen.delete(req.url!);
      res.statusCode = req.method === 'PUT' ? 200 : 204;
      res.end();
    });
  });
  await new Promise<void>((r) => s3.listen(0, '127.0.0.1', r));
  const port = (s3.address() as { port: number }).port;
  k = {
    pfad,
    medien,
    datenbankUrl: db.ownerUrl,
    schluessel: SCHLUESSEL,
    s3: {
      endpoint: new URL(`http://127.0.0.1:${port}`),
      bucket: 'sicherung',
      region: 'eu-test-1',
      zugriff: 'ZUGRIFF',
      geheim: 'GEHEIM',
      praefix: 'test/',
    },
  };
});

afterAll(async () => {
  await owner?.end();
  await db?.drop();
  s3?.close();
  await rm(pfad, { recursive: true, force: true });
  await rm(medien, { recursive: true, force: true });
});

describe('Datensicherung', () => {
  it('voll, dann nur neue Dateien; verschlüsselt, mit info.json und Kopie außer Haus', async (t) => {
    if (!geeignet) t.skip();
    const a = await datei('Datei A');
    const erste = await lauf();
    const infoA = await infoLesen(pfad, erste);
    expect(infoA.umfang).toBe('voll');
    // encrypted: no plain text in the archive, readable with the passphrase
    const roh = await readFile(join(pfad, erste, DATEI_MEDIEN));
    expect(roh.includes(Buffer.from('Datei A'))).toBe(false);
    const tar = entschluesseln(join(pfad, erste, DATEI_MEDIEN));
    expect(tar.includes(Buffer.from('Datei A'))).toBe(true);
    expect(
      entschluesseln(join(pfad, erste, DATEI_DB))
        .subarray(0, 5)
        .toString(),
    ).toBe('PGDMP');
    expect(hochgeladen.has(`/sicherung/test/${erste}/${DATEI_DB}`)).toBe(true);
    expect(hochgeladen.has(`/sicherung/test/${erste}/${DATEI_INFO}`)).toBe(true);

    await datei('Datei B');
    const zweite = await lauf();
    const infoB = await infoLesen(pfad, zweite);
    expect(infoB.umfang).toBe('inkrementell');
    expect(infoB.basis).toEqual([erste, zweite]);
    const tarB = entschluesseln(join(pfad, zweite, DATEI_MEDIEN));
    expect(tarB.includes(Buffer.from('Datei B'))).toBe(true);
    expect(tarB.includes(Buffer.from('Datei A'))).toBe(false);
    const r = await owner.query<{ ausser_haus: boolean; dateien_anzahl: number }>(
      'SELECT ausser_haus, dateien_anzahl FROM sicherungen WHERE ordner = $1',
      [zweite],
    );
    expect(r.rows[0]).toEqual({ ausser_haus: true, dateien_anzahl: 1 });
    void a;
  });

  it('Zurückspielen: Datenbank und Dateien wie im Lauf', async (t) => {
    if (!geeignet) t.skip();
    const neu = await datei('Datei C');
    const ordner = await lauf();
    // damage: row deleted, file gone
    await owner.query('DELETE FROM dateien WHERE sha256 = $1', [neu]);
    await rm(dateiPfad(medien, neu));
    await owner.query("INSERT INTO standorte (kuerzel, name) VALUES ('spaeter', 'Später')");
    await wiederherstellen(
      { pfad, medien, datenbankUrl: db.ownerUrl, schluessel: SCHLUESSEL },
      ordner,
      () => undefined,
    );
    const nachher = await new pg.Pool({ connectionString: db.ownerUrl, max: 1 });
    try {
      expect((await nachher.query('SELECT 1 FROM dateien WHERE sha256 = $1', [neu])).rowCount).toBe(
        1,
      );
      expect(
        (await nachher.query("SELECT 1 FROM standorte WHERE kuerzel = 'spaeter'")).rowCount,
      ).toBe(0);
    } finally {
      await nachher.end();
    }
    expect((await stat(dateiPfad(medien, neu))).size).toBe(Buffer.byteLength('Datei C'));
  });

  it('Aufbewahrung: alte Läufe gehen lokal und außer Haus; geplant nur einmal am Tag', async (t) => {
    if (!geeignet) t.skip();
    await owner.query(
      `INSERT INTO einstellungen (schluessel, wert) VALUES ('sicherung', '{"aufbewahrung":3,"uhrzeit":"03:15"}')
       ON CONFLICT (schluessel) DO UPDATE SET wert = EXCLUDED.wert`,
    );
    for (let i = 0; i < 4; i++) {
      await datei(`Runde ${i}`);
      await lauf();
    }
    const ordner = (await readdir(pfad)).filter((n) => !n.startsWith('.'));
    const behalten = await owner.query<{ ordner: string }>(
      "SELECT ordner FROM sicherungen WHERE status = 'ok' ORDER BY nummer",
    );
    expect(ordner.sort()).toEqual(behalten.rows.map((r) => r.ordner).sort());
    // the oldest kept run is restorable: its base is there
    const aeltester = await infoLesen(pfad, behalten.rows[0]!.ordner);
    for (const b of aeltester.basis) expect(ordner).toContain(b);
    const weg = await owner.query<{ ordner: string }>(
      "SELECT ordner FROM sicherungen WHERE status = 'geloescht'",
    );
    expect(weg.rows.length).toBeGreaterThan(0);
    for (const w of weg.rows)
      expect(hochgeladen.has(`/sicherung/test/${w.ordner}/${DATEI_DB}`)).toBe(false);

    // scheduled: once a day from the set time (00:00 here), then not again the same day
    await owner.query(
      `UPDATE einstellungen SET wert = '{"aufbewahrung":3,"uhrzeit":"00:00"}' WHERE schluessel = 'sicherung'`,
    );
    expect(await sicherungPruefen(owner, k, new Date(), () => undefined)).toBe('ok');
    expect(await sicherungPruefen(owner, k, new Date(), () => undefined)).toBeNull();
  });

  it('ein Fehler (falsches Werkzeug) landet im Lauf und im Protokoll', async (t) => {
    if (!geeignet) t.skip();
    const r = await owner.query<{ id: string }>(
      "INSERT INTO sicherungen (art) VALUES ('kommando') RETURNING id",
    );
    expect(
      await sicherungAusfuehren(
        owner,
        { ...k, pgDump: 'gibt-es-nicht' },
        r.rows[0]!.id,
        () => undefined,
      ),
    ).toBe('fehler');
    const z = await owner.query<{ status: string; meldung: string }>(
      'SELECT status, meldung FROM sicherungen WHERE id = $1',
      [r.rows[0]!.id],
    );
    expect(z.rows[0]!.status).toBe('fehler');
    const log = await owner.query(
      "SELECT 1 FROM audit_log WHERE modul = 'sicherung' AND ergebnis = 'fehler'",
    );
    expect(log.rowCount).toBeGreaterThan(0);
  });
});
