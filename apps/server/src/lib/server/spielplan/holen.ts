// HTTP GET for the Spielplan-API with protection against SSRF: the address can be changed
// by the IT in the admin UI, so the worker must not be pointed at itself or at cloud
// metadata. Checked are the address as written, every redirect target and the IP address
// the connection actually uses (lookup hook, so DNS answers cannot slip through).
import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP } from 'node:net';

export class HolenFehler extends Error {}

export interface Antwort {
  status: number;
  text: string;
}

export interface HolenOptionen {
  timeoutMs: number;
  maxBytes: number;
  /** Only for tests on one machine: allow loopback (SPIELPLAN_ERLAUBE_LOOPBACK). */
  loopback?: boolean;
  maxWeiterleitungen?: number;
  /** Accept header; default JSON. */
  accept?: string;
  /** POST with this body (JSON-RPC, 0.112.0); POST never follows redirects. */
  body?: string;
  /** Further headers (e.g. Authorization); never logged. */
  kopf?: Record<string, string>;
}

export type Holer = (url: string, o: HolenOptionen) => Promise<Antwort>;

const gesperrt = new BlockList();
gesperrt.addSubnet('0.0.0.0', 8, 'ipv4'); // "this network"
gesperrt.addSubnet('169.254.0.0', 16, 'ipv4'); // link-local, cloud metadata
gesperrt.addSubnet('224.0.0.0', 3, 'ipv4'); // multicast and reserved
gesperrt.addAddress('::', 'ipv6');
gesperrt.addSubnet('fe80::', 10, 'ipv6'); // link-local
gesperrt.addSubnet('ff00::', 8, 'ipv6'); // multicast
gesperrt.addSubnet('fd00:ec2::', 32, 'ipv6'); // metadata service (IPv6)

const loopbackNetz = new BlockList();
loopbackNetz.addSubnet('127.0.0.0', 8, 'ipv4');
loopbackNetz.addAddress('::1', 'ipv6');

/** IPv4 inside IPv6 (::ffff:a.b.c.d) as IPv4. */
function normal(ip: string): { ip: string; art: 'ipv4' | 'ipv6' } {
  const m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (m) return { ip: m[1]!, art: 'ipv4' };
  return { ip, art: isIP(ip) === 6 ? 'ipv6' : 'ipv4' };
}

/** Addresses the worker must never fetch from. */
export function verboteneAdresse(ip: string, loopback = false): boolean {
  if (!isIP(ip.replace(/^\[|\]$/g, ''))) return true;
  const n = normal(ip.replace(/^\[|\]$/g, ''));
  if (gesperrt.check(n.ip, n.art)) return true;
  return !loopback && loopbackNetz.check(n.ip, n.art);
}

export type Pruefung = { ok: true; url: string } | { ok: false; fehler: string };

/** Checks an address as entered (format, no credentials, no forbidden literal host). */
export function adressePruefen(roh: string, loopback = false): Pruefung {
  const wert = roh.trim();
  if (wert.length > 1000) return { ok: false, fehler: 'Die Adresse ist zu lang.' };
  let u: URL;
  try {
    u = new URL(wert);
  } catch {
    return {
      ok: false,
      fehler: 'Gib eine vollständige Adresse ein, z. B. https://api.example.com/spielplan.',
    };
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') {
    return { ok: false, fehler: 'Die Adresse muss mit https:// oder http:// beginnen.' };
  }
  if (u.username || u.password) {
    return { ok: false, fehler: 'Zugangsdaten gehören nicht in die Adresse.' };
  }
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (!loopback && (host === 'localhost' || host.endsWith('.localhost'))) {
    return { ok: false, fehler: 'Adressen auf dem Server selbst sind nicht erlaubt.' };
  }
  if (isIP(host) && verboteneAdresse(host, loopback)) {
    return {
      ok: false,
      fehler: 'Diese Adresse ist nicht erlaubt (Server selbst, Link-Local oder Metadaten).',
    };
  }
  return { ok: true, url: u.toString() };
}

type LookupRueckruf = (
  err: NodeJS.ErrnoException | null,
  address: string | LookupAddress[],
  family?: number,
) => void;

