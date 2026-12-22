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
import {
  addVorlage,
  createPlaylist,
  getPlaylist,
  getZabbixFolie,
  InhaltFehler,
  removeFolie,
  updateVorlage,
} from '../../src/lib/server/inhalte.ts';
import {
  kartenHosts,
  katalogGruppen,
  katalogTunnel,
  katalogHosts,
  katalogItems,
  nutzung,
} from '../../src/lib/server/datenquellen.ts';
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
  const antwort = (result: unknown) => ({
    status: 200,
    text: JSON.stringify({ jsonrpc: '2.0', id: q.id, result }),
  });
  // bottlenecks (0.119.0): exact keys of the OS templates
  if (q.method === 'item.get' && q.params.filter?.key_) {
    return antwort([
      {
        key_: 'system.cpu.util',
        lastvalue: '42',
        lastclock: String(Math.floor(Date.now() / 1000) - 30),
        hosts: [{ name: 'Server A' }],
      },
    ]);
  }
  if (q.method === 'hostgroup.get') {
    return antwort([{ groupid: '2', name: 'Server', hosts: [{ hostid: '10' }, { hostid: '11' }] }]);
  }
  // network views: items by key prefix, site from the host tag
  if (q.method === 'item.get' && q.params.search?.key_) {
    return antwort([
      {
        hostid: '10',
        key_: 'sdwan_health.state[fgVWLHealthCheckLinkState.1]',
        lastvalue: '0',
        lastclock: String(Math.floor(Date.now() / 1000) - 30),
        hosts: [{ hostid: '10', name: 'Router A' }],
        tags: [
          { tag: 'health-check', value: 'Internet' },
          { tag: 'interface', value: 'wan1' },
        ],
      },
      {
        hostid: '10',
        key_: 'system.cpu.util[fgSysCpuUsage.0]',
        lastvalue: '23',
        lastclock: String(Math.floor(Date.now() / 1000) - 30),
        hosts: [{ hostid: '10', name: 'Router A' }],
      },
      {
        hostid: '10',
        key_: 'wc.conn.status[fgWcWtpSessionConnectionState.1]',
        lastvalue: '1',
        lastclock: String(Math.floor(Date.now() / 1000) - 30),
        hosts: [{ hostid: '10', name: 'Router A' }],
        tags: [{ tag: 'access-point', value: 'AP 1' }],
      },
      {
        hostid: '10',
        key_: 'vpn.tunnel.status[fgVpnTunEntStatus.1]',
        lastvalue: '2',
        lastclock: String(Math.floor(Date.now() / 1000) - 30),
        hosts: [{ hostid: '10', name: 'Router A' }],
        tags: [{ tag: 'tunnel', value: 'zu-standort-b' }],
      },
    ]);
  }
  if (q.method === 'host.get' && q.params.selectTags) {
    return antwort([{ hostid: '10', tags: [{ tag: 'standort', value: 'Standort A' }] }]);
  }
  if (q.method === 'host.get' && !q.params.countOutput) {
    return {
      status: 200,
      text: JSON.stringify({
        jsonrpc: '2.0',
        id: q.id,
        result: [
          { hostid: '10', name: 'Router A' },
          { hostid: '11', name: 'Server A' },
        ],
      }),
    };
  }
  if (q.method === 'trigger.get' && q.params.limit === 20_000) {
    // the state per host for maps: one problem „Hoch“ on Server A
    return {
      status: 200,
      text: JSON.stringify({
        jsonrpc: '2.0',
        id: q.id,
        result: [{ priority: '4', hosts: [{ hostid: '11' }] }],
      }),
    };
  }
  const ok = q.method === 'apiinfo.version' || o.kopf?.authorization === 'Bearer token-a';
  const result = {
    'apiinfo.version': '8.0.0',
    'host.get': '7',
    'problem.get': [{ objectid: '1', severity: '3', name: 'Problem A', clock: '1800000000' }],
    'trigger.get': [{ triggerid: '1', hosts: [{ name: 'Server A' }] }],
    'item.get': [
      {
        itemid: '101',
        name: 'CPU-Last',
        key_: 'cpu',
        units: '%',
        value_type: '0',
        hosts: [{ name: 'Server A' }],
      },
      {
        itemid: '102',
        name: 'Freier Speicher',
        key_: 'mem',
        units: 'B',
        value_type: '3',
        hosts: [{ name: 'Server A' }],
      },
    ],
    'history.get': [
      { itemid: '101', clock: String(Math.floor(Date.now() / 1000) - 60), value: '42.5' },
    ],
    'trend.get': [],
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
    expect(jetzt.stand).toEqual({
      version: '8.0.0',
      hosts: 7,
      probleme: [0, 0, 0, 1, 0, 0],
      top: [
        {
          name: 'Problem A',
          host: 'Server A',
          schweregrad: 3,
          seit: new Date(1800000000_000).toISOString(),
        },
      ],
    });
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

  it('Zabbix-Folie: nur eine Quelle des eigenen Bereichs, genutzte Quelle nicht löschbar', async () => {
    const eigen = await als([a], (c) => anlegen(c, a, 'zabbix', eingabe, it_, null));
    const d = { id: eigen };
    const fremd = await als([b], (c) => anlegen(c, b, 'zabbix', eingabe, it_, null));
    const { id: pl } = await als([a], (c) =>
      createPlaylist(c, { bereichId: a, name: 'IT-Übersicht', ausrichtung: 'quer' }, it_, null),
    );
    const z = { vorlage: 'zabbix' as const, ansicht: 'uebersicht' as const, titel: null };
    // a source of another area: refused, the foreign key would refuse it too
    await expect(
      als([a], (c) => addVorlage(c, pl, { ...z, quelle: fremd }, it_, null)),
    ).rejects.toThrow(InhaltFehler);
    await expect(
      db.owner.query(
        `INSERT INTO folien (bereich_id, art, vorlage, einstellungen, dauer_ms, datenquelle_id)
         VALUES ($1, 'vorlage', 'zabbix', '{}', 15000, $2)`,
        [a, fremd],
      ),
    ).rejects.toThrow(/folien_datenquelle_fk/);
    // a Zabbix slide without a source is refused by the table
    await expect(
      db.owner.query(
        `INSERT INTO folien (bereich_id, art, vorlage, einstellungen, dauer_ms)
         VALUES ($1, 'vorlage', 'zabbix', '{}', 15000)`,
        [a],
      ),
    ).rejects.toThrow(/folien_datenquelle_check/);

    const { id: folie } = await als([a], (c) =>
      addVorlage(c, pl, { ...z, quelle: d.id }, it_, null),
    );
    expect(await als([a], (c) => getZabbixFolie(c, pl, folie))).toMatchObject({
      quelle: d.id,
      titel: '',
    });
    await als([a], (c) =>
      updateVorlage(c, pl, folie, { ...z, quelle: d.id, titel: 'Netz' }, it_, null),
    );
    const p = (await als([a], (c) => getPlaylist(c, pl)))!;
    expect(p.folienliste[0]).toMatchObject({ vorlage: 'zabbix', datenquelle: 'Monitoring' });
    expect(p.folienliste[0]!.einstellungen).toEqual({ ansicht: 'uebersicht', titel: 'Netz' });

    expect(await als([a], (c) => nutzung(c, d.id))).toEqual([
      expect.objectContaining({ id: pl, name: 'IT-Übersicht', folien: 1 }),
    ]);
    const quelle = (await als([a], (c) => getDatenquelle(c, d.id)))!;
    await expect(als([a], (c) => loeschen(c, quelle, it_, null))).rejects.toThrow(
      /„IT-Übersicht“ zeigen diese Datenquelle/,
    );
    await als([a], (c) => removeFolie(c, pl, folie, it_, null));
    expect(await als([a], (c) => nutzung(c, d.id))).toEqual([]);
  });

  it('Statistik: Katalog alle 15 Minuten, Reihen nur für genutzte Werte, Live-Daten mit Reihen', async () => {
    const quelle = await als([a], (c) =>
      anlegen(c, a, 'zabbix', { ...eingabe, name: 'Statistik' }, it_, null),
    );
    const { id: pl } = await als([a], (c) =>
      createPlaylist(c, { bereichId: a, name: 'IT-Werte', ausrichtung: 'quer' }, it_, null),
    );
    const st = {
      vorlage: 'zabbix' as const,
      quelle,
      ansicht: 'statistik' as const,
      titel: null,
      items: ['101'],
      zeitraum: '24h' as const,
    };
    // before the first fetch the catalog is empty: no value can be chosen
    await expect(als([a], (c) => addVorlage(c, pl, st, it_, null))).rejects.toThrow(
      /Einen der Werte gibt es in Zabbix nicht mehr/,
    );
    await datenquellenAbrufen(db.jobsPool, { geheimnisse, holer: zabbix });
    expect(await als([a], (c) => katalogHosts(c, quelle))).toEqual(['Server A']);
    expect(
      (await als([a], (c) => katalogItems(c, quelle, { host: 'Server A' }))).map((i) => i.name),
    ).toEqual(['CPU-Last', 'Freier Speicher']);
    // another area sees nothing of the catalog
    expect(await als([b], (c) => katalogHosts(c, quelle))).toEqual([]);

    const { id: folie } = await als([a], (c) => addVorlage(c, pl, st, it_, null));
    await datenquellenAbrufen(db.jobsPool, { geheimnisse, holer: zabbix });
    const r = await db.owner.query<{
      itemid: string;
      zeitraum: string;
      punkte: [number, number][];
    }>('SELECT itemid, zeitraum, punkte FROM datenquellen_reihen WHERE datenquelle_id = $1', [
      quelle,
    ]);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ itemid: '101', zeitraum: '24h' });
    expect(r.rows[0]!.punkte[0]![1]).toBe(42.5);
    // the app cannot write series or the catalog
    await expect(
      als([a], (c) =>
        c.query('DELETE FROM datenquellen_reihen WHERE datenquelle_id = $1', [quelle]),
      ),
    ).rejects.toThrow(/permission denied/);

    // another period: the old series goes
    await als([a], (c) =>
      updateVorlage(c, pl, folie, { ...st, items: ['102'], zeitraum: '7d' }, it_, null),
    );
    await datenquellenAbrufen(db.jobsPool, { geheimnisse, holer: zabbix });
    const neu = await db.owner.query<{ itemid: string; zeitraum: string }>(
      'SELECT itemid, zeitraum FROM datenquellen_reihen WHERE datenquelle_id = $1',
      [quelle],
    );
    expect(neu.rows).toEqual([{ itemid: '102', zeitraum: '7d' }]);
    expect(await als([a], (c) => getZabbixFolie(c, pl, folie))).toMatchObject({
      ansicht: 'statistik',
      items: ['102'],
      zeitraum: '7d',
    });
    await als([a], (c) => removeFolie(c, pl, folie, it_, null));
  });

  it('Karte: Host-Katalog, Zustand je Host nur mit Karte, Hintergrund aus dem eigenen Bereich', async () => {
    const quelle = await als([a], (c) =>
      anlegen(c, a, 'zabbix', { ...eingabe, name: 'Karte' }, it_, null),
    );
    const { id: pl } = await als([a], (c) =>
      createPlaylist(c, { bereichId: a, name: 'IT-Netz', ausrichtung: 'quer' }, it_, null),
    );
    await datenquellenAbrufen(db.jobsPool, { geheimnisse, holer: zabbix });
    expect(await als([a], (c) => kartenHosts(c, quelle))).toEqual([
      { hostid: '10', name: 'Router A' },
      { hostid: '11', name: 'Server A' },
    ]);
    expect(await als([b], (c) => kartenHosts(c, quelle))).toEqual([]);
    // without a map no state per host
    const ohne = (await als([a], (c) => getDatenquelle(c, quelle)))!;
    expect(ohne.stand?.hoststatus).toBeUndefined();

    const karte = {
      format: 'quer' as const,
      hintergrund: null,
      knoten: [
        { id: 'k1', hostid: '10', beschriftung: null, x: 10, y: 20 },
        { id: 'k2', hostid: '11', beschriftung: 'Datenbank', x: 60, y: 40 },
      ],
      verbindungen: [{ von: 'k1', nach: 'k2' }],
    };
    const e = { vorlage: 'zabbix' as const, quelle, ansicht: 'karte' as const, titel: null, karte };
    // a background of another area is refused
    await db.owner.query(
      `INSERT INTO dateien (sha256, groesse, mime) VALUES ($1, 10, 'image/webp') ON CONFLICT DO NOTHING`,
      ['e'.repeat(64)],
    );
    const m = await db.owner.query<{ id: string }>(
      `INSERT INTO medien (bereich_id, name, art, original, status) VALUES ($1, 'Plan', 'bild', $2, 'fertig')
       RETURNING id`,
      [b, 'e'.repeat(64)],
    );
    await db.owner.query(
      `INSERT INTO medien_varianten (medium_id, art, sha256) VALUES ($1, 'quer', $2)`,
      [m.rows[0]!.id, 'e'.repeat(64)],
    );
    await expect(
      als([a], (c) =>
        addVorlage(c, pl, { ...e, karte: { ...karte, hintergrund: m.rows[0]!.id } }, it_, null),
      ),
    ).rejects.toThrow(/Dieses Bild gibt es nicht im Format/);

    const { id: folie } = await als([a], (c) => addVorlage(c, pl, e, it_, null));
    expect((await als([a], (c) => getZabbixFolie(c, pl, folie)))?.karte).toEqual(karte);
    await datenquellenAbrufen(db.jobsPool, { geheimnisse, holer: zabbix });
    const mit = (await als([a], (c) => getDatenquelle(c, quelle)))!;
    expect(mit.stand?.hoststatus).toEqual({ '10': -1, '11': 4 });
    await als([a], (c) => removeFolie(c, pl, folie, it_, null));
  });

  it('WAN: Netzdaten nur mit WAN-Folie', async () => {
    const quelle = await als([a], (c) =>
      anlegen(c, a, 'zabbix', { ...eingabe, name: 'WAN' }, it_, null),
    );
    const { id: pl } = await als([a], (c) =>
      createPlaylist(c, { bereichId: a, name: 'IT-WAN', ausrichtung: 'quer' }, it_, null),
    );
    await datenquellenAbrufen(db.jobsPool, { geheimnisse, holer: zabbix });
    expect((await als([a], (c) => getDatenquelle(c, quelle)))!.stand?.wan).toBeUndefined();

    const e = { vorlage: 'zabbix' as const, quelle, ansicht: 'wan' as const, titel: null };
    const { id: folie } = await als([a], (c) => addVorlage(c, pl, e, it_, null));
    expect(await als([a], (c) => getZabbixFolie(c, pl, folie))).toMatchObject({ ansicht: 'wan' });
    await datenquellenAbrufen(db.jobsPool, { geheimnisse, holer: zabbix });
    const mit = (await als([a], (c) => getDatenquelle(c, quelle)))!;
    expect(mit.stand?.wan).toEqual([
      {
        name: 'Router A',
        standort: 'Standort A',
        leitungen: [],
        pruefungen: [
          {
            name: 'Internet',
            leitungen: [{ name: 'wan1', lebt: true, latenz: null, jitter: null, verlust: null }],
          },
        ],
      },
    ]);
    await als([a], (c) => removeFolie(c, pl, folie, it_, null));
  });

  it('Firewalls: Werte und Zustand nur mit Firewall-Folie', async () => {
    const quelle = await als([a], (c) =>
      anlegen(c, a, 'zabbix', { ...eingabe, name: 'Firewalls' }, it_, null),
    );
    const { id: pl } = await als([a], (c) =>
      createPlaylist(c, { bereichId: a, name: 'IT-Firewalls', ausrichtung: 'quer' }, it_, null),
    );
    await datenquellenAbrufen(db.jobsPool, { geheimnisse, holer: zabbix });
    expect((await als([a], (c) => getDatenquelle(c, quelle)))!.stand?.firewalls).toBeUndefined();

    const e = { vorlage: 'zabbix' as const, quelle, ansicht: 'firewalls' as const, titel: null };
    const { id: folie } = await als([a], (c) => addVorlage(c, pl, e, it_, null));
    await datenquellenAbrufen(db.jobsPool, { geheimnisse, holer: zabbix });
    const mit = (await als([a], (c) => getDatenquelle(c, quelle)))!;
    expect(mit.stand?.firewalls).toEqual([
      {
        name: 'Router A',
        standort: 'Standort A',
        grad: -1,
        cpu: 23,
        speicher: null,
        platte: null,
        sitzungen: null,
        laufzeit: null,
        ha: null,
      },
    ]);
    // the WAN data stays away without a WAN slide
    expect(mit.stand?.wan).toBeUndefined();
    await als([a], (c) => removeFolie(c, pl, folie, it_, null));
  });

  it('WLAN: Access Points nur mit WLAN-Folie', async () => {
    const quelle = await als([a], (c) =>
      anlegen(c, a, 'zabbix', { ...eingabe, name: 'WLAN' }, it_, null),
    );
    const { id: pl } = await als([a], (c) =>
      createPlaylist(c, { bereichId: a, name: 'IT-WLAN', ausrichtung: 'quer' }, it_, null),
    );
    await datenquellenAbrufen(db.jobsPool, { geheimnisse, holer: zabbix });
    expect((await als([a], (c) => getDatenquelle(c, quelle)))!.stand?.wlan).toBeUndefined();
    const e = { vorlage: 'zabbix' as const, quelle, ansicht: 'wlan' as const, titel: null };
    const { id: folie } = await als([a], (c) => addVorlage(c, pl, e, it_, null));
    await datenquellenAbrufen(db.jobsPool, { geheimnisse, holer: zabbix });
    expect((await als([a], (c) => getDatenquelle(c, quelle)))!.stand?.wlan).toEqual({
      standorte: [
        {
          name: 'Standort A',
          online: 0,
          gesamt: 1,
          unbekannt: 0,
          geraete: null,
          ein: null,
          aus: null,
          auffaellig: [{ name: 'AP 1', grund: 'unten' }],
          auffaelligAnzahl: 1,
        },
      ],
      unten: [{ name: 'AP 1', standort: 'Standort A', grund: 'unten' }],
      online: 0,
      gesamt: 1,
      geraete: null,
      ein: null,
      aus: null,
      top: [],
      // no point without a number of devices
      verlauf: [],
    });
    await als([a], (c) => removeFolie(c, pl, folie, it_, null));
  });

  it('Host-Gruppen und Engpässe: Katalog, Auswahl geprüft, Stand je Auswahl', async () => {
    const quelle = await als([a], (c) =>
      anlegen(c, a, 'zabbix', { ...eingabe, name: 'Gruppen' }, it_, null),
    );
    const { id: pl } = await als([a], (c) =>
      createPlaylist(c, { bereichId: a, name: 'IT-Gruppen', ausrichtung: 'quer' }, it_, null),
    );
    await datenquellenAbrufen(db.jobsPool, { geheimnisse, holer: zabbix });
    expect(await als([a], (c) => katalogGruppen(c, quelle))).toEqual([
      { groupid: '2', name: 'Server' },
    ]);
    expect(await als([b], (c) => katalogGruppen(c, quelle))).toEqual([]);
    const ohne = (await als([a], (c) => getDatenquelle(c, quelle)))!.stand;
    expect(ohne?.gruppen).toBeUndefined();
    expect(ohne?.engpaesse).toBeUndefined();

    const g = { vorlage: 'zabbix' as const, quelle, ansicht: 'gruppen' as const, titel: null };
    await expect(
      als([a], (c) => addVorlage(c, pl, { ...g, gruppen: ['9'] }, it_, null)),
    ).rejects.toThrow(/Host-Gruppen gibt es in Zabbix nicht mehr/);
    const { id: f1 } = await als([a], (c) => addVorlage(c, pl, { ...g, gruppen: [] }, it_, null));
    const { id: f2 } = await als([a], (c) =>
      addVorlage(c, pl, { ...g, ansicht: 'engpaesse', gruppen: ['2'] }, it_, null),
    );
    expect(await als([a], (c) => getZabbixFolie(c, pl, f2))).toMatchObject({
      ansicht: 'engpaesse',
      gruppen: ['2'],
    });
    // „Netzwerk“ (0.127.0): same choice of groups, its own stand
    const { id: f3 } = await als([a], (c) =>
      addVorlage(c, pl, { ...g, ansicht: 'netz', gruppen: ['2'] }, it_, null),
    );
    await datenquellenAbrufen(db.jobsPool, { geheimnisse, holer: zabbix });
    const mit = (await als([a], (c) => getDatenquelle(c, quelle)))!.stand;
    expect(mit?.gruppen).toEqual([
      { id: '2', name: 'Server', hosts: 2, ok: 1, schwere: [0, 0, 0, 0, 1, 0] },
    ]);
    expect(mit?.engpaesse).toEqual({
      '2': { cpu: [{ host: 'Server A', wert: 42 }], speicher: [], platte: [] },
    });
    // the mock has one host with a site and no port values
    expect(mit?.netz).toEqual({
      '2': {
        geraete: 1,
        erreichbar: 1,
        ohneDaten: 1,
        unten: [],
        standorte: [{ name: 'Standort A', geraete: 1, erreichbar: 1, unten: [], uplink: null }],
        ports: [],
        fehler: { anzahl: 0, liste: [] },
        betrieb: { oben: 0, gesamt: 0 },
      },
    });
    await als([a], (c) => removeFolie(c, pl, f1, it_, null));
    await als([a], (c) => removeFolie(c, pl, f2, it_, null));
    await als([a], (c) => removeFolie(c, pl, f3, it_, null));
  });

  it('Standorte: Tunnel-Katalog, Zuordnung von Hand, Stand nur mit Folie', async () => {
    const quelle = await als([a], (c) =>
      anlegen(c, a, 'zabbix', { ...eingabe, name: 'Standorte' }, it_, null),
    );
    const { id: pl } = await als([a], (c) =>
      createPlaylist(c, { bereichId: a, name: 'IT-Standorte', ausrichtung: 'quer' }, it_, null),
    );
    await datenquellenAbrufen(db.jobsPool, { geheimnisse, holer: zabbix });
    expect(await als([a], (c) => katalogTunnel(c, quelle))).toEqual([
      { firewall: 'Router A', tunnel: 'zu-standort-b', standort: 'Standort A' },
    ]);
    expect(await als([b], (c) => katalogTunnel(c, quelle))).toEqual([]);
    expect((await als([a], (c) => getDatenquelle(c, quelle)))!.stand?.standorte).toBeUndefined();

    const zuordnung = [{ firewall: 'Router A', tunnel: 'zu-standort-b', ziel: 'Standort B' }];
    const e = { vorlage: 'zabbix' as const, quelle, ansicht: 'standorte' as const, titel: null };
    const { id: folie } = await als([a], (c) => addVorlage(c, pl, { ...e, zuordnung }, it_, null));
    expect(await als([a], (c) => getZabbixFolie(c, pl, folie))).toMatchObject({
      ansicht: 'standorte',
      zuordnung,
    });
    await datenquellenAbrufen(db.jobsPool, { geheimnisse, holer: zabbix });
    expect((await als([a], (c) => getDatenquelle(c, quelle)))!.stand?.standorte).toEqual({
      tunnel: [
        { firewall: 'Router A', standort: 'Standort A', tunnel: 'zu-standort-b', oben: true },
      ],
      orte: ['Standort A'],
      // the mock has no trends and no interfaces
      stundenAb: expect.any(String),
      wocheAb: expect.any(String),
      schnittstellen: [],
    });
    await als([a], (c) => removeFolie(c, pl, folie, it_, null));
  });
});
