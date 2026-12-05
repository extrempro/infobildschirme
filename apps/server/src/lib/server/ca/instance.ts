import { settings } from '../settings.ts';
import { loadCa, type Ca } from './ca.ts';

let ca: Promise<Ca> | undefined;

/** Intermediate CA of this server (from the Docker secret), loaded once. */
export function serverCa(): Promise<Ca> {
  const s = settings().ca;
  if (!s) throw new Error('CA ist nicht eingerichtet');
  ca ??= loadCa({ keyPem: s.intermediateKeyPem, certPem: s.intermediateCertPem });
  return ca;
}
