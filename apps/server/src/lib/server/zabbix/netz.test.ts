import { describe, expect, it } from 'vitest';
import type { Holer } from '../spielplan/holen.ts';
import {
  engpaesseHolen,
  engpassSchluessel,
  gruppenBauen,
  gruppenHolen,
  firewallsBauen,
  firewallsHolen,
  itemsHolen,
  netzBauen,
  netzHolen,
  NETZ_ALT_S,
  standorteBauen,
  standorteHolenAlle,
  ausfallStunden,
  bitRunden,
  schnittstelleFuer,
  stundenRaster,
  WOCHE_STUNDEN,
  wlanVerlaufFortschreiben,
  WLAN_VERLAUF_DAUER_S,
  wanBauen,
  wanHolen,
  wlanBauen,
  wlanHolen,
  type NetzItem,
} from './netz.ts';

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

describe('Zabbix-Netz: Firewalls', () => {
  const fw = (
    hostid: string,
    key: string,
    wert: number | null,
    tags: Record<string, string> = {},
  ) => item(hostid, key, wert, tags);

  it('Werte je Firewall, Platte aus belegt/gesamt, HA mit Mitgliedern', () => {
    const items = [
      fw('10', 'system.cpu.util[fgSysCpuUsage.0]', 23),
      fw('10', 'vm.memory.util[memoryUsedPercentage.0]', 61),
      fw('10', 'vfs.fs.used[fgSysDiskUsage.0]', 40),
      fw('10', 'vfs.fs.total[fgSysDiskCapacity.0]', 100),
      fw('10', 'net.ipv4.sessions[fgSysSesCount.0]', 48210),
      fw('10', 'system.uptime[fgSysUpTime.0]', 3_542_400),
      fw('10', 'ha.mode[fgHaSystemMode.0]', 3),
      fw('10', 'ha.sync.status[fgHaStatsSyncStatus.1]', 1, { member: '1' }),
      fw('10', 'ha.sync.status[fgHaStatsSyncStatus.2]', 0, { member: '2' }),
      // without the CPU item no firewall
      fw('20', 'vm.memory.util[memoryUsedPercentage.0]', 10),
      // without HA items and with unknown values
      fw('30', 'system.cpu.util[fgSysCpuUsage.0]', 120),
      fw('30', 'vfs.fs.used[fgSysDiskUsage.0]', 5),
    ];
    const f = firewallsBauen(items, new Map([['10', 'Standort A']]), { '10': 4, '30': -1 });
    expect(f).toEqual([
      {
        name: 'Firewall 10',
        standort: 'Standort A',
        grad: 4,
        cpu: 23,
        speicher: 61,
        platte: 40,
        sitzungen: 48210,
        laufzeit: 3_542_400,
        ha: { modus: 'aktiv-passiv', mitglieder: 2, synchron: 1 },
      },
      {
        name: 'Firewall 30',
        standort: null,
        grad: -1,
        cpu: 100,
        speicher: null,
        platte: null,
        sitzungen: null,
        laufzeit: null,
        ha: null,
      },
    ]);
    // without state of the hosts: unknown
    expect(firewallsBauen(items, new Map(), null)[0]!.grad).toBeNull();
  });

  it('holt Items, Standorte und den Zustand nur der Firewalls', async () => {
    const h = holer({
      'item.get': [
        {
          hostid: '10',
          key_: 'system.cpu.util[fgSysCpuUsage.0]',
          lastvalue: '5',
          lastclock: frisch,
          hosts: [{ hostid: '10', name: 'Firewall A' }],
        },
      ],
      'host.get': [{ hostid: '10', tags: [{ tag: 'standort', value: 'Standort B' }] }],
    });
    const gefragt: string[][] = [];
    const f = await firewallsHolen(z, {
      holer: h,
      jetzt,
      status: async (hosts) => {
        gefragt.push(hosts.map((x) => x.hostid));
        return { '10': 2 };
      },
    });
    expect(gefragt).toEqual([['10']]);
    expect(f[0]).toMatchObject({ name: 'Firewall A', standort: 'Standort B', grad: 2, cpu: 5 });
  });
});

