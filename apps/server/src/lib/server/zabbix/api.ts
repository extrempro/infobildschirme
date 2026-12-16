// Zabbix JSON-RPC API (0.112.0): read-only calls of the worker. The API token comes from a
// Docker secret and goes only into the Authorization header – never into logs or the UI.
// Error texts of Zabbix are mapped to own messages (no raw texts in the admin UI).
import { HolenFehler, holen, type Holer } from '../spielplan/holen.ts';
import type {
  EngpassStand,
  FirewallStand,
  GruppeStand,
  NetzStand,
  StandorteStand,
  WanFirewall,
  WlanStand,
} from './netz.ts';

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
/** Most open problems read per fetch (the counts beyond it would be too low). */
export const PROBLEME_MAX = 10_000;

/** Summary of a source: version, monitored hosts, open problems per severity, the worst ones. */
export interface ZabbixStand {
  version: string;
  hosts: number;
  /** Count per severity 0–5. */
  probleme: [number, number, number, number, number, number];
  /** Worst open problems first, then the newest (from 0.113.0). */
  top?: ZabbixProblem[];
  /** Worst severity per monitored host, only for sources with maps (0.115.0). */
  hoststatus?: Record<string, number>;
  /** Only for sources with a „WAN“ slide (0.116.0). */
  wan?: WanFirewall[];
  /** Only for sources with a „Firewalls“ slide (0.117.0). */
  firewalls?: FirewallStand[];
  /** Only for sources with a „WLAN“ slide (0.118.0). */
  wlan?: WlanStand;
  /** Only for sources with a „Host-Gruppen“ slide (0.119.0). */
  gruppen?: GruppeStand[];
  /** Only for sources with an „Engpässe“ slide: per choice of groups ('' = all) (0.119.0). */
  engpaesse?: Record<string, EngpassStand>;
  /** Only for sources with a „Standort-Verbindungen“ slide (0.120.0). */
  standorte?: StandorteStand;
  /** Only for sources with a „Netzwerk“ slide: per choice of groups ('' = all) (0.127.0). */
  netz?: Record<string, NetzStand>;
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
  if (typeof version !== 'string' || !/^\d+\.\d+/.test(version)) {
    throw new ZabbixFehler('Unerwartete Antwort von Zabbix.');
  }
  // Open problems as the Zabbix web interface shows them (0.123.1): problem.get also returns
  // problems of disabled triggers, items or hosts and of hosts not monitored – the web interface
  // hides them. So keep only problems whose trigger trigger.get returns with „monitored“. Count
  // and list come from the same problems, with their current severity.
  const probleme = await rufen<
    { objectid?: string; severity?: string; name?: string; clock?: string }[]
  >(
    z,
    'problem.get',
    {
      output: ['objectid', 'severity', 'name', 'clock'],
      source: 0,
      object: 0,
      suppressed: false,
      sortfield: ['eventid'],
      sortorder: 'DESC',
      limit: PROBLEME_MAX,
    },
    { holer },
  );
  const liste = (Array.isArray(probleme) ? probleme : []).filter((p) =>
    /^[0-9]{1,20}$/.test(String(p.objectid)),
  );
  const triggerids = [...new Set(liste.map((p) => String(p.objectid)))];
  const trigger =
    triggerids.length === 0
      ? []
      : await rufen<{ triggerid?: string; hosts?: { name?: string }[] }[]>(
          z,
          'trigger.get',
          {
            output: ['triggerid'],
            selectHosts: ['name'],
            triggerids,
            monitored: true,
          },
          { holer },
        );
  const hostVon = new Map<string, string>();
  for (const t of Array.isArray(trigger) ? trigger : []) {
    hostVon.set(String(t.triggerid), text(t.hosts?.[0]?.name, 120));
  }
  const zahl: ZabbixStand['probleme'] = [0, 0, 0, 0, 0, 0];
  const sichtbar: ZabbixProblem[] = [];
  for (const p of liste) {
    const objekt = String(p.objectid);
    if (!hostVon.has(objekt)) continue;
    const s = Number(p.severity);
    if (!Number.isInteger(s) || s < 0 || s > 5) continue;
    zahl[s]! += 1;
    sichtbar.push({
      name: text(p.name, 200) || 'Problem',
      host: hostVon.get(objekt) ?? '',
      schweregrad: s,
      seit: new Date((Number(p.clock) || 0) * 1000).toISOString(),
    });
  }
  // the worst first, then the newest
  const top = sichtbar
    .sort((a, b) => b.schweregrad - a.schweregrad || b.seit.localeCompare(a.seit))
    .slice(0, TOP_MAX);
  return { version: version.slice(0, 20), hosts: Number(hosts) || 0, probleme: zahl, top };
}

