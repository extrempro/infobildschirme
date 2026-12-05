// Server certificate of the gateway from the certificate store (spec 3.2). The worker writes
// it; the gateway waits for it at start and picks up renewals without a restart.
import { X509Certificate, createHash, createPrivateKey } from 'node:crypto';
import { paarLesen } from '../ca/erneuerung.ts';
import type { GatewayOptions } from './server.ts';

export interface GatewayTls {
  tls: GatewayOptions['tls'];
  /** SHA-256 of the certificate, to notice a renewal. */
  fingerabdruck: string;
}

/** Reads key and certificate; null while they are missing or do not belong together yet. */
export async function gatewayTlsLesen(
  pfad: string,
  zwischenCertPem: string,
  wurzelCertPem: string,
): Promise<GatewayTls | null> {
  const paar = await paarLesen(pfad, 'gateway');
  if (!paar) return null;
  try {
    if (!new X509Certificate(paar.certPem).checkPrivateKey(createPrivateKey(paar.keyPem))) {
      return null;
    }
  } catch {
    return null;
  }
  return {
    tls: {
      key: paar.keyPem,
      cert: paar.certPem.trim() + '\n' + zwischenCertPem,
      ca: [zwischenCertPem, wurzelCertPem],
    },
    fingerabdruck: createHash('sha256').update(paar.certPem).digest('hex'),
  };
}

/** Waits until the worker has written the certificate (first start). */
export async function gatewayTlsAbwarten(
  lesen: () => Promise<GatewayTls | null>,
  { versuche = 60, pauseMs = 2000 } = {},
): Promise<GatewayTls> {
  for (let i = 0; i < versuche; i++) {
    const t = await lesen();
    if (t) return t;
    await new Promise((r) => setTimeout(r, pauseMs));
  }
  throw new Error('Gateway-Zertifikat fehlt – läuft der Worker?');
}
