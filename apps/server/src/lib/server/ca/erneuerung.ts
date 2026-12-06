// Automatic renewal of the server certificates (spec 3.2): the worker issues the gateway
// certificate and the manifest signing certificate itself with the intermediate CA, on its
// first start and again 30 days before they expire. Keys and certificates live in their own
// volume (worker writes, gateway reads). The intermediate CA is renewed by hand; it only
// gets a warning.
import { X509Certificate, createPrivateKey, randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import { join } from 'node:path';
import type { Pool } from 'pg';
import { signiererAus, type Signierer } from '../manifest/signatur.ts';
import { issueGatewayCert, issueManifestCert, type PemPaar } from './ca.ts';

export const SERVER_ZERTIFIKATE = ['gateway', 'manifest'] as const;
export type ServerZertifikat = (typeof SERVER_ZERTIFIKATE)[number];

/** Renewal starts this many days before expiry. */
export const VORLAUF_TAGE = 30;
/** Warning in the admin overview when not renewed this many days before expiry. */
export const WARNUNG_TAGE = 14;
/** Warning for the intermediate CA (spec 3.2: prepare the change 6 months ahead). */
export const ZWISCHEN_WARNUNG_TAGE = 183;

const DAY_MS = 24 * 60 * 60_000;

/** Host names for the gateway certificate, taken from GATEWAY_URL. */
export function gatewayHosts(gatewayUrl: string): string[] {
  const host = new URL(gatewayUrl).hostname.replace(/^\[(.*)\]$/, '$1');
  if (!host) throw new Error('GATEWAY_URL enthält keinen Hostnamen');
  return [host];
}

export function dateien(pfad: string, art: ServerZertifikat) {
  return { key: join(pfad, `${art}.key.pem`), cert: join(pfad, `${art}.crt.pem`) };
}

async function lesen(datei: string): Promise<string | null> {
  try {
    return await readFile(datei, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
}

/** Reads key and certificate of one kind; null when one of them is missing. */
export async function paarLesen(pfad: string, art: ServerZertifikat): Promise<PemPaar | null> {
  const d = dateien(pfad, art);
  const [keyPem, certPem] = await Promise.all([lesen(d.key), lesen(d.cert)]);
  return keyPem && certPem ? { keyPem, certPem } : null;
}

/**
 * Why the certificate needs to be issued anew, or null when it is fine. Never renews when a
 * new certificate would not live longer (the intermediate CA limits the lifetime).
 */
export function erneuerungsGrund(
  paar: PemPaar | null,
  zwischenCertPem: string,
  jetzt: Date,
  hosts: readonly string[] | null,
  vorlaufTage = VORLAUF_TAGE,
): string | null {
  if (!paar) return 'fehlt';
  let cert: X509Certificate;
  try {
    cert = new X509Certificate(paar.certPem);
    if (!cert.checkPrivateKey(createPrivateKey(paar.keyPem))) return 'Schlüssel passt nicht';
  } catch {
    return 'nicht lesbar';
  }
  const zwischen = new X509Certificate(zwischenCertPem);
  if (!cert.checkIssued(zwischen) || !cert.verify(zwischen.publicKey)) {
    return 'andere Zwischen-CA';
  }
  if (hosts) {
    for (const h of hosts) {
      const passt = isIP(h) ? cert.checkIP(h) : cert.checkHost(h, { wildcards: false });
      if (!passt) return 'Hostname geändert';
    }
  }
  const ablauf = Date.parse(cert.validTo);
  if (ablauf - jetzt.getTime() > vorlaufTage * DAY_MS) return null;
  // A new certificate would end with the intermediate CA as well: nothing to gain.
  if (Date.parse(zwischen.validTo) - ablauf < DAY_MS) return null;
  return ablauf <= jetzt.getTime() ? 'abgelaufen' : 'läuft bald ab';
}

/** Writes atomically: key first, then the certificate (readers look at the certificate). */
async function schreiben(pfad: string, art: ServerZertifikat, paar: PemPaar): Promise<void> {
  await mkdir(pfad, { recursive: true, mode: 0o700 });
  const d = dateien(pfad, art);
  const tmp = randomBytes(6).toString('hex');
  await writeFile(`${d.key}.${tmp}`, paar.keyPem, { mode: 0o600 });
  await rename(`${d.key}.${tmp}`, d.key);
  await writeFile(`${d.cert}.${tmp}`, paar.certPem, { mode: 0o644 });
  await rename(`${d.cert}.${tmp}`, d.cert);
}

export interface Stand {
  art: ServerZertifikat;
  gueltigBis: Date | null;
  erneuert: boolean;
  grund: string | null;
  fehler: string | null;
}

export interface ErneuerungsOptionen {
  pfad: string;
  zwischen: PemPaar;
  gatewayUrl: string;
  jetzt?: Date;
  vorlaufTage?: number;
  /** For tests: issue with a shorter lifetime. */
  tage?: number;
}

/** Checks both server certificates and issues new ones where needed. */
export async function serverZertifikateErneuern(o: ErneuerungsOptionen): Promise<Stand[]> {
  const jetzt = o.jetzt ?? new Date();
  const ergebnis: Stand[] = [];
  for (const art of SERVER_ZERTIFIKATE) {
    let grund: string | null = null;
    try {
      const hosts = art === 'gateway' ? gatewayHosts(o.gatewayUrl) : null;
      const vorhanden = await paarLesen(o.pfad, art);
      grund = erneuerungsGrund(vorhanden, o.zwischen.certPem, jetzt, hosts, o.vorlaufTage);
      let paar = vorhanden;
      if (grund) {
        paar =
          art === 'gateway'
            ? await issueGatewayCert(o.zwischen, hosts ?? [], o.tage)
            : await issueManifestCert(o.zwischen, o.tage);
        await schreiben(o.pfad, art, paar);
      }
      const gueltigBis = paar ? new Date(new X509Certificate(paar.certPem).validTo) : null;
      ergebnis.push({ art, gueltigBis, erneuert: grund !== null, grund, fehler: null });
    } catch (err) {
      const fehler = err instanceof Error ? err.message : String(err);
      const alt = await paarLesen(o.pfad, art).catch(() => null);
      let gueltigBis: Date | null = null;
      try {
        gueltigBis = alt ? new Date(new X509Certificate(alt.certPem).validTo) : null;
      } catch {
        // unreadable old certificate: no date
      }
      ergebnis.push({ art, gueltigBis, erneuert: false, grund, fehler });
    }
  }
  return ergebnis;
}

/** Writes the state into the database (with log entries for renewals and errors). */
export async function standMelden(
  pool: Pool,
  stand: readonly Stand[],
  zwischenCertPem: string,
): Promise<void> {
  for (const s of stand) {
    await pool.query('SELECT server_zertifikat_melden($1, $2, $3, $4)', [
      s.art,
      s.gueltigBis,
      s.erneuert,
      s.fehler,
    ]);
  }
  const zwischen = new X509Certificate(zwischenCertPem);
  await pool.query('SELECT server_zertifikat_melden($1, $2, false, NULL)', [
    'zwischen',
    new Date(zwischen.validTo),
  ]);
}

export interface Warnung {
  art: 'gateway' | 'manifest' | 'zwischen';
  gueltigBis: Date | null;
  fehler: string | null;
}

/** Warnings for the admin overview (spec 3.2). */
export function warnungenAus(
  zeilen: readonly { art: string; gueltig_bis: Date | null; fehler: string | null }[],
  jetzt = new Date(),
): Warnung[] {
  const warnungen: Warnung[] = [];
  for (const z of zeilen) {
    if (z.art !== 'gateway' && z.art !== 'manifest' && z.art !== 'zwischen') continue;
    const tage = z.art === 'zwischen' ? ZWISCHEN_WARNUNG_TAGE : WARNUNG_TAGE;
    const knapp = !z.gueltig_bis || z.gueltig_bis.getTime() - jetzt.getTime() <= tage * DAY_MS;
    if (knapp) warnungen.push({ art: z.art, gueltigBis: z.gueltig_bis, fehler: z.fehler });
  }
  return warnungen;
}

/** Manifest signer from the certificate store (certificate plus intermediate CA). */
export async function signiererLaden(
  pfad: string,
  zwischenCertPem: string,
): Promise<Signierer | null> {
  const paar = await paarLesen(pfad, 'manifest');
  return paar ? signiererAus(paar.keyPem, paar.certPem.trim() + '\n' + zwischenCertPem) : null;
}