describe('Zabbix-Netz: WLAN', () => {
  const ap = (
    hostid: string,
    nr: number,
    name: string,
    status: number | null,
    geraete?: number,
  ) => [
    item(hostid, `wc.conn.status[fgWcWtpSessionConnectionState.${nr}]`, status, {
      'access-point': name,
    }),
    ...(geraete === undefined
      ? []
      : [
          item(hostid, `wc.clients.num[fgWcWtpSessionWtpStationCount.${nr}]`, geraete, {
            'access-point': name,
          }),
        ]),
  ];

  it('je Standort, unten, doppelte APs zählen einmal mit dem besten Zustand', () => {
    const items = [
      ...ap('10', 1, 'AP 1', 2, 30),
      ...ap('10', 2, 'AP 2', 1, 0),
      ...ap('10', 3, 'AP 3', 3),
      ...ap('10', 4, 'AP 4', null),
      // the same AP (same index = serial) seen by a second controller: online there
      ...ap('11', 2, 'AP 2', 4, 5),
      ...ap('20', 9, 'AP 9', 1),
      // without the name tag no AP
      item('20', 'wc.conn.status[fgWcWtpSessionConnectionState.7]', 2),
    ];
    const w = wlanBauen(
      items,
      new Map([
        ['10', 'Standort A'],
        ['11', 'Standort A'],
        ['20', null],
      ]),
    );
    expect(w).toEqual({
      standorte: [
        {
          name: 'Standort A',
          online: 2,
          gesamt: 4,
          unbekannt: 1,
          geraete: 35,
          ein: null,
          aus: null,
          auffaellig: [{ name: 'AP 3', grund: 'firmware' }],
          auffaelligAnzahl: 1,
        },
        {
          name: null,
          online: 0,
          gesamt: 1,
          unbekannt: 0,
          geraete: null,
          ein: null,
          aus: null,
          auffaellig: [{ name: 'AP 9', grund: 'unten' }],
          auffaelligAnzahl: 1,
        },
      ],
      unten: [
        { name: 'AP 3', standort: 'Standort A', grund: 'firmware' },
        { name: 'AP 9', standort: null, grund: 'unten' },
      ],
      online: 2,
      gesamt: 5,
      geraete: 35,
      ein: null,
      aus: null,
      top: [
        { name: 'AP 1', standort: 'Standort A', geraete: 30, ein: null, aus: null },
        { name: 'AP 2', standort: 'Standort A', geraete: 5, ein: null, aus: null },
      ],
    });
  });

  it('APs mit gleichem Ende des Index bleiben getrennt (Index = ID als OID-Zeichenkette)', () => {
    // „AP-11“ and „AP-21“: the last number of the index is the same character code
    const oid = (s: string) => `${s.length}.${[...s].map((c) => c.charCodeAt(0)).join('.')}`;
    const items = ['AP-11', 'AP-21', 'AP-31'].flatMap((name, i) => [
      item('10', `wc.conn.status[fgWcWtpSessionConnectionState.${oid(name)}]`, i === 0 ? 1 : 2, {
        'access-point': name,
      }),
      item('10', `wc.clients.num[fgWcWtpSessionWtpStationCount.${oid(name)}]`, 10 * (i + 1), {
        'access-point': name,
      }),
    ]);
    const w = wlanBauen(items, new Map([['10', 'Standort A']]));
    expect(w.gesamt).toBe(3);
    expect(w.online).toBe(2);
    expect(w.geraete).toBe(60);
    expect(w.unten).toEqual([{ name: 'AP-11', standort: 'Standort A', grund: 'unten' }]);
  });

  it('gleiche AP-Namen an verschiedenen Standorten bleiben getrennt (0.123.1)', () => {
    const oid = (s: string) => `1.${s.length}.${[...s].map((c) => c.charCodeAt(0)).join('.')}`;
    const ap = (hostid: string, serie: string, name: string, zustand: number, geraete: number) => [
      item(hostid, `wc.conn.status[fgWcWtpSessionConnectionState.${oid(serie)}]`, zustand, {
        'access-point': name,
      }),
      item(hostid, `wc.clients.num[fgWcWtpSessionWtpStationCount.${oid(serie)}]`, geraete, {
        'access-point': name,
      }),
    ];
    const w = wlanBauen(
      [
        ...ap('10', 'SERIE-A1', 'AP01', 2, 4),
        ...ap('10', 'SERIE-A2', 'AP02', 2, 6),
        // HA member of site A: the same APs, counted once
        ...ap('11', 'SERIE-A1', 'AP01', 2, 4),
        ...ap('20', 'SERIE-B1', 'AP01', 2, 3),
        ...ap('20', 'SERIE-B2', 'AP02', 1, 0),
      ],
      new Map([
        ['10', 'Standort A'],
        ['11', 'Standort A'],
        ['20', 'Standort B'],
      ]),
    );
    expect(w.gesamt).toBe(4);
    expect(w.online).toBe(3);
    expect(w.standorte.map((s) => [s.name, s.online, s.gesamt, s.geraete])).toEqual([
      ['Standort A', 2, 2, 10],
      ['Standort B', 1, 2, 3],
    ]);
    expect(w.unten).toEqual([{ name: 'AP02', standort: 'Standort B', grund: 'unten' }]);
  });

  it('ohne Access Points leer', async () => {
    const h = holer({ 'item.get': [], 'host.get': [] });
    expect(await wlanHolen(z, { holer: h, jetzt })).toEqual({
      standorte: [],
      unten: [],
      online: 0,
      gesamt: 0,
      geraete: null,
      ein: null,
      aus: null,
      top: [],
    });
  });

  it('Verkehr je Standort und gesamt, Last ab 80/90 % auffällig, nur bei APs online (0.121.0)', () => {
    const ap = (nr: number, name: string, werte: Record<string, number>) =>
      Object.entries(werte).map(([k, v]) =>
        item('10', `${k}[x.${nr}]`, v, { 'access-point': name }),
      );
    const w = wlanBauen(
      [
        ...ap(1, 'AP 1', {
          'wc.conn.status': 2,
          'wc.rate.in': 1e8,
          'wc.rate.out': 2e7,
          'wc.cpu.usage': 92,
          'wc.mem.usage': 40,
        }),
        ...ap(2, 'AP 2', { 'wc.conn.status': 2, 'wc.rate.in': 5e7, 'wc.mem.usage': 84 }),
        ...ap(3, 'AP 3', { 'wc.conn.status': 1, 'wc.cpu.usage': 99 }),
        ...ap(4, 'AP 4', { 'wc.conn.status': 2, 'wc.cpu.usage': 79.9 }),
      ],
      new Map([['10', 'Standort A']]),
    );
    expect(w.ein).toBe(1.5e8);
    expect(w.aus).toBe(2e7);
    expect(w.standorte[0]).toMatchObject({
      ein: 1.5e8,
      auffaelligAnzahl: 3,
      auffaellig: [
        { name: 'AP 3', grund: 'unten' },
        { name: 'AP 1', grund: 'kritisch', art: 'cpu', wert: 92 },
        { name: 'AP 2', grund: 'hoch', art: 'speicher', wert: 84 },
      ],
    });
  });
});

