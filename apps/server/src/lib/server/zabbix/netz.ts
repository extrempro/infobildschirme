// Network views from Zabbix (spec 8.3, from 0.116.0): items of the standard template
// "FortiGate by SNMP", found by their keys, so nobody picks single values. Only the worker
// calls this (the token stays there); the result goes into the source's stand.
import type { Holer } from '../spielplan/holen.ts';
import { rufen, type ZabbixZugang } from './api.ts';

/** Most items of one call (all firewalls of a source together). */
export const NETZ_ITEMS_MAX = 20_000;
/** Values older than this count as unknown (firewall not reachable, discovery gone). */
export const NETZ_ALT_S = 15 * 60;
/** Host tag that names the site of a firewall. */
export const STANDORT_TAG = 'standort';

/** One item as the views need it: host, key, value, item tags. */
export interface NetzItem {
  hostid: string;
  host: string;
  key: string;
  /** Current value as number, or null when missing or too old. */
  wert: number | null;
  tags: Record<string, string>;
}

/** Plain text of Zabbix, shortened, without control characters. */
function text(v: unknown, max: number): string {
  return (typeof v === 'string' ? v : '')
    .replace(/\p{Cc}/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** Items whose key starts with one of the prefixes, of monitored hosts. */
export async function itemsHolen(
  z: ZabbixZugang,
  praefixe: string[],
  o: { holer?: Holer; jetzt?: number } = {},
): Promise<NetzItem[]> {
  const jetzt = Math.floor((o.jetzt ?? Date.now()) / 1000);
  const roh = await rufen<
    {
      hostid?: string;
      key_?: string;
      lastvalue?: string;
      lastclock?: string;
      hosts?: { hostid?: string; name?: string }[];
      tags?: { tag?: string; value?: string }[];
    }[]
  >(
    z,
    'item.get',
    {
      output: ['itemid', 'hostid', 'key_', 'lastvalue', 'lastclock'],
      selectHosts: ['hostid', 'name'],
      selectTags: ['tag', 'value'],
      search: { key_: praefixe },
      searchByAny: true,
      startSearch: true,
      monitored: true,
      limit: NETZ_ITEMS_MAX,
    },
    { holer: o.holer },
  );
  return (Array.isArray(roh) ? roh : []).flatMap((i) => {
    const hostid = String(i.hostid ?? i.hosts?.[0]?.hostid ?? '');
    const key = text(i.key_, 255);
    if (!/^[0-9]{1,20}$/.test(hostid) || !praefixe.some((p) => key.startsWith(p))) return [];
    const zeit = Number(i.lastclock) || 0;
    const zahl = i.lastvalue === undefined || i.lastvalue === '' ? NaN : Number(i.lastvalue);
    const tags: Record<string, string> = {};
    for (const t of i.tags ?? []) {
      const k = text(t.tag, 40).toLowerCase();
      if (k && !(k in tags)) tags[k] = text(t.value, 120);
    }
    return [
      {
        hostid,
        host: text(i.hosts?.[0]?.name, 120) || hostid,
        key,
        wert: Number.isFinite(zahl) && zeit > 0 && jetzt - zeit <= NETZ_ALT_S ? zahl : null,
        tags,
      },
    ];
  });
}

/** Site of each host from its tag „standort“; null when the host has none. */
export async function standorteHolen(
  z: ZabbixZugang,
  hostids: string[],
  holer?: Holer,
): Promise<Map<string, string | null>> {
  const m = new Map<string, string | null>(hostids.map((h) => [h, null]));
  if (hostids.length === 0) return m;
  const hosts = await rufen<{ hostid?: string; tags?: { tag?: string; value?: string }[] }[]>(
    z,
    'host.get',
    { output: ['hostid'], hostids, selectTags: ['tag', 'value'] },
    { holer },
  );
  for (const h of Array.isArray(hosts) ? hosts : []) {
    const id = String(h.hostid);
    const t = (h.tags ?? []).find((x) => text(x.tag, 40).toLowerCase() === STANDORT_TAG);
    if (m.has(id)) m.set(id, t ? text(t.value, 60) || null : null);
  }
  return m;
}

/** Name in square brackets of a key, e.g. `fgVpnTunEntStatus.12` in `vpn.tunnel.status[…]`. */
function index(key: string): string {
  return key.slice(key.indexOf('[') + 1, -1);
}

const nachHost = (items: NetzItem[]) => {
  const m = new Map<string, NetzItem[]>();
  for (const i of items) m.set(i.hostid, [...(m.get(i.hostid) ?? []), i]);
  return m;
};

// ---------- Internet und WAN (0.116.0) ----------

export interface WanLeitung {
  name: string;
  beschreibung: string;
  /** Link state: true up, false down, null unknown. */
  oben: boolean | null;
  /** bit/s */
  ein: number | null;
  aus: number | null;
  bandbreite: number | null;
}

export interface WanPruefung {
  name: string;
  leitungen: {
    name: string;
    /** Health check: true alive, false dead, null unknown. */
    lebt: boolean | null;
    latenz: number | null;
    jitter: number | null;
    verlust: number | null;
  }[];
}

export interface WanFirewall {
  name: string;
  standort: string | null;
  leitungen: WanLeitung[];
  pruefungen: WanPruefung[];
}

/** Keys the WAN view needs (SD-WAN health checks and interfaces). */
export const WAN_SCHLUESSEL = [
  'sdwan_health.state[',
  'sdwan_health.latency[',
  'sdwan_health.jitter[',
  'sdwan_health.loss[',
  'net.if.in[',
  'net.if.out[',
  'net.if.speed[',
  'net.if.status[',
];

export const WAN_MAX = { firewalls: 20, leitungen: 16, pruefungen: 24 } as const;

/**
 * Per firewall with SD-WAN: the links are the interfaces its health checks use (so nobody picks
 * uplinks), with state and traffic; the checks with latency, jitter and loss per link.
 */
export function wanBauen(items: NetzItem[], standorte: Map<string, string | null>): WanFirewall[] {
  const ergebnis: WanFirewall[] = [];
  for (const [hostid, eigene] of nachHost(items)) {
    const health = eigene.filter((i) => i.key.startsWith('sdwan_health.'));
    if (health.length === 0) continue;
    const pruefungen = new Map<string, Map<string, WanPruefung['leitungen'][number]>>();
    for (const i of health) {
      const name = i.tags['health-check'];
      const leitung = i.tags.interface;
      if (!name || !leitung) continue;
      const p = pruefungen.get(name) ?? new Map();
      pruefungen.set(name, p);
      const l = p.get(leitung) ?? {
        name: leitung,
        lebt: null,
        latenz: null,
        jitter: null,
        verlust: null,
      };
      p.set(leitung, l);
      if (i.key.startsWith('sdwan_health.state[')) l.lebt = i.wert === null ? null : i.wert === 0;
      else if (i.key.startsWith('sdwan_health.latency[')) l.latenz = i.wert;
      else if (i.key.startsWith('sdwan_health.jitter[')) l.jitter = i.wert;
      else if (i.key.startsWith('sdwan_health.loss[')) l.verlust = i.wert;
    }
    const namen = new Set([...pruefungen.values()].flatMap((p) => [...p.keys()]));
    // interfaces of this host, grouped by the index in the key (one interface = one index)
    const schnittstellen = new Map<string, WanLeitung>();
    for (const i of eigene.filter((x) => x.key.startsWith('net.if.'))) {
      const name = i.tags.interface;
      if (!name || !namen.has(name)) continue;
      const nr = index(i.key).split('.').pop() ?? '';
      const l = schnittstellen.get(nr) ?? {
        name,
        beschreibung: i.tags.description ?? '',
        oben: null,
        ein: null,
        aus: null,
        bandbreite: null,
      };
      schnittstellen.set(nr, l);
      if (i.key.startsWith('net.if.status[')) l.oben = i.wert === null ? null : i.wert === 1;
      else if (i.key.startsWith('net.if.in[')) l.ein = i.wert;
      else if (i.key.startsWith('net.if.out[')) l.aus = i.wert;
      else if (i.key.startsWith('net.if.speed['))
        l.bandbreite = i.wert && i.wert > 0 ? i.wert : null;
    }
    ergebnis.push({
      name: eigene[0]!.host,
      standort: standorte.get(hostid) ?? null,
      leitungen: [...schnittstellen.values()]
        .sort((a, b) => a.name.localeCompare(b.name, 'de'))
        .slice(0, WAN_MAX.leitungen),
      pruefungen: [...pruefungen]
        .map(([name, l]) => ({
          name,
          leitungen: [...l.values()].sort((a, b) => a.name.localeCompare(b.name, 'de')),
        }))
        .sort((a, b) => a.name.localeCompare(b.name, 'de'))
        .slice(0, WAN_MAX.pruefungen),
    });
  }
  return ergebnis.sort((a, b) => a.name.localeCompare(b.name, 'de')).slice(0, WAN_MAX.firewalls);
}

/** WAN view of a source: items, sites of the firewalls, assembled. */
export async function wanHolen(
  z: ZabbixZugang,
  o: { holer?: Holer; jetzt?: number } = {},
): Promise<WanFirewall[]> {
  const items = await itemsHolen(z, WAN_SCHLUESSEL, o);
  const hosts = [
    ...new Set(items.filter((i) => i.key.startsWith('sdwan_health.')).map((i) => i.hostid)),
  ];
  return wanBauen(items, await standorteHolen(z, hosts, o.holer));
}
