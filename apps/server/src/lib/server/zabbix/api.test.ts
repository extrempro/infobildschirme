import { describe, expect, it } from 'vitest';
import { HolenFehler, type Holer } from '../spielplan/holen.ts';
import {
  endpunkt,
  hostsHolen,
  hoststatusHolen,
  katalogHolen,
  reihenHolen,
  rufen,
  standHolen,
  verdichten,
  ZabbixFehler,
} from './api.ts';

const z = { adresse: 'https://monitoring.example.com/zabbix', token: 'geheim' };

function holer(
  antworten: Record<string, unknown>,
  gesehen: { methode: string; auth?: string }[] = [],
): Holer {
  return async (_url, o) => {
    const anfrage = JSON.parse(o.body!);
    gesehen.push({ methode: anfrage.method, auth: o.kopf?.authorization });
    const a = antworten[anfrage.method];
    if (a instanceof Error) throw a;
    return {
      status: 200,
      text: JSON.stringify({ jsonrpc: '2.0', id: anfrage.id, ...(a as object) }),
    };
  };
}

describe('Zabbix-API', () => {
  it('Endpunkt mit und ohne api_jsonrpc.php', () => {
    expect(endpunkt('https://monitoring.example.com/zabbix/')).toBe(
      'https://monitoring.example.com/zabbix/api_jsonrpc.php',
    );
    expect(endpunkt('https://monitoring.example.com/api_jsonrpc.php?x=1')).toBe(
      'https://monitoring.example.com/api_jsonrpc.php',
    );
  });

  it('Stand: Version ohne Token, Hosts und Probleme mit Bearer-Token', async () => {
    const gesehen: { methode: string; auth?: string }[] = [];
    const s = await standHolen(
      z,
      holer(
        {
          'apiinfo.version': { result: '8.0.1' },
          'host.get': { result: '42' },
          'problem.get': {
            result: [
              {
                objectid: '11',
                severity: '5',
                name: 'Platte\u0007 fast voll',
                clock: '1797000000',
              },
              { objectid: '12', severity: '2', name: 'Last hoch', clock: '1797000100' },
              { objectid: '12', severity: '2', name: 'Last hoch', clock: '1797000200' },
              // trigger disabled or host not monitored: the web interface hides it
              { objectid: '13', severity: '4', name: 'Gelöst, Trigger aus', clock: '1797000300' },
              { objectid: 'x', severity: '5' },
            ],
          },
          'trigger.get': {
            result: [
              { triggerid: '11', hosts: [{ name: 'Server A' }] },
              { triggerid: '12', hosts: [{ name: 'Server B' }] },
            ],
          },
        },
        gesehen,
      ),
    );
    expect(s).toEqual({
      version: '8.0.1',
      hosts: 42,
      probleme: [0, 0, 2, 0, 0, 1],
      top: [
        {
          name: 'Platte fast voll',
          host: 'Server A',
          schweregrad: 5,
          seit: new Date(1797000000_000).toISOString(),
        },
        {
          name: 'Last hoch',
          host: 'Server B',
          schweregrad: 2,
          seit: new Date(1797000200_000).toISOString(),
        },
        {
          name: 'Last hoch',
          host: 'Server B',
          schweregrad: 2,
          seit: new Date(1797000100_000).toISOString(),
        },
      ],
    });
    expect(gesehen).toEqual([
      { methode: 'apiinfo.version', auth: undefined },
      { methode: 'host.get', auth: 'Bearer geheim' },
      { methode: 'problem.get', auth: 'Bearer geheim' },
      { methode: 'trigger.get', auth: 'Bearer geheim' },
    ]);
  });

  it('Fehler werden zu eigenen Meldungen, ohne Rohtext von Zabbix', async () => {
    const mit = (error: object) => holer({ 'host.get': { error } });
    await expect(
      rufen(
        z,
        'host.get',
        {},
        { holer: mit({ code: -32602, message: 'Invalid params.', data: 'Not authorized.' }) },
      ),
    ).rejects.toThrow('Token prüfen');
    await expect(
      rufen(
        z,
        'host.get',
        {},
        {
          holer: mit({
            code: -32500,
            message: 'Application error.',
            data: 'No permissions to call "host.get".',
          }),
        },
      ),
    ).rejects.toThrow('Der Rolle fehlt der API-Zugriff');
    await expect(
      rufen(
        z,
        'host.get',
        {},
        { holer: mit({ code: -1, message: 'x', data: 'irgendwas intern' }) },
      ),
    ).rejects.toThrow(/^Zabbix meldet einen Fehler bei host.get\.$/);
    const keinJson: Holer = async () => ({ status: 200, text: '<html>' });
    await expect(rufen(z, 'host.get', {}, { holer: keinJson })).rejects.toThrow(ZabbixFehler);
    const weg: Holer = async () => {
      throw new HolenFehler('Zieladresse der API ist nicht erlaubt');
    };
    await expect(rufen(z, 'host.get', {}, { holer: weg })).rejects.toThrow(
      'Zieladresse von Zabbix ist nicht erlaubt',
    );
    const verboten: Holer = async () => ({ status: 403, text: '' });
    await expect(rufen(z, 'host.get', {}, { holer: verboten })).rejects.toThrow('Token prüfen');
  });
});