describe('Zabbix-Netz: Host-Gruppen und Engpässe', () => {
  it('Gruppen: nur überwachte Hosts, schwerster Grad je Host, leere Gruppen fallen weg', async () => {
    const h = holer({
      'hostgroup.get': [
        {
          groupid: '2',
          name: 'Server',
          hosts: [{ hostid: '10' }, { hostid: '11' }, { hostid: '12' }],
        },
        { groupid: '3', name: 'Leer', hosts: [{ hostid: '99' }] },
        { groupid: 'x', name: 'Kaputt', hosts: [] },
      ],
    });
    const g = await gruppenHolen(z, h);
    expect(g.map((x) => x.name)).toEqual(['Leer', 'Server']);
    expect(gruppenBauen(g, { '10': -1, '11': 5, '12': 4 })).toEqual([
      { id: '2', name: 'Server', hosts: 3, ok: 1, schwere: [0, 0, 0, 0, 1, 1] },
    ]);
  });

  it('Engpässe: Top 5 je Art, Linux- und Windows-Schlüssel, Platte mit Dateisystem, Gruppen-Filter', async () => {
    const gesehen: { methode: string; params: Record<string, unknown> }[] = [];
    const roh = (host: string, key_: string, lastvalue: string, fs?: string) => ({
      key_,
      lastvalue,
      lastclock: frisch,
      hosts: [{ name: host }],
      tags: fs ? [{ tag: 'filesystem', value: fs }] : [],
    });
    const h: Holer = async (_url, o) => {
      const a = JSON.parse(o.body!);
      gesehen.push({ methode: a.method, params: a.params });
      const result = a.params.filter
        ? [
            ...Array.from({ length: 7 }, (_, i) =>
              roh(`Server ${i}`, 'system.cpu.util', String(10 * i)),
            ),
            roh('Server A', 'vm.memory.util', '76'),
            roh('Server B', 'vm.memory.size[pused]', '88.5'),
            { ...roh('Alt', 'system.cpu.util', '99'), lastclock: '1' },
          ]
        : [
            roh('Server E', 'vfs.fs.dependent.size[D:,pused]', '97', 'D:'),
            roh('Server B', 'vfs.fs.dependent.size[/var,pused]', '91', '/var'),
            roh('Server B', 'vfs.fs.dependent.size[/var,free]', '1'),
          ];
      return { status: 200, text: JSON.stringify({ jsonrpc: '2.0', id: a.id, result }) };
    };
    const e = await engpaesseHolen(z, ['7', '3'], { holer: h, jetzt });
    expect(e.cpu.map((x) => [x.host, x.wert])).toEqual([
      ['Server 6', 60],
      ['Server 5', 50],
      ['Server 4', 40],
      ['Server 3', 30],
      ['Server 2', 20],
    ]);
    expect(e.speicher).toEqual([
      { host: 'Server B', wert: 88.5 },
      { host: 'Server A', wert: 76 },
    ]);
    expect(e.platte).toEqual([
      { host: 'Server E', fs: 'D:', wert: 97 },
      { host: 'Server B', fs: '/var', wert: 91 },
    ]);
    expect(gesehen.every((g) => JSON.stringify(g.params.groupids) === '["7","3"]')).toBe(true);
    expect(gesehen.find((g) => g.params.search)?.params).toMatchObject({
      search: { key_: 'vfs.fs.dependent.size[*,pused]' },
      searchWildcardsEnabled: true,
    });
    expect(engpassSchluessel(['7', '3', '7'])).toBe('3,7');
    expect(engpassSchluessel(undefined)).toBe('');
  });
});