/** DNS lookup that refuses forbidden addresses (used for every connection). */
export function sichererLookup(loopback: boolean) {
  return (host: string, options: object, cb: LookupRueckruf) => {
    dnsLookup(host, { ...options, all: true }, (err, adressen) => {
      if (err) return cb(err, []);
      const liste = adressen as LookupAddress[];
      if (liste.length === 0 || liste.some((a) => verboteneAdresse(a.address, loopback))) {
        const e = new Error('verbotene Zieladresse') as NodeJS.ErrnoException;
        e.code = 'EVERBOTEN';
        return cb(e, []);
      }
      const all = (options as { all?: boolean }).all;
      if (all) return cb(null, liste);
      cb(null, liste[0]!.address, liste[0]!.family);
    });
  };
}

function einmal(
  url: URL,
  o: HolenOptionen,
): Promise<{ status: number; ort: string | null; daten: Buffer }> {
  const modul = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = modul.request(
      url,
      {
        method: o.body === undefined ? 'GET' : 'POST',
        headers: {
          accept: o.accept ?? 'application/json',
          'user-agent': 'infobildschirme-worker',
          ...(o.body === undefined
            ? {}
            : {
                'content-type': 'application/json',
                'content-length': String(Buffer.byteLength(o.body)),
              }),
          ...o.kopf,
        },
        lookup: sichererLookup(!!o.loopback) as unknown as http.RequestOptions['lookup'],
        timeout: o.timeoutMs,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400) {
          res.resume();
          resolve({ status, ort: res.headers.location ?? null, daten: Buffer.alloc(0) });
          return;
        }
        const laenge = Number(res.headers['content-length'] ?? '0');
        if (laenge > o.maxBytes) {
          res.destroy();
          reject(new HolenFehler('Antwort der API zu groß'));
          return;
        }
        const teile: Buffer[] = [];
        let summe = 0;
        res.on('data', (b: Buffer) => {
          summe += b.length;
          if (summe > o.maxBytes) {
            res.destroy();
            reject(new HolenFehler('Antwort der API zu groß'));
            return;
          }
          teile.push(b);
        });
        res.on('end', () => resolve({ status, ort: null, daten: Buffer.concat(teile) }));
        res.on('error', () => reject(new HolenFehler('API nicht erreichbar')));
      },
    );
    const gesamt = setTimeout(() => {
      req.destroy(new HolenFehler('API antwortet nicht (Zeitüberschreitung)'));
    }, o.timeoutMs);
    req.on('close', () => clearTimeout(gesamt));
    req.on('timeout', () =>
      req.destroy(new HolenFehler('API antwortet nicht (Zeitüberschreitung)')),
    );
    req.on('error', (err: NodeJS.ErrnoException) => {
      if (err instanceof HolenFehler) reject(err);
      else if (err.code === 'EVERBOTEN')
        reject(new HolenFehler('Zieladresse der API ist nicht erlaubt'));
      else reject(new HolenFehler('API nicht erreichbar'));
    });
    req.end(o.body);
  });
}

/** GET with at most a few redirects; each target is checked again. Answer as bytes. */
export async function holenDaten(
  start: string,
  o: HolenOptionen,
): Promise<{ status: number; daten: Buffer }> {
  let url = start;
  for (let i = 0; i <= (o.maxWeiterleitungen ?? 3); i++) {
    const p = adressePruefen(url, o.loopback);
    if (!p.ok) throw new HolenFehler('Zieladresse der API ist nicht erlaubt');
    const r = await einmal(new URL(p.url), o);
    if (r.status >= 300 && r.status < 400) {
      if (!r.ort || o.body !== undefined)
        throw new HolenFehler(`API antwortet mit Fehler ${r.status}`);
      url = new URL(r.ort, p.url).toString();
      continue;
    }
    return { status: r.status, daten: r.daten };
  }
  throw new HolenFehler('Zu viele Weiterleitungen der API');
}

/** GET as text (UTF-8), for the API itself. */
export const holen: Holer = async (start, o) => {
  const r = await holenDaten(start, o);
  return { status: r.status, text: r.daten.toString('utf8') };
};
