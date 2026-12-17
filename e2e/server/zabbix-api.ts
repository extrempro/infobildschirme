// Invented Zabbix API for the E2E tests (0.112.0): JSON-RPC like Zabbix 8, placeholders only.
// The token must come as Bearer header (apiinfo.version without one, as in Zabbix).
import { createServer, type Server } from 'node:http';

export const ZABBIX_TOKEN = 'e2e-zabbix-token';

const ANTWORTEN: Record<string, unknown> = {
  'apiinfo.version': '8.0.0',
  'host.get': '3',
  // open problems; the host comes from the trigger (0.123.1: only monitored triggers count)
  'problem.get': [
    { objectid: '1', severity: '4', name: 'Speicher fast voll', clock: '1800000000' },
    { objectid: '2', severity: '2', name: 'Zeit weicht ab', clock: '1800000600' },
  ],
  'trigger.get': [
    { triggerid: '1', hosts: [{ name: 'Server A' }] },
    { triggerid: '2', hosts: [{ name: 'Server B' }] },
  ],
};

// „Statistik“ (0.114.0): catalog and history, generated around the current time
ANTWORTEN['item.get'] = [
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
  {
    itemid: '201',
    name: 'Antwortzeit',
    key_: 'rt',
    units: 's',
    value_type: '0',
    hosts: [{ name: 'Server B' }],
  },
];

// „Karte“ (0.115.0): host list for the catalog and the state per host
const HOSTS = [
  { hostid: '10', host: 'router-a', name: 'Router A' },
  { hostid: '11', host: 'server-a', name: 'Server A' },
  { hostid: '12', host: 'server-b', name: 'Server B' },
];

// „WAN“ (0.116.0): items of the firewalls' SNMP template by key prefix, site from the host tag
function wan() {
  const jetzt = String(Math.floor(Date.now() / 1000) - 30);
  const fw = { hostid: '10', name: 'Router A' };
  const item = (key_: string, lastvalue: string, tags: Record<string, string>) => ({
    hostid: '10',
    key_,
    lastvalue,
    lastclock: jetzt,
    hosts: [fw],
    tags: Object.entries(tags).map(([tag, value]) => ({ tag, value })),
  });
  const sd = (hc: string, ifn: string, nr: number, werte: [string, string, string, string]) =>
    (['state', 'latency', 'jitter', 'loss'] as const).map((art, i) =>
      item(`sdwan_health.${art}[fgVWLHealthCheckLink.${nr}]`, werte[i]!, {
        'health-check': hc,
        interface: ifn,
      }),
    );
  const ifc = (ifn: string, nr: number, status: string, ein: string, aus: string, desc: string) =>
    (
      [
        ['status', status],
        ['in', ein],
        ['out', aus],
        ['speed', '1000000000'],
      ] as const
    ).map(([art, v]) => item(`net.if.${art}[if.${nr}]`, v, { interface: ifn, description: desc }));
  return [
    ...sd('Internet', 'wan1', 1, ['0', '12', '1', '0']),
    ...sd('Internet', 'wan2', 2, ['1', '0', '0', '100']),
    ...sd('Standort B', 'wan1', 3, ['0', '48', '9', '2']),
    ...ifc('wan1', 3, '1', '412000000', '96000000', 'Leitung 1'),
    ...ifc('wan2', 4, '2', '0', '0', 'Leitung 2'),
    // „Firewalls“ (0.117.0)
    item('system.cpu.util[fgSysCpuUsage.0]', '23', {}),
    item('vm.memory.util[memoryUsedPercentage.0]', '91', {}),
    item('net.ipv4.sessions[fgSysSesCount.0]', '48210', {}),
    item('ha.mode[fgHaSystemMode.0]', '3', {}),
    item('ha.sync.status[fgHaStatsSyncStatus.1]', '1', { member: '1' }),
    // „WLAN“ (0.118.0)
    item('wc.conn.status[fgWcWtpSessionConnectionState.1]', '2', { 'access-point': 'AP 1' }),
    item('wc.clients.num[fgWcWtpSessionWtpStationCount.1]', '17', { 'access-point': 'AP 1' }),
    item('wc.conn.status[fgWcWtpSessionConnectionState.2]', '1', { 'access-point': 'AP 2' }),
    // „Standorte“ (0.120.0): one tunnel named after its target, one to assign by hand
    item('vpn.tunnel.status[fgVpnTunEntStatus.1]', '2', { tunnel: 'zu-standort-b' }),
    item('vpn.tunnel.status[fgVpnTunEntStatus.2]', '1', { tunnel: 'tunnel-x' }),
    {
      ...item('vpn.tunnel.status[fgVpnTunEntStatus.1]', '2', { tunnel: 'zu-standort-a' }),
      hostid: '11',
      hosts: [{ hostid: '11', name: 'Firewall B' }],
    },
  ];
}