describe('Zabbix-Netz: Standort-Verbindungen', () => {
  it('Tunnel je Firewall mit Zustand, Standort aus dem Host-Tag, doppelte einmal', () => {
    const t = (hostid: string, nr: number, name: string, wert: number | null) =>
      item(hostid, `vpn.tunnel.status[fgVpnTunEntStatus.${nr}]`, wert, { tunnel: name });
    const s = standorteBauen(
      [
        t('10', 1, 'zu-standort-b', 2),
        t('10', 2, 'zu-standort-c', 1),
        t('10', 2, 'zu-standort-c', 1),
        t('20', 1, 'zu-standort-a', null),
        item('20', 'vpn.tunnel.status[fgVpnTunEntStatus.9]', 2),
      ],
      new Map([
        ['10', 'Standort A'],
        ['20', 'Standort B'],
      ]),
    );
    expect(s).toEqual({
      tunnel: [
        { firewall: 'Firewall 10', standort: 'Standort A', tunnel: 'zu-standort-b', oben: true },
        { firewall: 'Firewall 10', standort: 'Standort A', tunnel: 'zu-standort-c', oben: false },
        { firewall: 'Firewall 20', standort: 'Standort B', tunnel: 'zu-standort-a', oben: null },
      ],
      orte: ['Standort A', 'Standort B'],
    });
  });
});

