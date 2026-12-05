import 'reflect-metadata';
import { X509Certificate, webcrypto } from 'node:crypto';
import * as x509 from '@peculiar/x509';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  CsrFehler,
  checkCsr,
  createIntermediate,
  createRoot,
  fingerprintOfPem,
  issueGatewayCert,
  loadCa,
  signDeviceCsr,
  type PemPaar,
} from './ca.ts';

let root: PemPaar;
let zwischen: PemPaar;

async function csrPem(
  alg: EcKeyGenParams & { hash: string } = { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' },
) {
  const keys = (await webcrypto.subtle.generateKey(alg, true, ['sign', 'verify'])) as CryptoKeyPair;
  const csr = await x509.Pkcs10CertificateRequestGenerator.create({
    name: 'CN=beliebig',
    keys,
    signingAlgorithm: alg,
  });
  return csr.toString('pem');
}

beforeAll(async () => {
  root = await createRoot();
  zwischen = await createIntermediate(root);
});

describe('CA-Aufbau', () => {
  it('Wurzel ist selbst signiert, CA, 10 Jahre', () => {
    const c = new X509Certificate(root.certPem);
    expect(c.ca).toBe(true);
    expect(c.checkIssued(c)).toBe(true);
    const jahre = (new Date(c.validTo).getTime() - Date.now()) / (365 * 864e5);
    expect(jahre).toBeGreaterThan(9.9);
  });

  it('Zwischen-CA ist von der Wurzel signiert, 3 Jahre', () => {
    const w = new X509Certificate(root.certPem);
    const z = new X509Certificate(zwischen.certPem);
    expect(z.ca).toBe(true);
    expect(z.checkIssued(w)).toBe(true);
    expect(z.verify(w.publicKey)).toBe(true);
    const jahre = (new Date(z.validTo).getTime() - Date.now()) / (365 * 864e5);
    expect(jahre).toBeGreaterThan(2.9);
    expect(jahre).toBeLessThan(3.1);
  });

  it('Schlüssel kommen als PKCS#8 heraus und lassen sich wieder laden', async () => {
    expect(zwischen.keyPem).toContain('BEGIN PRIVATE KEY');
    const ca = await loadCa(zwischen);
    expect(ca.cert.subject).toContain('Zwischen-CA');
  });
});

describe('Gerätezertifikat', () => {
  it('signiert eine P-256-CSR für 1 Jahr mit Player-ID und clientAuth', async () => {
    const ca = await loadCa(zwischen);
    const id = '11111111-1111-4111-8111-111111111111';
    const g = await signDeviceCsr(ca, await csrPem(), id);
    const c = new X509Certificate(g.certPem);
    expect(c.subject).toBe(`CN=${id}`);
    expect(c.ca).toBe(false);
    expect(c.subjectAltName).toContain(`urn:infobildschirme:player:${id}`);
    expect(c.keyUsage).toContain('1.3.6.1.5.5.7.3.2');
    expect(c.verify(new X509Certificate(zwischen.certPem).publicKey)).toBe(true);
    const tage = (g.gueltigBis.getTime() - Date.now()) / 864e5;
    expect(Math.round(tage)).toBe(365);
    expect(g.seriennummer).toMatch(/^[0-9a-f]{32}$/);
    expect(g.fingerabdruck.equals(fingerprintOfPem(g.certPem))).toBe(true);
  });

  it('lehnt andere Schlüssel und kaputte Anfragen ab', async () => {
    await expect(
      checkCsr(await csrPem({ name: 'ECDSA', namedCurve: 'P-384', hash: 'SHA-384' })),
    ).rejects.toThrow(CsrFehler);
    await expect(
      checkCsr('-----BEGIN CERTIFICATE REQUEST-----\nAAAA\n-----END CERTIFICATE REQUEST-----'),
    ).rejects.toThrow(/nicht lesbar/);
  });

  it('lehnt eine CSR mit falscher Signatur ab', async () => {
    const pem = await csrPem();
    const der = Buffer.from(pem.replace(/-----[^-]+-----|\s/g, ''), 'base64');
    der[der.length - 5]! ^= 0xff;
    const kaputt = `-----BEGIN CERTIFICATE REQUEST-----\n${der.toString('base64')}\n-----END CERTIFICATE REQUEST-----`;
    await expect(checkCsr(kaputt)).rejects.toThrow(CsrFehler);
  });
});

describe('Gateway-Zertifikat', () => {
  it('enthält die Hostnamen und serverAuth', async () => {
    const g = await issueGatewayCert(zwischen, [
      'gateway.signage.example.com',
      'localhost',
      '127.0.0.1',
    ]);
    const c = new X509Certificate(g.certPem);
    expect(c.subjectAltName).toContain('DNS:gateway.signage.example.com');
    expect(c.subjectAltName).toContain('IP Address:127.0.0.1');
    expect(c.keyUsage).toContain('1.3.6.1.5.5.7.3.1');
    expect(c.checkHost('localhost')).toBe('localhost');
  });
});
