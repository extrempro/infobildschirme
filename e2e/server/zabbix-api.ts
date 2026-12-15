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

export function startZabbixApi(port: number): Promise<Server> {
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      if (req.method !== 'POST' || req.url !== '/zabbix/api_jsonrpc.php') {
        res.writeHead(404).end();
        return;
      }
      const anfrage = JSON.parse(body) as { method: string; id: number };
      const auth = req.headers.authorization;
      const ohne = anfrage.method === 'apiinfo.version';
      const antwort =
        (ohne && auth) || (!ohne && auth !== `Bearer ${ZABBIX_TOKEN}`)
          ? { error: { code: -32602, message: 'Invalid params.', data: 'Not authorized.' } }
          : { result: ANTWORTEN[anfrage.method] ?? [] };
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ jsonrpc: '2.0', id: anfrage.id, ...antwort }));
    });
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}