// „Engpässe“ (0.119.0): OS template keys, generated around the current time
function engpaesse() {
  const jetzt = String(Math.floor(Date.now() / 1000) - 30);
  const i = (name: string, key_: string, lastvalue: string) => ({
    key_,
    lastvalue,
    lastclock: jetzt,
    hosts: [{ name }],
    tags: [],
  });
  return [
    i('Server A', 'system.cpu.util', '94'),
    i('Server B', 'system.cpu.util', '35'),
    i('Server A', 'vm.memory.util', '61'),
  ];
}
function platten() {
  return [
    {
      key_: 'vfs.fs.dependent.size[/var,pused]',
      lastvalue: '91',
      lastclock: String(Math.floor(Date.now() / 1000) - 30),
      hosts: [{ name: 'Server B' }],
      tags: [{ tag: 'filesystem', value: '/var' }],
    },
  ];
}

function verlauf(params: { itemids?: string[]; time_from?: number; time_till?: number }) {
  const bis = params.time_till ?? Math.floor(Date.now() / 1000);
  const von = params.time_from ?? bis - 86400;
  const schritt = Math.max(60, Math.floor((bis - von) / 200));
  return (params.itemids ?? []).flatMap((itemid, n) =>
    Array.from({ length: Math.floor((bis - von) / schritt) }, (_, i) => ({
      itemid,
      clock: String(von + i * schritt),
      value: String(20 + n * 10 + 5 * Math.sin(i / 10)),
      value_avg: String(20 + n * 10 + 5 * Math.sin(i / 10)),
    })),
  );
}

export function startZabbixApi(port: number): Promise<Server> {
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      if (req.method !== 'POST' || req.url !== '/zabbix/api_jsonrpc.php') {
        res.writeHead(404).end();
        return;
      }
      const anfrage = JSON.parse(body) as { method: string; id: number; params?: never };
      const auth = req.headers.authorization;
      const ohne = anfrage.method === 'apiinfo.version';
      const antwort =
        (ohne && auth) || (!ohne && auth !== `Bearer ${ZABBIX_TOKEN}`)
          ? { error: { code: -32602, message: 'Invalid params.', data: 'Not authorized.' } }
          : {
              result: ['history.get', 'trend.get'].includes(anfrage.method)
                ? verlauf(anfrage.params ?? {})
                : anfrage.method === 'hostgroup.get'
                  ? [
                      { groupid: '2', name: 'Server', hosts: [{ hostid: '11' }, { hostid: '12' }] },
                      { groupid: '3', name: 'Netzwerk', hosts: [{ hostid: '10' }] },
                    ]
                  : anfrage.method === 'item.get' &&
                      (anfrage.params as { filter?: { key_?: unknown } } | undefined)?.filter?.key_
                    ? engpaesse()
                    : anfrage.method === 'item.get' &&
                        (anfrage.params as { search?: { key_?: unknown } } | undefined)?.search
                      ? String(
                          (anfrage.params as { search: { key_?: unknown } }).search.key_,
                        ).includes('*')
                        ? platten()
                        : wan()
                      : anfrage.method === 'host.get' &&
                          (anfrage.params as { selectTags?: unknown } | undefined)?.selectTags
                        ? [
                            { hostid: '10', tags: [{ tag: 'standort', value: 'Standort A' }] },
                            { hostid: '11', tags: [{ tag: 'standort', value: 'Standort B' }] },
                          ]
                        : anfrage.method === 'host.get' &&
                            !(anfrage.params as { countOutput?: boolean } | undefined)?.countOutput
                          ? HOSTS
                          : (ANTWORTEN[anfrage.method] ?? []),
            };
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ jsonrpc: '2.0', id: anfrage.id, ...antwort }));
    });
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}