// ---------- „Statistik“ (0.114.0) ----------

/** Most items in the catalog of one source. */
export const KATALOG_MAX = 5000;

/** One numeric item of the catalog (the editors choose from it; the token stays here). */
export interface KatalogItem {
  itemid: string;
  host: string;
  name: string;
  schluessel: string;
  einheit: string;
  /** 0 = float, 3 = unsigned integer */
  wertart: 0 | 3;
}

/** Numeric items of monitored hosts, sorted by host and name, at most KATALOG_MAX. */
export async function katalogHolen(z: ZabbixZugang, holer?: Holer): Promise<KatalogItem[]> {
  const items = await rufen<
    {
      itemid?: string;
      name?: string;
      name_resolved?: string;
      key_?: string;
      units?: string;
      value_type?: string;
      hosts?: { name?: string }[];
    }[]
  >(
    z,
    'item.get',
    {
      output: ['itemid', 'name', 'name_resolved', 'key_', 'units', 'value_type'],
      selectHosts: ['name'],
      monitored: true,
      filter: { value_type: [0, 3], status: 0 },
      sortfield: 'name',
      limit: KATALOG_MAX,
    },
    { holer },
  );
  return (Array.isArray(items) ? items : [])
    .filter(
      (i) => /^[0-9]{1,20}$/.test(String(i.itemid)) && ['0', '3'].includes(String(i.value_type)),
    )
    .map((i) => ({
      itemid: String(i.itemid),
      host: text(i.hosts?.[0]?.name, 120),
      name: text(i.name_resolved || i.name, 200) || String(i.itemid),
      schluessel: text(i.key_, 255),
      einheit: text(i.units, 20),
      wertart: (String(i.value_type) === '3' ? 3 : 0) as 0 | 3,
    }))
    .sort((a, b) => a.host.localeCompare(b.host, 'de') || a.name.localeCompare(b.name, 'de'))
    .slice(0, KATALOG_MAX);
}

export type Zeitraum = '6h' | '24h' | '7d';
const DAUER_S: Record<Zeitraum, number> = { '6h': 6 * 3600, '24h': 24 * 3600, '7d': 7 * 86400 };
/** Points of one series after averaging (at most 120 in the database). */
export const PUNKTE = 96;

/** Averages raw values into PUNKTE equal buckets from `von` to `bis`; empty buckets drop out. */
export function verdichten(
  werte: [number, number][],
  von: number,
  bis: number,
  n = PUNKTE,
): [number, number][] {
  const breite = (bis - von) / n;
  const summe = new Array<number>(n).fill(0);
  const zahl = new Array<number>(n).fill(0);
  for (const [t, v] of werte) {
    if (!Number.isFinite(v) || t < von || t > bis) continue;
    const i = Math.min(n - 1, Math.floor((t - von) / breite));
    summe[i]! += v;
    zahl[i]! += 1;
  }
  const punkte: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    if (zahl[i]! > 0) {
      const mitte = Math.round(von + (i + 0.5) * breite);
      punkte.push([mitte, Math.round((summe[i]! / zahl[i]!) * 1000) / 1000]);
    }
  }
  return punkte;
}