describe('Verlauf (0.125.0)', () => {
  it('WLAN: meiste Geräte, höchstens 5, ohne APs ohne Geräte', () => {
    const items = ['AP01', 'AP02', 'AP03', 'AP04', 'AP05', 'AP06', 'AP07'].flatMap((name, i) => [
      item('10', `wc.conn.status[x.${i}]`, 2, { 'access-point': name }),
      item('10', `wc.clients.num[x.${i}]`, i === 6 ? 0 : 10 + i, { 'access-point': name }),
      item('10', `wc.rate.in[x.${i}]`, 1000 * i, { 'access-point': name }),
    ]);
    const w = wlanBauen(items, new Map([['10', 'Standort A']]));
    expect(w.top!.map((t) => [t.name, t.geraete])).toEqual([
      ['AP06', 15],
      ['AP05', 14],
      ['AP04', 13],
      ['AP03', 12],
      ['AP02', 11],
    ]);
    expect(w.top![0]).toMatchObject({ standort: 'Standort A', ein: 5000, aus: null });
  });

  it('WLAN-Verlauf: alle 5 Minuten ein Punkt, älter als 24 Std. fällt weg, ohne Zahl bleibt er', () => {
    const t = 1_800_000_000;
    let v = wlanVerlaufFortschreiben(undefined, 10, t);
    expect(v).toEqual([[t, 10]]);
    v = wlanVerlaufFortschreiben(v, 12, t + 60);
    expect(v).toEqual([[t, 10]]);
    v = wlanVerlaufFortschreiben(v, 12, t + 300);
    expect(v).toEqual([
      [t, 10],
      [t + 300, 12],
    ]);
    expect(wlanVerlaufFortschreiben(v, null, t + 900)).toEqual(v);
    expect(wlanVerlaufFortschreiben(v, 5, t + WLAN_VERLAUF_DAUER_S + 400)).toEqual([
      [t + WLAN_VERLAUF_DAUER_S + 400, 5],
    ]);
    // garbage from an old stand is dropped
    expect(wlanVerlaufFortschreiben([['x', 1], [t, -1], 'y'], 3, t)).toEqual([[t, 3]]);
  });

  it('Ausfall je Stunde aus dem Trend (1 = unten, 2 = oben) und den Werten der laufenden Stunde', () => {
    const jetztS = Date.parse('2026-12-16T10:30:00Z') / 1000;
    const { ab, aktuell } = stundenRaster(jetztS);
    expect(aktuell - ab).toBe(23 * 3600);
    const s = ausfallStunden(
      [
        { clock: ab, avg: 2 },
        { clock: ab + 3600, avg: 1.75 },
        { clock: ab + 2 * 3600, avg: 1 },
      ],
      [
        { clock: aktuell + 60, wert: 2 },
        { clock: aktuell + 120, wert: 1 },
        { clock: aktuell + 180, wert: 2 },
        { clock: aktuell + 240, wert: 2 },
      ],
      jetztS,
    );
    expect(s).toHaveLength(24);
    expect(s.slice(0, 4)).toEqual([0, 15, 60, null]);
    // a quarter of 30 minutes so far
    expect(s[23]).toBe(8);
  });

  it('Schnittstelle eines Tunnels: gleicher Name, sonst längster Anfang', () => {
    expect(schnittstelleFuer('VPN-B', ['vpn-b', 'vpn'])).toBe('vpn-b');
    expect(schnittstelleFuer('vpn-b_p2', ['vpn', 'vpn-b', 'wan1'])).toBe('vpn-b');
    expect(schnittstelleFuer('zu-a', ['wan1', 'zu'])).toBeNull();
  });

  it('Standorte: 7 Tage je Tunnel und Verkehr der Tunnel-Schnittstelle (0.133.0)', async () => {
    const jetztS = Math.floor(jetzt / 1000);
    const { ab, aktuell } = stundenRaster(jetztS, WOCHE_STUNDEN);
    const ab24 = stundenRaster(jetztS).ab;
    const gesehen: { methode: string; params: Record<string, unknown> }[] = [];
    const h: Holer = async (_url, o) => {
      const a = JSON.parse(o.body!);
      gesehen.push({ methode: a.method, params: a.params });
      const tunnel = [
        {
          itemid: '501',
          hostid: '10',
          key_: 'vpn.tunnel.status[fgVpnTunEntStatus.1]',
          lastvalue: '2',
          lastclock: String(jetztS - 30),
          hosts: [{ hostid: '10', name: 'Firewall A' }],
          tags: [{ tag: 'tunnel', value: 'zu-standort-b_p2' }],
        },
      ];
      const ifs = [
        {
          itemid: '601',
          hostid: '10',
          key_: 'net.if.in[ifHCInOctets.7]',
          lastvalue: '4000000',
          lastclock: String(jetztS - 30),
          hosts: [{ hostid: '10', name: 'Firewall A' }],
          tags: [{ tag: 'interface', value: 'zu-standort-b' }],
        },
        {
          itemid: '602',
          hostid: '10',
          key_: 'net.if.out[ifHCOutOctets.7]',
          lastvalue: '1000000',
          lastclock: String(jetztS - 30),
          hosts: [{ hostid: '10', name: 'Firewall A' }],
          tags: [{ tag: 'interface', value: 'zu-standort-b' }],
        },
      ];
      const result =
        a.method === 'item.get'
          ? (a.params.search.key_ as string[])[0]!.startsWith('vpn.')
            ? tunnel
            : ifs
          : a.method === 'host.get'
            ? [{ hostid: '10', tags: [{ tag: 'standort', value: 'Standort A' }] }]
            : a.method === 'trend.get'
              ? [
                  // first day of the week, and the first of the last 24 hours
                  { itemid: '501', clock: String(ab + 3600), value_avg: '1.5' },
                  { itemid: '501', clock: String(ab24), value_avg: '1' },
                  { itemid: '601', clock: String(ab), value_avg: '2000000' },
                  { itemid: '601', clock: String(ab24), value_avg: '3012345.8333333' },
                ]
              : [{ itemid: '501', clock: String(aktuell + 10), value: '2' }];
      return { status: 200, text: JSON.stringify({ jsonrpc: '2.0', id: a.id, result }) };
    };
    const s = await standorteHolenAlle(z, { holer: h, jetzt });
    const t = s.tunnel[0]!;
    expect(t.woche).toHaveLength(WOCHE_STUNDEN);
    expect(t.woche!.slice(0, 2)).toEqual([null, 30]);
    expect(t.woche![WOCHE_STUNDEN - 1]).toBe(0);
    // players before 0.133.0: the last 24 hours of the week
    expect(t.stunden).toEqual(t.woche!.slice(-24));
    expect(t.stunden![0]).toBe(60);
    expect(t.schnittstelle).toBe('zu-standort-b');
    expect(s.wocheAb).toBe(new Date(ab * 1000).toISOString());
    expect(s.stundenAb).toBe(new Date(ab24 * 1000).toISOString());
    expect(gesehen.find((g) => g.methode === 'trend.get')?.params.time_from).toBe(ab);
    expect(s.schnittstellen).toEqual([
      {
        firewall: 'Firewall A',
        name: 'zu-standort-b',
        ein: 4e6,
        aus: 1e6,
        verlaufEin: [3010000, ...Array(22).fill(null), 4e6],
        verlaufAus: [...Array(23).fill(null), 1e6],
        wocheEin: [2e6, ...Array(143).fill(null), 3010000, ...Array(22).fill(null), 4e6],
        wocheAus: [...Array(167).fill(null), 1e6],
      },
    ]);
    // the average with many decimals arrives rounded (0.133.5): `3012345.8333333` → 3010000
    expect(s.schnittstellen![0]!.verlaufEin[0]).toBe(3010000);
    // interfaces only of the firewalls with tunnels
    expect(
      gesehen.find((g) => g.methode === 'item.get' && g.params.hostids)?.params.hostids,
    ).toEqual(['10']);
  });

  it('Standorte: ein Fehler beim Verlauf lässt den Zustand stehen', async () => {
    const h: Holer = async (_url, o) => {
      const a = JSON.parse(o.body!);
      if (a.method === 'trend.get') {
        return {
          status: 200,
          text: JSON.stringify({ jsonrpc: '2.0', id: a.id, error: { message: 'No permissions' } }),
        };
      }
      const result =
        a.method === 'item.get'
          ? (a.params.search.key_ as string[])[0]!.startsWith('vpn.')
            ? [
                {
                  itemid: '501',
                  hostid: '10',
                  key_: 'vpn.tunnel.status[fgVpnTunEntStatus.1]',
                  lastvalue: '1',
                  lastclock: String(Math.floor(jetzt / 1000) - 30),
                  hosts: [{ hostid: '10', name: 'Firewall A' }],
                  tags: [{ tag: 'tunnel', value: 't1' }],
                },
              ]
            : []
          : [];
      return { status: 200, text: JSON.stringify({ jsonrpc: '2.0', id: a.id, result }) };
    };
    const log: string[] = [];
    const s = await standorteHolenAlle(z, { holer: h, jetzt, log: (m) => log.push(m) });
    expect(s.tunnel).toHaveLength(1);
    expect(s.tunnel[0]!.oben).toBe(false);
    expect(s.tunnel[0]!.stunden).toBeUndefined();
    expect(log[0]).toContain('Verlauf der Tunnel');
  });
});

