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

/**
 * SNMP index of an item, e.g. `16.70.80.50` in `wc.conn.status[fgWcWtpSessionConnectionState.16.70.80.50]`.
 * The whole rest after the column name: indexes of access points are their ID as OID string
 * (length, then one number per character), so the last number alone is not unique (0.120.1).
 */
function snmpIndex(key: string): string {
  const innen = index(key);
  const punkt = innen.indexOf('.');
  return punkt < 0 ? '' : innen.slice(punkt + 1);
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
      const nr = snmpIndex(i.key);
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

// ---------- WLAN (0.118.0, erweitert 0.121.0) ----------

/** What stands out about an access point, from the worst down. */
export type WlanGrund = 'unten' | 'firmware' | 'kritisch' | 'hoch';
export const WLAN_GRUND_RANG: Record<WlanGrund, number> = {
  unten: 0,
  firmware: 1,
  kritisch: 2,
  hoch: 3,
};
/** From these CPU or memory use of an AP counts as „hoch“ or „kritisch“ (percent). */
export const WLAN_LAST = { hoch: 80, kritisch: 90 } as const;

export interface WlanAuffaellig {
  name: string;
  grund: WlanGrund;
  /** For „hoch“/„kritisch“: which value and how high (percent, rounded). */
  art?: 'cpu' | 'speicher';
  wert?: number;
}

export interface WlanStand {
  /** Access points per site (host tag „standort“ of the firewall that manages them). */
  standorte: {
    name: string | null;
    online: number;
    gesamt: number;
    /** Without a current value (firewall not reachable, discovery gone). */
    unbekannt: number;
    geraete: number | null;
    /** Traffic of the site's APs in bit/s (0.121.0); null = unknown. */
    ein?: number | null;
    aus?: number | null;
    /** What stands out, worst first, at most 10; the count of all (0.121.0). */
    auffaellig?: WlanAuffaellig[];
    auffaelligAnzahl?: number;
  }[];
  /** Access points that are down or load firmware. */
  unten: { name: string; standort: string | null; grund: 'unten' | 'firmware' }[];
  online: number;
  gesamt: number;
  geraete: number | null;
  /** Traffic of all APs in bit/s (0.121.0); null = unknown. */
  ein?: number | null;
  aus?: number | null;
}

/** Keys of „FortiGate by SNMP“ for the wireless controller. */
export const WLAN_SCHLUESSEL = [
  'wc.conn.status[fgWcWtpSessionConnectionState',
  'wc.clients.num[fgWcWtpSessionWtpStationCount',
  // 0.121.0: traffic (bit/s) and load (percent) per AP
  'wc.rate.in[fgWcWtpSessionWtpByteRxCount',
  'wc.rate.out[fgWcWtpSessionWtpByteTxCount',
  'wc.cpu.usage[fgWcWtpSessionWtpCpuUsage',
  'wc.mem.usage[fgWcWtpSessionWtpMemoryUsage',
];
export const WLAN_MAX = { standorte: 30, unten: 30, auffaellig: 10 } as const;

type ApZustand = 'online' | 'firmware' | 'unten' | null;
const AP_RANG: Record<string, number> = { online: 3, firmware: 2, unten: 1 };

interface ApWerte {
  name?: string;
  zustand?: ApZustand;
  geraete?: number | null;
  ein?: number | null;
  aus?: number | null;
  cpu?: number | null;
  speicher?: number | null;
}

const groesser = (a: number | null | undefined, b: number | null | undefined) =>
  a == null ? (b ?? null) : b == null ? a : Math.max(a, b);

/**
 * Access points of all firewalls of the source. An AP seen by several firewalls (HA members,
 * two controllers) counts once, with its best state – one controller that lost it is no outage.
 * The same AP is the same SNMP index (its serial number as OID string), not the same name:
 * sites often name their APs alike („AP01“), and those stay apart, each at its site (0.123.1).
 */
export function wlanBauen(items: NetzItem[], standorte: Map<string, string | null>): WlanStand {
  // the values of one AP share the index in the key
  const proIndex = new Map<string, ApWerte>();
  for (const i of items) {
    const k = `${i.hostid}|${snmpIndex(i.key)}`;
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
    else if (i.key.startsWith('wc.rate.in[')) e.ein = i.wert;
    else if (i.key.startsWith('wc.rate.out[')) e.aus = i.wert;
    else if (i.key.startsWith('wc.cpu.usage[')) e.cpu = i.wert;
    else if (i.key.startsWith('wc.mem.usage[')) e.speicher = i.wert;
  }
  const aps = new Map<
    string,
    ApWerte & { name: string; standort: string | null; zustand: ApZustand }
  >();
  for (const [k, e] of proIndex) {
    if (!e.name || e.zustand === undefined) continue;
    const [hostid, serie] = k.split('|') as [string, string];
    const alt = aps.get(serie || k);
    const zustand =
      alt && (AP_RANG[alt.zustand ?? ''] ?? 0) >= (AP_RANG[e.zustand ?? ''] ?? 0)
        ? alt.zustand
        : e.zustand;
    aps.set(serie || k, {
      name: alt?.name ?? e.name,
      standort: alt?.standort ?? standorte.get(hostid) ?? null,
      zustand,
      geraete: groesser(alt?.geraete, e.geraete),
      ein: groesser(alt?.ein, e.ein),
      aus: groesser(alt?.aus, e.aus),
      cpu: groesser(alt?.cpu, e.cpu),
      speicher: groesser(alt?.speicher, e.speicher),
    });
  }
  const proStandort = new Map<string | null, WlanStand['standorte'][number]>();
  const auffaellig = new Map<string | null, WlanAuffaellig[]>();
  const unten: WlanStand['unten'] = [];
  let geraete: number | null = null;
  let ein: number | null = null;
  let aus: number | null = null;
  const plus = (a: number | null | undefined, b: number | null | undefined) =>
    b == null ? (a ?? null) : (a ?? 0) + b;
  for (const ap of aps.values()) {
    const name = ap.name;
    const s = proStandort.get(ap.standort) ?? {
      name: ap.standort,
      online: 0,
      gesamt: 0,
      unbekannt: 0,
      geraete: null,
      ein: null,
      aus: null,
    };
    proStandort.set(ap.standort, s);
    const l = auffaellig.get(ap.standort) ?? [];
    auffaellig.set(ap.standort, l);
    s.gesamt++;
    if (ap.zustand === 'online') {
      s.online++;
      // load only counts for APs that are online
      const last = [
        ['cpu', ap.cpu],
        ['speicher', ap.speicher],
      ] as const;
      const hoechste = last
        .filter((x): x is ['cpu' | 'speicher', number] => x[1] != null)
        .sort((x, y) => y[1] - x[1])[0];
      if (hoechste && hoechste[1] >= WLAN_LAST.hoch) {
        l.push({
          name,
          grund: hoechste[1] >= WLAN_LAST.kritisch ? 'kritisch' : 'hoch',
          art: hoechste[0],
          wert: Math.round(Math.min(100, hoechste[1])),
        });
      }
    } else if (ap.zustand === null) s.unbekannt++;
    else {
      unten.push({ name, standort: ap.standort, grund: ap.zustand });
      l.push({ name, grund: ap.zustand });
    }
    s.geraete = plus(s.geraete, ap.geraete);
    s.ein = plus(s.ein, ap.ein);
    s.aus = plus(s.aus, ap.aus);
    geraete = plus(geraete, ap.geraete);
    ein = plus(ein, ap.ein);
    aus = plus(aus, ap.aus);
  }
  for (const [standort, l] of auffaellig) {
    const s = proStandort.get(standort)!;
    l.sort(
      (a, b) =>
        WLAN_GRUND_RANG[a.grund] - WLAN_GRUND_RANG[b.grund] ||
        (b.wert ?? 0) - (a.wert ?? 0) ||
        a.name.localeCompare(b.name, 'de'),
    );
    s.auffaellig = l.slice(0, WLAN_MAX.auffaellig);
    s.auffaelligAnzahl = l.length;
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
    ein,
    aus,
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

// ---------- Host-Gruppen and Engpässe (0.119.0) ----------

export const GRUPPEN_MAX = 2000;
/** Groups kept in the stand of a source (the slide shows a choice of them). */
export const GRUPPEN_STAND_MAX = 300;

export interface ZabbixGruppe {
  groupid: string;
  name: string;
  hostids: string[];
}

/** Host groups with monitored hosts and their hosts. */
export async function gruppenHolen(z: ZabbixZugang, holer?: Holer): Promise<ZabbixGruppe[]> {
  const roh = await rufen<{ groupid?: string; name?: string; hosts?: { hostid?: string }[] }[]>(
    z,
    'hostgroup.get',
    {
      output: ['groupid', 'name'],
      selectHosts: ['hostid'],
      with_monitored_hosts: true,
      limit: GRUPPEN_MAX,
    },
    { holer },
  );
  return (Array.isArray(roh) ? roh : [])
    .filter((g) => /^[0-9]{1,20}$/.test(String(g.groupid)))
    .map((g) => ({
      groupid: String(g.groupid),
      name: text(g.name, 120) || String(g.groupid),
      hostids: (g.hosts ?? []).map((h) => String(h.hostid)).filter((h) => /^[0-9]{1,20}$/.test(h)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'))
    .slice(0, GRUPPEN_MAX);
}

export interface GruppeStand {
  id: string;
  name: string;
  /** Monitored hosts of the group. */
  hosts: number;
  /** Hosts without an open problem. */
  ok: number;
  /** Hosts per worst severity, index 0 (not classified) to 5 (disaster). */
  schwere: number[];
}

/** Per group: hosts, hosts without problem and hosts per worst severity. */
export function gruppenBauen(
  gruppen: ZabbixGruppe[],
  status: Record<string, number>,
): GruppeStand[] {
  return gruppen
    .map((g) => {
      const schwere = [0, 0, 0, 0, 0, 0];
      let hosts = 0;
      let ok = 0;
      for (const h of new Set(g.hostids)) {
        const s = status[h];
        // only monitored hosts are in the status
        if (s === undefined) continue;
        hosts++;
        if (s < 0) ok++;
        else schwere[s]!++;
      }
      return { id: g.groupid, name: g.name, hosts, ok, schwere };
    })
    .filter((g) => g.hosts > 0)
    .slice(0, GRUPPEN_STAND_MAX);
}

export const ENGPASS_ZEILEN = 5;

export interface EngpassStand {
  cpu: { host: string; wert: number }[];
  speicher: { host: string; wert: number }[];
  platte: { host: string; fs: string; wert: number }[];
}

/** Keys of the standard OS templates (Linux by Zabbix agent, Windows by Zabbix agent). */
export const ENGPASS_SCHLUESSEL = {
  cpu: ['system.cpu.util'],
  speicher: ['vm.memory.util', 'vm.memory.size[pused]'],
  platte: 'vfs.fs.dependent.size[*,pused]',
} as const;

/** Key of a choice of groups in the stand (the same function as on the player). */
export { engpassSchluessel } from '@infobildschirme/manifest';

/** The 5 hosts with the highest CPU, memory and disk use (per filesystem), optionally of groups. */
export async function engpaesseHolen(
  z: ZabbixZugang,
  gruppen: readonly string[],
  o: { holer?: Holer; jetzt?: number } = {},
): Promise<EngpassStand> {
  const jetzt = Math.floor((o.jetzt ?? Date.now()) / 1000);
  const grund = {
    output: ['hostid', 'key_', 'lastvalue', 'lastclock'],
    selectHosts: ['hostid', 'name'],
    selectTags: ['tag', 'value'],
    monitored: true,
    limit: NETZ_ITEMS_MAX,
    ...(gruppen.length ? { groupids: [...gruppen] } : {}),
  };
  type Roh = {
    key_?: string;
    lastvalue?: string;
    lastclock?: string;
    hosts?: { name?: string }[];
    tags?: { tag?: string; value?: string }[];
  }[];
  const [genau, platten] = await Promise.all([
    rufen<Roh>(
      z,
      'item.get',
      { ...grund, filter: { key_: [...ENGPASS_SCHLUESSEL.cpu, ...ENGPASS_SCHLUESSEL.speicher] } },
      { holer: o.holer },
    ),
    rufen<Roh>(
      z,
      'item.get',
      { ...grund, search: { key_: ENGPASS_SCHLUESSEL.platte }, searchWildcardsEnabled: true },
      { holer: o.holer },
    ),
  ]);
  const wert = (i: Roh[number]) => {
    const zeit = Number(i.lastclock) || 0;
    const v = i.lastvalue === undefined || i.lastvalue === '' ? NaN : Number(i.lastvalue);
    return Number.isFinite(v) && zeit > 0 && jetzt - zeit <= NETZ_ALT_S
      ? Math.min(100, Math.max(0, v))
      : null;
  };
  const top = <T extends { wert: number }>(l: T[]) =>
    l.sort((a, b) => b.wert - a.wert).slice(0, ENGPASS_ZEILEN);
  const host = (i: Roh[number]) => text(i.hosts?.[0]?.name, 120) || '?';
  const liste = (keys: readonly string[]) => {
    // one value per host (Linux and Windows keys never both on one host; if so, the higher)
    const m = new Map<string, number>();
    for (const i of Array.isArray(genau) ? genau : []) {
      const w = wert(i);
      if (w === null || !keys.includes(text(i.key_, 255))) continue;
      const h = host(i);
      m.set(h, Math.max(m.get(h) ?? 0, w));
    }
    return top([...m].map(([h, w]) => ({ host: h, wert: w })));
  };
  return {
    cpu: liste(ENGPASS_SCHLUESSEL.cpu),
    speicher: liste(ENGPASS_SCHLUESSEL.speicher),
    platte: top(
      (Array.isArray(platten) ? platten : []).flatMap((i) => {
        const key = text(i.key_, 255);
        const w = wert(i);
        if (w === null || !key.startsWith('vfs.fs.dependent.size[') || !key.endsWith(',pused]')) {
          return [];
        }
        const fs =
          text(i.tags?.find((t) => t.tag === 'filesystem')?.value, 60) ||
          text(key.slice('vfs.fs.dependent.size['.length, -',pused]'.length), 60);
        return [{ host: host(i), fs, wert: w }];
      }),
    ),
  };
}

// ---------- Standort-Verbindungen (0.120.0) ----------

export const TUNNEL_SCHLUESSEL = ['vpn.tunnel.status[fgVpnTunEntStatus'];
export const TUNNEL_MAX = 2000;

export interface StandorteStand {
  tunnel: { firewall: string; standort: string | null; tunnel: string; oben: boolean | null }[];
  orte: string[];
}

/** VPN tunnels of all firewalls with their state; sites from the host tag of the firewalls. */
export function standorteBauen(
  items: NetzItem[],
  standorte: Map<string, string | null>,
): StandorteStand {
  const gesehen = new Set<string>();
  const tunnel: StandorteStand['tunnel'] = [];
  for (const i of items) {
    const name = i.tags.tunnel;
    if (!name || !i.key.startsWith('vpn.tunnel.status[')) continue;
    const k = `${i.host}|${name}`;
    if (gesehen.has(k)) continue;
    gesehen.add(k);
    tunnel.push({
      firewall: i.host,
      standort: standorte.get(i.hostid) ?? null,
      tunnel: name,
      oben: i.wert === null ? null : i.wert === 2,
    });
  }
  const orte = [...new Set([...standorte.values()].filter((s): s is string => !!s))].sort((a, b) =>
    a.localeCompare(b, 'de'),
  );
  return {
    tunnel: tunnel
      .sort(
        (a, b) =>
          a.firewall.localeCompare(b.firewall, 'de') || a.tunnel.localeCompare(b.tunnel, 'de'),
      )
      .slice(0, TUNNEL_MAX),
    orte: orte.slice(0, 200),
  };
}

export async function standorteHolenAlle(
  z: ZabbixZugang,
  o: { holer?: Holer; jetzt?: number } = {},
): Promise<StandorteStand> {
  const items = await itemsHolen(z, TUNNEL_SCHLUESSEL, o);
  const hosts = [...new Set(items.map((i) => i.hostid))];
  return standorteBauen(items, await standorteHolen(z, hosts, o.holer));
}
