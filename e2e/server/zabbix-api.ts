// Invented Zabbix API for the E2E tests (0.112.0): JSON-RPC like Zabbix 8, placeholders only.
// The token must come as Bearer header (apiinfo.version without one, as in Zabbix).
import { createServer, type Server } from 'node:http';

export const ZABBIX_TOKEN = 'e2e-zabbix-token';

const ANTWORTEN: Record<string, unknown> = {
  'apiinfo.version': '8.0.0',
  'host.get': '3',
  'problem.get': [{ severity: '4' }, { severity: '2' }],
  // the worst problems with their host (0.113.0)
  'trigger.get': [
    {
      description: 'Speicher fast voll',
      priority: '4',
      lastchange: '1800000000',
      hosts: [{ name: 'Server A' }],
    },
    {
      description: 'Zeit weicht ab',
      priority: '2',
      lastchange: '1800000600',
      hosts: [{ name: 'Server B' }],
    },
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