describe('Zabbix-Statistik', () => {
  it('Katalog: nur Zahlen-Items, aufgelöste Namen, sortiert nach Host', async () => {
    const k = await katalogHolen(
      z,
      holer({
        'item.get': {
          result: [
            {
              itemid: '2',
              name: 'Last $1',
              name_resolved: 'Last 1 min',
              key_: 'cpu',
              units: '%',
              value_type: '0',
              hosts: [{ name: 'Server B' }],
            },
            {
              itemid: '1',
              name: 'Freier Speicher',
              key_: 'mem',
              units: 'B',
              value_type: '3',
              hosts: [{ name: 'Server A' }],
            },
            {
              itemid: '3',
              name: 'Text',
              key_: 'txt',
              value_type: '4',
              hosts: [{ name: 'Server A' }],
            },
            { itemid: 'x', name: 'Kaputt', value_type: '0' },
          ],
        },
      }),
    );
    expect(k).toEqual([
      {
        itemid: '1',
        host: 'Server A',
        name: 'Freier Speicher',
        schluessel: 'mem',
        einheit: 'B',
        wertart: 3,
      },
      {
        itemid: '2',
        host: 'Server B',
        name: 'Last 1 min',
        schluessel: 'cpu',
        einheit: '%',
        wertart: 0,
      },
    ]);
  });

  it('verdichten: Mittel je Abschnitt, leere Abschnitte fallen weg', () => {
    expect(
      verdichten(
        [
          [0, 1],
          [1, 3],
          [5, 10],
          [99, NaN],
          [200, 7],
        ],
        0,
        8,
        4,
      ),
    ).toEqual([
      [1, 2],
      [5, 10],
    ]);
  });

  it('Reihen: Verlauf je Wertart, Trends für 7 Tage', async () => {
    const jetzt = 1_800_000_000_000;
    const bis = jetzt / 1000;
    const gesehen: { methode: string; auth?: string }[] = [];
    const anfragen: unknown[] = [];
    const h: Holer = async (_url, o) => {
      const a = JSON.parse(o.body!);
      gesehen.push({ methode: a.method });
      anfragen.push(a.params);
      const result =
        a.method === 'trend.get'
          ? [{ itemid: '1', clock: String(bis - 3600), value_avg: '4.5' }]
          : a.params.history === 0
            ? [{ itemid: '2', clock: String(bis - 60), value: '12.5' }]
            : [{ itemid: '1', clock: String(bis - 120), value: '1024' }];
      return { status: 200, text: JSON.stringify({ jsonrpc: '2.0', id: a.id, result }) };
    };
    const items = [
      { itemid: '1', wertart: 3 as const },
      { itemid: '2', wertart: 0 as const },
    ];
    const r = await reihenHolen(z, items, '24h', { holer: h, jetzt });
    expect(gesehen.map((g) => g.methode)).toEqual(['history.get', 'history.get']);
    expect(anfragen[0]).toMatchObject({ history: 0, itemids: ['2'], time_from: bis - 86400 });
    expect(r.get('1')).toHaveLength(1);
    expect(r.get('1')![0]![1]).toBe(1024);
    expect(r.get('2')![0]![1]).toBe(12.5);

    gesehen.length = 0;
    const w = await reihenHolen(z, items, '7d', { holer: h, jetzt });
    expect(gesehen.map((g) => g.methode)).toEqual(['trend.get']);
    expect(w.get('1')![0]![1]).toBe(4.5);
    expect(w.get('2')).toEqual([]);
  });
});

describe('Zabbix-Karte', () => {
  it('Hosts und schwerster Schweregrad je Host', async () => {
    const h = holer({
      'host.get': {
        result: [
          { hostid: '2', host: 'srv-b', name: 'Server B' },
          { hostid: '1', host: 'router', name: '' },
          { hostid: 'x', name: 'Kaputt' },
        ],
      },
      'trigger.get': {
        result: [
          { priority: '2', hosts: [{ hostid: '2' }] },
          { priority: '4', hosts: [{ hostid: '2' }, { hostid: '99' }] },
        ],
      },
    });
    const hosts = await hostsHolen(z, h);
    expect(hosts).toEqual([
      { hostid: '1', name: 'router' },
      { hostid: '2', name: 'Server B' },
    ]);
    expect(await hoststatusHolen(z, hosts, h)).toEqual({ '1': -1, '2': 4 });
  });
});