/**
 * Series of the given items for a period: history for 6 and 24 hours, trends (hourly averages)
 * for 7 days, averaged to PUNKTE points. Returns itemid → points.
 */
export async function reihenHolen(
  z: ZabbixZugang,
  items: { itemid: string; wertart: 0 | 3 }[],
  zeitraum: Zeitraum,
  o: { holer?: Holer; jetzt?: number } = {},
): Promise<Map<string, [number, number][]>> {
  const bis = Math.floor((o.jetzt ?? Date.now()) / 1000);
  const von = bis - DAUER_S[zeitraum];
  const roh = new Map<string, [number, number][]>(items.map((i) => [i.itemid, []]));
  const merken = (zeilen: unknown, feld: 'value' | 'value_avg') => {
    for (const r of Array.isArray(zeilen) ? zeilen : []) {
      const z = r as Record<string, unknown>;
      const liste = roh.get(String(z.itemid));
      const t = Number(z.clock);
      const v = Number(z[feld]);
      if (liste && Number.isFinite(t) && Number.isFinite(v)) liste.push([t, v]);
    }
  };
  if (zeitraum === '7d') {
    merken(
      await rufen(
        z,
        'trend.get',
        {
          output: ['itemid', 'clock', 'value_avg'],
          itemids: items.map((i) => i.itemid),
          time_from: von,
          time_till: bis,
        },
        { holer: o.holer },
      ),
      'value_avg',
    );
  } else {
    for (const art of [0, 3] as const) {
      const ids = items.filter((i) => i.wertart === art).map((i) => i.itemid);
      if (ids.length === 0) continue;
      merken(
        await rufen(
          z,
          'history.get',
          {
            output: ['itemid', 'clock', 'value'],
            history: art,
            itemids: ids,
            time_from: von,
            time_till: bis,
            sortfield: 'clock',
            sortorder: 'ASC',
          },
          { holer: o.holer },
        ),
        'value',
      );
    }
  }
  return new Map([...roh].map(([id, w]) => [id, verdichten(w, von, bis)]));
}

// ---------- „Karte“ (0.115.0) ----------

/** Most hosts in the catalog and the state of one source. */
export const HOSTS_MAX = 5000;

/** Monitored hosts (hostid, visible name), sorted by name. */
export async function hostsHolen(
  z: ZabbixZugang,
  holer?: Holer,
): Promise<{ hostid: string; name: string }[]> {
  const hosts = await rufen<{ hostid?: string; name?: string; host?: string }[]>(
    z,
    'host.get',
    { output: ['hostid', 'host', 'name'], filter: { status: 0 }, limit: HOSTS_MAX },
    { holer },
  );
  return (Array.isArray(hosts) ? hosts : [])
    .filter((h) => /^[0-9]{1,20}$/.test(String(h.hostid)))
    .map((h) => ({
      hostid: String(h.hostid),
      name: text(h.name || h.host, 120) || String(h.hostid),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'))
    .slice(0, HOSTS_MAX);
}

/** Worst open severity per monitored host; -1 = no problem. */
export async function hoststatusHolen(
  z: ZabbixZugang,
  hosts: { hostid: string }[],
  holer?: Holer,
): Promise<Record<string, number>> {
  const status: Record<string, number> = {};
  for (const h of hosts) status[h.hostid] = -1;
  const trigger = await rufen<{ priority?: string; hosts?: { hostid?: string }[] }[]>(
    z,
    'trigger.get',
    {
      output: ['priority'],
      selectHosts: ['hostid'],
      only_true: true,
      monitored: true,
      skipDependent: true,
      filter: { value: 1 },
      limit: 20_000,
    },
    { holer },
  );
  for (const t of Array.isArray(trigger) ? trigger : []) {
    const p = Math.min(5, Math.max(0, Number(t.priority) || 0));
    for (const h of t.hosts ?? []) {
      const id = String(h.hostid);
      if (id in status) status[id] = Math.max(status[id]!, p);
    }
  }
  return status;
}
