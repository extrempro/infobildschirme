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

// ---------- Firewalls (0.117.0) ----------

export interface FirewallStand {
  name: string;
  standort: string | null;
  /** Worst open severity; -1 = no problem, null = unknown. */
  grad: number | null;
  /** Percent 0–100, null = unknown. */
  cpu: number | null;
  speicher: number | null;
  platte: number | null;
  sitzungen: number | null;
  /** Seconds since the last start. */
  laufzeit: number | null;
  /** null = no HA items (template without HA or no cluster). */
  ha: {
    modus: 'einzeln' | 'aktiv-aktiv' | 'aktiv-passiv' | null;
    mitglieder: number;
    synchron: number;
  } | null;
}

/** Keys of „FortiGate by SNMP“ for the firewall view; the CPU item marks a firewall. */
export const FIREWALL_SCHLUESSEL = [
  'system.cpu.util[fgSysCpuUsage',
  'vm.memory.util[memoryUsedPercentage',
  'vfs.fs.used[fgSysDiskUsage',
  'vfs.fs.total[fgSysDiskCapacity',
  'net.ipv4.sessions[fgSysSesCount',
  'system.uptime[fgSysUpTime',
  'ha.mode[fgHaSystemMode',
  'ha.sync.status[fgHaStatsSyncStatus',
];

export const FIREWALLS_MAX = 20;

const prozent = (v: number | null) => (v === null ? null : Math.min(100, Math.max(0, v)));

export function firewallsBauen(
  items: NetzItem[],
  standorte: Map<string, string | null>,
  status: Record<string, number> | null,
): FirewallStand[] {
  const ergebnis: FirewallStand[] = [];
  for (const [hostid, eigene] of nachHost(items)) {
    const wert = (p: string) => eigene.find((i) => i.key.startsWith(p))?.wert ?? null;
    if (!eigene.some((i) => i.key.startsWith('system.cpu.util[fgSysCpuUsage'))) continue;
    const belegt = wert('vfs.fs.used[fgSysDiskUsage');
    const gesamt = wert('vfs.fs.total[fgSysDiskCapacity');
    const modusItem = eigene.find((i) => i.key.startsWith('ha.mode['));
    const sync = eigene.filter((i) => i.key.startsWith('ha.sync.status['));
    const modus = modusItem?.wert;
    ergebnis.push({
      name: eigene[0]!.host,
      standort: standorte.get(hostid) ?? null,
      grad: status ? (status[hostid] ?? null) : null,
      cpu: prozent(wert('system.cpu.util[fgSysCpuUsage')),
      speicher: prozent(wert('vm.memory.util[memoryUsedPercentage')),
      platte: belegt !== null && gesamt ? prozent((belegt / gesamt) * 100) : null,
      sitzungen: wert('net.ipv4.sessions[fgSysSesCount'),
      laufzeit: wert('system.uptime[fgSysUpTime'),
      ha:
        modusItem || sync.length > 0
          ? {
              modus:
                modus === 1
                  ? 'einzeln'
                  : modus === 2
                    ? 'aktiv-aktiv'
                    : modus === 3
                      ? 'aktiv-passiv'
                      : null,
              mitglieder: sync.length,
              synchron: sync.filter((i) => i.wert === 1).length,
            }
          : null,
    });
  }
  return ergebnis.sort((a, b) => a.name.localeCompare(b.name, 'de')).slice(0, FIREWALLS_MAX);
}

/** Firewall view of a source: items, sites and the worst problem per firewall. */
export async function firewallsHolen(
  z: ZabbixZugang,
  o: {
    holer?: Holer;
    jetzt?: number;
    status?: (hosts: { hostid: string }[]) => Promise<Record<string, number>>;
  } = {},
): Promise<FirewallStand[]> {
  const items = await itemsHolen(z, FIREWALL_SCHLUESSEL, o);
  const hosts = [
    ...new Set(
      items.filter((i) => i.key.startsWith('system.cpu.util[fgSysCpuUsage')).map((i) => i.hostid),
    ),
  ];
  const standorte = await standorteHolen(z, hosts, o.holer);
  const status = o.status ? await o.status(hosts.map((hostid) => ({ hostid }))) : null;
  return firewallsBauen(items, standorte, status);
}

// ---------- WLAN (0.118.0) ----------

