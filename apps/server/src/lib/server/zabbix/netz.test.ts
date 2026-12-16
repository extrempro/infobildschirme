import { describe, expect, it } from 'vitest';
import type { Holer } from '../spielplan/holen.ts';
import { itemsHolen, NETZ_ALT_S, wanBauen, wanHolen, type NetzItem } from './netz.ts';

const z = { adresse: 'https://monitoring.example.com', token: 'geheim' };
const jetzt = Date.parse('2026-12-16T10:00:00Z');
const frisch = String(jetzt / 1000 - 60);

function holer(
  antworten: Record<string, unknown>,
  gesehen: { methode: string; params: Record<string, unknown> }[] = [],
): Holer {
  return async (_url, o) => {
    const a = JSON.parse(o.body!);
    gesehen.push({ methode: a.method, params: a.params });
    return {
      status: 200,
      text: JSON.stringify({ jsonrpc: '2.0', id: a.id, result: antworten[a.method] }),
    };
  };
}

const item = (
  hostid: string,
  key: string,
  wert: number | null,
  tags: Record<string, string> = {},
): NetzItem => ({
  hostid,
  host: `Firewall ${hostid}`,
  key,
  wert,
  tags,
});

describe('Zabbix-Netz: Items', () => {
  it('sucht nach Schlüssel-Anfängen, alte Werte zählen als unbekannt', async () => {
    const gesehen: { methode: string; params: Record<string, unknown> }[] = [];
    const h = holer(
      {
        'item.get': [
          {
            hostid: '10',
            key_: 'net.if.status[ifOperStatus.3]',
            lastvalue: '1',
            lastclock: frisch,
            hosts: [{ hostid: '10', name: 'Firewall A\u0007' }],
            tags: [{ tag: 'Interface', value: 'wan1' }],
          },
          {
            hostid: '10',
            key_: 'net.if.in[ifHCInOctets.3]',
            lastvalue: '5000',
            lastclock: String(jetzt / 1000 - NETZ_ALT_S - 1),
            hosts: [{ hostid: '10', name: 'Firewall A' }],
          },
          { hostid: '10', key_: 'system.cpu.util', lastvalue: '5', lastclock: frisch },
          { hostid: 'x; drop', key_: 'net.if.in[1]', lastvalue: '1', lastclock: frisch },
        ],
      },
      gesehen,
    );
    const i = await itemsHolen(z, ['net.if.'], { holer: h, jetzt });
    expect(i).toEqual([
      {
        hostid: '10',
        host: 'Firewall A',
        key: 'net.if.status[ifOperStatus.3]',
        wert: 1,
        tags: { interface: 'wan1' },
      },
      { hostid: '10', host: 'Firewall A', key: 'net.if.in[ifHCInOctets.3]', wert: null, tags: {} },
    ]);
    expect(gesehen[0]!.params).toMatchObject({
      search: { key_: ['net.if.'] },
      searchByAny: true,
      startSearch: true,
      monitored: true,
    });
  });
});

describe('Zabbix-Netz: Internet und WAN', () => {
  const sd = (hc: string, ifn: string, art: string, wert: number | null, nr: number) =>
    item('10', `sdwan_health.${art}[fgVWLHealthCheckLink.${nr}]`, wert, {
      'health-check': hc,
      interface: ifn,
    });
  const ifc = (ifn: string, nr: number, art: string, wert: number | null, desc = '') =>
    item('10', `net.if.${art}[if.${nr}]`, wert, { interface: ifn, description: desc });

  it('Leitungen sind die Schnittstellen der Prüfungen, Prüfungen je Leitung', () => {
    const items = [
      sd('Internet', 'wan1', 'state', 0, 1),
      sd('Internet', 'wan1', 'latency', 12, 1),
      sd('Internet', 'wan1', 'jitter', 1, 1),
      sd('Internet', 'wan1', 'loss', 0, 1),
      sd('Internet', 'wan2', 'state', 1, 2),
      ifc('wan1', 3, 'status', 1, 'Glasfaser'),
      ifc('wan1', 3, 'in', 4e8),
      ifc('wan1', 3, 'out', 1e8),
      ifc('wan1', 3, 'speed', 1e9),
      ifc('wan2', 4, 'status', 2),
      ifc('lan', 5, 'status', 1),
      // a firewall without SD-WAN does not appear
      item('20', 'net.if.status[if.1]', 1, { interface: 'wan1' }),
    ];
    const w = wanBauen(items, new Map([['10', 'Standort A']]));
    expect(w).toEqual([
      {
        name: 'Firewall 10',
        standort: 'Standort A',
        leitungen: [
          {
            name: 'wan1',
            beschreibung: 'Glasfaser',
            oben: true,
            ein: 4e8,
            aus: 1e8,
            bandbreite: 1e9,
          },
          { name: 'wan2', beschreibung: '', oben: false, ein: null, aus: null, bandbreite: null },
        ],
        pruefungen: [
          {
            name: 'Internet',
            leitungen: [
              { name: 'wan1', lebt: true, latenz: 12, jitter: 1, verlust: 0 },
              { name: 'wan2', lebt: false, latenz: null, jitter: null, verlust: null },
            ],
          },
        ],
      },
    ]);
  });

  it('holt Items und Standorte der Firewalls', async () => {
    const h = holer({
      'item.get': [
        {
          hostid: '10',
          key_: 'sdwan_health.state[x.1]',
          lastvalue: '0',
          lastclock: frisch,
          hosts: [{ hostid: '10', name: 'Firewall A' }],
          tags: [
            { tag: 'health-check', value: 'Internet' },
            { tag: 'interface', value: 'wan1' },
          ],
        },
      ],
      'host.get': [{ hostid: '10', tags: [{ tag: 'Standort', value: 'Standort B' }] }],
    });
    const w = await wanHolen(z, { holer: h, jetzt });
    expect(w[0]).toMatchObject({ name: 'Firewall A', standort: 'Standort B' });
    expect(w[0]!.pruefungen[0]!.leitungen[0]!.lebt).toBe(true);
  });
});