describe('Netzwerk (0.127.0)', () => {
  const hosts = [
    { hostid: '1', name: 'Core-Switch A', standort: 'Standort A' },
    { hostid: '2', name: 'Switch A 2.OG', standort: 'Standort A' },
    { hostid: '3', name: 'Core-Switch B', standort: 'Standort B' },
    { hostid: '4', name: 'Switch ohne Ort', standort: null },
  ];
  const port = (
    hostid: string,
    nr: number,
    werte: { ein?: number; aus?: number; speed?: number; status?: number; fehler?: number },
    beschreibung = '',
  ): NetzItem[] => {
    const tags = {
      interface: `ge-0/${nr}`,
      ...(beschreibung ? { description: beschreibung } : {}),
    };
    const l: NetzItem[] = [];
    if (werte.ein !== undefined)
      l.push(item(hostid, `net.if.in[ifHCInOctets.${nr}]`, werte.ein, tags));
    if (werte.aus !== undefined)
      l.push(item(hostid, `net.if.out[ifHCOutOctets.${nr}]`, werte.aus, tags));
    if (werte.speed !== undefined)
      l.push(item(hostid, `net.if.speed[ifHighSpeed.${nr}]`, werte.speed, tags));
    if (werte.status !== undefined)
      l.push(item(hostid, `net.if.status[ifOperStatus.${nr}]`, werte.status, tags));
    if (werte.fehler !== undefined)
      l.push(item(hostid, `net.if.in.errors[ifInErrors.${nr}]`, werte.fehler, tags));
    return l;
  };

  it('Erreichbarkeit, Uplink je Standort, Ports, Fehler und Ports in Betrieb', () => {
    const n = netzBauen(hosts, [
      item('1', 'icmpping', 1),
      item('2', 'icmpping', 0),
      item('2', 'zabbix[host,snmp,available]', 1),
      item('3', 'zabbix[host,snmp,available]', 2),
      ...port('1', 1, { ein: 6.2e9, aus: 1e9, speed: 1e10, status: 1 }, 'Uplink Core'),
      ...port('1', 2, { ein: 1e8, aus: 9.5e8, speed: 1e9, status: 1, fehler: 0.5 }),
      ...port('1', 3, { status: 2 }),
      ...port('3', 1, { ein: 1e9, aus: 7.8e9, speed: 1e10, status: 1 }, 'uplink 1'),
      ...port('3', 2, { ein: 5e8, speed: 0, status: 1, fehler: 0 }, 'Uplink 2'),
      ...port('4', 7, { ein: 1e6, speed: 1e9, status: 1, fehler: 2 }),
    ]);
    expect(n).toMatchObject({ geraete: 4, erreichbar: 3, ohneDaten: 2 });
    expect(n.unten).toEqual([{ name: 'Switch A 2.OG', standort: 'Standort A' }]);
    expect(n.standorte).toEqual([
      {
        name: 'Standort A',
        geraete: 2,
        erreichbar: 1,
        unten: ['Switch A 2.OG'],
        uplink: { geraet: 'Core-Switch A', port: 'Uplink Core', prozent: 62, speed: 1e10 },
      },
      {
        name: 'Standort B',
        geraete: 1,
        erreichbar: 1,
        unten: [],
        uplink: { geraet: 'Core-Switch B', port: 'uplink 1', prozent: 78, speed: 1e10 },
      },
      { name: null, geraete: 1, erreichbar: 1, unten: [], uplink: null },
    ]);
    expect(n.ports.map((p) => [p.geraet, p.port, Math.round(p.prozent)])).toEqual([
      ['Core-Switch A', 'ge-0/2', 95],
      ['Core-Switch B', 'uplink 1', 78],
      ['Core-Switch A', 'Uplink Core', 62],
      ['Switch ohne Ort', 'ge-0/7', 0],
    ]);
    expect(n.fehler).toEqual({
      anzahl: 2,
      liste: [
        { geraet: 'Switch ohne Ort', port: 'ge-0/7' },
        { geraet: 'Core-Switch A', port: 'ge-0/2' },
      ],
    });
    expect(n.betrieb).toEqual({ oben: 5, gesamt: 6 });
  });

  it('holt Hosts der Gruppen, dann Erreichbarkeit und Ports nur dieser Hosts', async () => {
    const gesehen: { methode: string; params: Record<string, unknown> }[] = [];
    const jetztS = String(Math.floor(jetzt / 1000) - 30);
    const n = await netzHolen(z, ['5'], {
      jetzt,
      holer: holer(
        {
          'host.get': [
            {
              hostid: '1',
              name: 'Core-Switch A',
              tags: [{ tag: 'Standort', value: 'Standort A' }],
            },
          ],
          'item.get': [
            {
              hostid: '1',
              key_: 'icmpping',
              lastvalue: '1',
              lastclock: jetztS,
              hosts: [{ hostid: '1', name: 'Core-Switch A' }],
            },
            {
              hostid: '1',
              key_: 'icmppingloss',
              lastvalue: '100',
              lastclock: jetztS,
              hosts: [{ hostid: '1', name: 'Core-Switch A' }],
            },
          ],
        },
        gesehen,
      ),
    });
    expect(gesehen[0]).toMatchObject({ methode: 'host.get', params: { groupids: ['5'] } });
    expect(gesehen.filter((g) => g.methode === 'item.get').map((g) => g.params.hostids)).toEqual([
      ['1'],
      ['1'],
    ]);
    expect(n).toMatchObject({ geraete: 1, erreichbar: 1, ohneDaten: 0 });
    expect(n.standorte[0]!.name).toBe('Standort A');
    expect(await netzHolen(z, [], { holer: holer({ 'host.get': [] }) })).toMatchObject({
      geraete: 0,
      standorte: [],
    });
  });
});

describe('bitRunden', () => {
  it('rundet auf drei Stellen und ganze bit/s (0.133.5)', () => {
    expect(bitRunden(null)).toBeNull();
    expect(bitRunden(Number.NaN)).toBeNull();
    expect(bitRunden(-5)).toBe(0);
    expect(bitRunden(999.6)).toBe(1000);
    expect(bitRunden(123.4)).toBe(123);
    expect(bitRunden(12345678.8333333)).toBe(12300000);
    expect(bitRunden(1.2349e9)).toBe(1230000000);
    expect(JSON.stringify(bitRunden(98765432.123456))).toBe('98800000');
  });
});