export interface WlanStand {
  /** Access points per site (host tag „standort“ of the firewall that manages them). */
  standorte: {
    name: string | null;
    online: number;
    gesamt: number;
    /** Without a current value (firewall not reachable, discovery gone). */
    unbekannt: number;
    geraete: number | null;
  }[];
  /** Access points that are down or load firmware. */
  unten: { name: string; standort: string | null; grund: 'unten' | 'firmware' }[];
  online: number;
  gesamt: number;
  geraete: number | null;
}

/** Keys of „FortiGate by SNMP“ for the wireless controller. */
export const WLAN_SCHLUESSEL = [
  'wc.conn.status[fgWcWtpSessionConnectionState',
  'wc.clients.num[fgWcWtpSessionWtpStationCount',
];
export const WLAN_MAX = { standorte: 30, unten: 30 } as const;

type ApZustand = 'online' | 'firmware' | 'unten' | null;
const AP_RANG: Record<string, number> = { online: 3, firmware: 2, unten: 1 };

/**
 * Access points of all firewalls of the source. An AP seen by several firewalls (HA members,
 * two controllers) counts once, with its best state – one controller that lost it is no outage.
 */
export function wlanBauen(items: NetzItem[], standorte: Map<string, string | null>): WlanStand {
  const aps = new Map<
    string,
    { standort: string | null; zustand: ApZustand; geraete: number | null }
  >();
  // status and clients of one AP share the index in the key
  const proIndex = new Map<
    string,
    { name?: string; zustand?: ApZustand; geraete?: number | null }
  >();
  for (const i of items) {
    const k = `${i.hostid}|${index(i.key).split('.').pop()}`;
    const e = proIndex.get(k) ?? {};
    proIndex.set(k, e);
    if (i.tags['access-point']) e.name = i.tags['access-point'];
    if (i.key.startsWith('wc.conn.status[')) {
      e.zustand =
        i.wert === null
          ? null
          : i.wert === 2 || i.wert === 4
            ? 'online'
            : i.wert === 3
              ? 'firmware'
              : 'unten';
    } else if (i.key.startsWith('wc.clients.num[')) e.geraete = i.wert;
  }
  for (const [k, e] of proIndex) {
    if (!e.name || e.zustand === undefined) continue;
    const hostid = k.split('|')[0]!;
    const alt = aps.get(e.name);
    const zustand =
      alt && (AP_RANG[alt.zustand ?? ''] ?? 0) >= (AP_RANG[e.zustand ?? ''] ?? 0)
        ? alt.zustand
        : e.zustand;
    aps.set(e.name, {
      standort: alt?.standort ?? standorte.get(hostid) ?? null,
      zustand,
      geraete: alt?.geraete == null ? (e.geraete ?? null) : Math.max(alt.geraete, e.geraete ?? 0),
    });
  }
  const proStandort = new Map<string | null, WlanStand['standorte'][number]>();
  const unten: WlanStand['unten'] = [];
  let geraete: number | null = null;
  for (const [name, ap] of aps) {
    const s = proStandort.get(ap.standort) ?? {
      name: ap.standort,
      online: 0,
      gesamt: 0,
      unbekannt: 0,
      geraete: null,
    };
    proStandort.set(ap.standort, s);
    s.gesamt++;
    if (ap.zustand === 'online') s.online++;
    else if (ap.zustand === null) s.unbekannt++;
    else unten.push({ name, standort: ap.standort, grund: ap.zustand });
    if (ap.geraete !== null) {
      s.geraete = (s.geraete ?? 0) + ap.geraete;
      geraete = (geraete ?? 0) + ap.geraete;
    }
  }
  const nachName = (a: string | null, b: string | null) =>
    a === b ? 0 : a === null ? 1 : b === null ? -1 : a.localeCompare(b, 'de');
  const liste = [...proStandort.values()];
  return {
    standorte: liste.sort((a, b) => nachName(a.name, b.name)).slice(0, WLAN_MAX.standorte),
    unten: unten
      .sort((a, b) => nachName(a.standort, b.standort) || a.name.localeCompare(b.name, 'de'))
      .slice(0, WLAN_MAX.unten),
    online: liste.reduce((n, s) => n + s.online, 0),
    gesamt: aps.size,
    geraete,
  };
}

/** WLAN view of a source: AP items of all firewalls, sites of the firewalls. */
export async function wlanHolen(
  z: ZabbixZugang,
  o: { holer?: Holer; jetzt?: number } = {},
): Promise<WlanStand> {
  const items = await itemsHolen(z, WLAN_SCHLUESSEL, o);
  const hosts = [...new Set(items.map((i) => i.hostid))];
  return wlanBauen(items, await standorteHolen(z, hosts, o.holer));
}
