// Further data sources (migration 0066): RLS per area, the app cannot write the state, the
// worker fetches with the token from its own directory and keeps the last good state.
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withContext } from '../../src/lib/server/db/context.ts';
import {
  abrufeBereinigen,
  abrufProtokoll,
  aendern,
  anlegen,
  datenquellenAbrufen,
  DatenquelleFehler,
  getDatenquelle,
  listDatenquellen,
  loeschen,
} from '../../src/lib/server/datenquellen.ts';
import type { Holer } from '../../src/lib/server/spielplan/holen.ts';
import { createTestDb, type TestDb } from './setup.ts';

let db: TestDb;
let a: string;
let b: string;
let geheimnisse: string;
const it_ = { id: '00000000-0000-4000-8000-000000000003', anzeigename: '[Name IT]' };
const als = <T>(bereiche: string[], fn: Parameters<typeof withContext<T>>[2], voll = false) =>
  withContext(db.appPool, { bereiche, voll, standorte: [] }, fn);
const eingabe = {
  name: 'Monitoring',
  adresse: 'https://monitoring.example.com/zabbix',
  geheimnis: 'zabbix-token',
  aktiv: true,
};

const zabbix: Holer = async (_url, o) => {
  const q = JSON.parse(o.body!);
  const ok = q.method === 'apiinfo.version' || o.kopf?.authorization === 'Bearer token-a';
  const result = {
    'apiinfo.version': '8.0.0',
    'host.get': '7',
    'problem.get': [{ severity: '3' }],
  }[q.method as string];
  return {
    status: 200,
    text: JSON.stringify(
      ok
        ? { jsonrpc: '2.0', id: q.id, result }
        : { jsonrpc: '2.0', id: q.id, error: { data: 'Not authorized.' } },
    ),
  };
};

beforeAll(async () => {
  db = await createTestDb();
  const r = await db.owner.query<{ id: string; kuerzel: string }>(
    'SELECT id, kuerzel FROM bereiche',
  );
  a = r.rows.find((x) => x.kuerzel === 'intern')!.id;
  b = r.rows.find((x) => x.kuerzel === 'oeffentlich')!.id;
  geheimnisse = await mkdtemp(join(tmpdir(), 'datenquellen-'));
  await writeFile(join(geheimnisse, 'zabbix-token'), 'token-a\n');
});

afterAll(async () => {
  await db?.drop();
});

describe('Datenquellen', () => {
  it('anlegen, RLS je Bereich, Adresse geprüft, Protokoll', async () => {
    const id = await als([a, b], (c) => anlegen(c, a, 'zabbix', eingabe, it_, null), true);
    expect(await als([b], (c) => listDatenquellen(c))).toEqual([]);
    const [d] = await als([a], (c) => listDatenquellen(c));
    expect(d).toMatchObject({
      id,
      kuerzel: expect.stringMatching(/^D-\d{2}/),
      art: 'zabbix',
      bereich: 'Intern',
    });
    await expect(
      als([a], (c) =>
        anlegen(c, a, 'zabbix', { ...eingabe, adresse: 'https://x:y@example.com' }, it_, null),
      ),
    ).rejects.toThrow(DatenquelleFehler);
    await expect(
      als([a], (c) =>
        anlegen(c, a, 'zabbix', { ...eingabe, adresse: 'http://169.254.169.254/' }, it_, null),
      ),
    ).rejects.toThrow(DatenquelleFehler);
    // the app cannot write the state
    await expect(
      als([a], (c) => c.query("UPDATE datenquellen SET stand = '{}' WHERE id = $1", [id])),
    ).rejects.toThrow(/permission denied/);
    // another area cannot create in this one
    await expect(als([b], (c) => anlegen(c, a, 'zabbix', eingabe, it_, null))).rejects.toThrow(
      /row-level security/,
    );
    const log = await db.owner.query<{ aktion: string }>(
      "SELECT aktion FROM audit_log WHERE aktion LIKE 'datenquelle_%' ORDER BY id",
    );
    expect(log.rows.map((x) => x.aktion)).toEqual(['datenquelle_angelegt']);
  });

  it('der Worker ruft ab, ein Fehler behält den letzten guten Stand', async () => {
    const [d] = await als([a], (c) => listDatenquellen(c));
    expect(await datenquellenAbrufen(db.jobsPool, { geheimnisse, holer: zabbix })).toEqual({
      ok: 1,
      fehler: 0,
    });
    let jetzt = (await als([a], (c) => getDatenquelle(c, d!.id)))!;
    expect(jetzt.stand).toEqual({ version: '8.0.0', hosts: 7, probleme: [0, 0, 0, 1, 0, 0] });
    expect(jetzt.letzter_fehler).toBeNull();
    // wrong token: own message, state stays
    await writeFile(join(geheimnisse, 'falsch'), 'token-b');
    await als([a], (c) => aendern(c, jetzt, { ...eingabe, geheimnis: 'falsch' }, it_, null));
    expect(await datenquellenAbrufen(db.jobsPool, { geheimnisse, holer: zabbix })).toEqual({
      ok: 0,
      fehler: 1,
    });
    jetzt = (await als([a], (c) => getDatenquelle(c, d!.id)))!;
    expect(jetzt.letzter_fehler).toBe('Zabbix lehnt die Anmeldung ab: Token prüfen.');
    expect(jetzt.stand?.hosts).toBe(7);
    // the name of the secret cannot leave the directory
    await expect(
      als([a], (c) =>
        aendern(c, jetzt, { ...eingabe, geheimnis: '../db_owner_password' }, it_, null),
      ),
    ).rejects.toThrow(/check/);
    const p = await als([a], (c) => abrufProtokoll(c, d!.id));
    expect(p.map((x) => x.ergebnis)).toEqual(['fehler', 'ok']);
    expect(await als([b], (c) => abrufProtokoll(c, d!.id))).toEqual([]);
    // switched off: not fetched
    await als([a], (c) => aendern(c, jetzt, { ...eingabe, aktiv: false }, it_, null));
    expect(await datenquellenAbrufen(db.jobsPool, { geheimnisse, holer: zabbix })).toEqual({
      ok: 0,
      fehler: 0,
    });
  });

  it('Protokoll nach 14 Tagen weg, Löschen nimmt es mit', async () => {
    const [d] = await als([a], (c) => listDatenquellen(c));
    await db.owner.query(
      "UPDATE datenquellen_abrufe SET zeit = now() - interval '15 days' WHERE ergebnis = 'ok'",
    );
    expect(await abrufeBereinigen(db.jobsPool)).toBe(1);
    await als([a], (c) => loeschen(c, d!, it_, null));
    expect((await db.owner.query('SELECT 1 FROM datenquellen_abrufe')).rowCount).toBe(0);
  });
});
