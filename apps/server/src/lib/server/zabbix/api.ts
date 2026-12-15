// Zabbix JSON-RPC API (0.112.0): read-only calls of the worker. The API token comes from a
// Docker secret and goes only into the Authorization header – never into logs or the UI.
// Error texts of Zabbix are mapped to own messages (no raw texts in the admin UI).
import { HolenFehler, holen, type Holer } from '../spielplan/holen.ts';

export class ZabbixFehler extends Error {}

export interface ZabbixZugang {
  /** Address of the frontend, e.g. https://monitoring.example.com (api_jsonrpc.php is added). */
  adresse: string;
  token: string;
  loopback?: boolean;
}

/** Endpoint of the API for an address as entered (with or without api_jsonrpc.php). */
export function endpunkt(adresse: string): string {
  const u = new URL(adresse);
  if (!u.pathname.endsWith('/api_jsonrpc.php')) {
    u.pathname = `${u.pathname.replace(/\/+$/, '')}/api_jsonrpc.php`;
  }
  u.search = '';
  u.hash = '';
  return u.toString();
}

let naechsteId = 1;

/** One API call; `ohneToken` for apiinfo.version (Zabbix refuses it with a token). */
export async function rufen<T>(
  z: ZabbixZugang,
  methode: string,
  params: unknown,
  o: { holer?: Holer; ohneToken?: boolean } = {},
): Promise<T> {
  const holer = o.holer ?? holen;
  let antwort;
  try {
    antwort = await holer(endpunkt(z.adresse), {
      timeoutMs: 20_000,
      maxBytes: 20 * 1024 * 1024,
      loopback: z.loopback,
      body: JSON.stringify({ jsonrpc: '2.0', method: methode, params, id: naechsteId++ }),
      kopf: o.ohneToken ? {} : { authorization: `Bearer ${z.token}` },
    });
  } catch (err) {
    if (err instanceof HolenFehler)
      throw new ZabbixFehler(err.message.replace('der API', 'von Zabbix').replace('API', 'Zabbix'));
    throw err;
  }
  if (antwort.status === 401 || antwort.status === 403) {
    throw new ZabbixFehler('Zabbix lehnt die Anmeldung ab: Token prüfen.');
  }
  if (antwort.status !== 200)
    throw new ZabbixFehler(`Zabbix antwortet mit Fehler ${antwort.status}`);
  let j: { result?: T; error?: { code?: number; message?: string; data?: string } };
  try {
    j = JSON.parse(antwort.text);
  } catch {
    throw new ZabbixFehler('Zabbix antwortet nicht mit JSON – Adresse prüfen.');
  }
  if (j.error) {
    const text = `${j.error.message ?? ''} ${j.error.data ?? ''}`.toLowerCase();
    if (/not authori[sz]ed|session terminated|re-login|token/.test(text)) {
      throw new ZabbixFehler('Zabbix lehnt die Anmeldung ab: Token prüfen.');
    }
    if (/no permissions|permission|access/.test(text)) {
      throw new ZabbixFehler(
        `Zabbix verweigert ${methode}: Der Rolle fehlt der API-Zugriff auf diese Methode.`,
      );
    }
    throw new ZabbixFehler(`Zabbix meldet einen Fehler bei ${methode}.`);
  }
  if (!('result' in j)) throw new ZabbixFehler('Unerwartete Antwort von Zabbix.');
  return j.result as T;
}

/** Severities of Zabbix (0–5) in plain words. */
export const SCHWEREGRADE = [
  'Nicht klassifiziert',
  'Information',
  'Warnung',
  'Mittel',
  'Hoch',
  'Katastrophe',
] as const;

/** One open problem for the overview (0.113.0): trigger, host, severity, since when. */
export interface ZabbixProblem {
  name: string;
  host: string;
  schweregrad: number;
  /** ISO time the problem started. */
  seit: string;
}

/** Most problems in the list of a slide. */
export const TOP_MAX = 20;

/** Summary of a source: version, monitored hosts, open problems per severity, the worst ones. */
export interface ZabbixStand {
  version: string;
  hosts: number;
  /** Count per severity 0–5. */
  probleme: [number, number, number, number, number, number];
  /** Worst open problems first, then the newest (from 0.113.0). */
  top?: ZabbixProblem[];
}

/** Plain text of Zabbix, shortened, without control characters. */
function text(v: unknown, max: number): string {
  return (
    (typeof v === 'string' ? v : '')
      // eslint-disable-next-line no-control-regex -- removing exactly these characters
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max)
  );
}

export async function standHolen(z: ZabbixZugang, holer?: Holer): Promise<ZabbixStand> {
  const version = await rufen<string>(z, 'apiinfo.version', [], { holer, ohneToken: true });
  const hosts = await rufen<string>(
    z,
    'host.get',
    { countOutput: true, filter: { status: 0 } },
    { holer },
  );
  const probleme = await rufen<{ severity: string }[]>(
    z,
    'problem.get',
    { output: ['severity'], suppressed: false },
    { holer },
  );
  const zahl: ZabbixStand['probleme'] = [0, 0, 0, 0, 0, 0];
  for (const p of probleme) {
    const s = Number(p.severity);
    if (Number.isInteger(s) && s >= 0 && s <= 5) zahl[s]! += 1;
  }
  if (typeof version !== 'string' || !/^\d+\.\d+/.test(version)) {
    throw new ZabbixFehler('Unerwartete Antwort von Zabbix.');
  }
  // the worst triggers in problem state, with their host (problem.get knows no host)
  const trigger = await rufen<
    { description?: string; priority?: string; lastchange?: string; hosts?: { name?: string }[] }[]
  >(
    z,
    'trigger.get',
    {
      output: ['description', 'priority', 'lastchange'],
      selectHosts: ['name'],
      only_true: true,
      monitored: true,
      skipDependent: true,
      expandDescription: true,
      filter: { value: 1 },
      sortfield: ['priority', 'lastchange'],
      sortorder: 'DESC',
      limit: TOP_MAX,
    },
    { holer },
  );
  const top: ZabbixProblem[] = (Array.isArray(trigger) ? trigger : [])
    .slice(0, TOP_MAX)
    .map((t) => ({
      name: text(t.description, 200) || 'Problem',
      host: text(t.hosts?.[0]?.name, 120),
      schweregrad: Math.min(5, Math.max(0, Number(t.priority) || 0)),
      seit: new Date((Number(t.lastchange) || 0) * 1000).toISOString(),
    }));
  return { version: version.slice(0, 20), hosts: Number(hosts) || 0, probleme: zahl, top };
}
