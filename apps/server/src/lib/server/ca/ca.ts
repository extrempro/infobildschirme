// Own certificate authority for the players (spec 3.2):
// root CA (10 years, key offline) → intermediate CA (3 years, Docker secret) → device and
// gateway certificates. ECDSA throughout: P-384 for the CAs, P-256 for devices (TPM 2.0).
import 'reflect-metadata';
import { createHash, createPrivateKey, randomBytes, webcrypto } from 'node:crypto';
import * as x509 from '@peculiar/x509';

const subtle = webcrypto.subtle;
x509.cryptoProvider.set(webcrypto as unknown as Crypto);

const CA_ALG = { name: 'ECDSA', namedCurve: 'P-384', hash: 'SHA-384' } as const;
const LEAF_ALG = { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' } as const;
const DAY_MS = 24 * 60 * 60_000;
/** Small backdating against clock differences between server and player. */
const BACKDATE_MS = 5 * 60_000;

export const GERAET_TAGE = 365;
export const GATEWAY_TAGE = 397;
export const MANIFEST_TAGE = 397;
/** Name of the manifest signing certificate (spec 6.7). */
export const MANIFEST_CN = 'Infobildschirme Manifest-Signatur';

export interface PemPaar {
  keyPem: string;
  certPem: string;
}

export interface Ca {
  key: CryptoKey;
  cert: x509.X509Certificate;
}

function pem(label: string, der: ArrayBuffer): string {
  const b64 = Buffer.from(der)
    .toString('base64')
    .replace(/(.{64})/g, '$1\n');
  return `-----BEGIN ${label}-----\n${b64}${b64.endsWith('\n') ? '' : '\n'}-----END ${label}-----\n`;
}

function serial(): string {
  // Positive 128-bit serial number (first bit cleared), hex.
  const b = randomBytes(16);
  b[0] = b[0]! & 0x7f;
  return b.toString('hex');
}

async function exportKey(key: CryptoKey): Promise<string> {
  return pem('PRIVATE KEY', await subtle.exportKey('pkcs8', key));
}

/** Imports a PKCS#8 EC key (P-256 or P-384) for signing. */
export async function importSigningKey(keyPem: string): Promise<CryptoKey> {
  const details = createPrivateKey(keyPem).asymmetricKeyDetails;
  const curve =
    details?.namedCurve === 'secp384r1'
      ? 'P-384'
      : details?.namedCurve === 'prime256v1'
        ? 'P-256'
        : null;
  if (!curve) throw new Error('Nur EC-Schlüssel mit P-256 oder P-384 werden unterstützt');
  const der = createPrivateKey(keyPem).export({ format: 'der', type: 'pkcs8' });
  const key = await subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: curve }, false, [
    'sign',
  ]);
  // Node's webcrypto key and the DOM type describe the same object.
  return key as unknown as CryptoKey;
}

export async function loadCa(paar: PemPaar): Promise<Ca> {
  const cert = new x509.X509Certificate(paar.certPem);
  const key = await importSigningKey(paar.keyPem);
  return { key, cert };
}

function signingAlgOf(ca: Ca) {
  const curve = (ca.key.algorithm as EcKeyAlgorithm).namedCurve;
  return curve === 'P-384' ? CA_ALG : LEAF_ALG;
}

/** Root CA: self-signed, 10 years. Its key belongs offline into the password vault. */
export async function createRoot(name = 'Infobildschirme Wurzel-CA', jahre = 10): Promise<PemPaar> {
  const keys = (await subtle.generateKey(CA_ALG, true, ['sign', 'verify'])) as CryptoKeyPair;
  const now = Date.now();
  const cert = await x509.X509CertificateGenerator.createSelfSigned({
    serialNumber: serial(),
    name: `CN=${name}`,
    notBefore: new Date(now - BACKDATE_MS),
    notAfter: new Date(now + jahre * 365 * DAY_MS),
    keys,
    signingAlgorithm: CA_ALG,
    extensions: [
      new x509.BasicConstraintsExtension(true, 1, true),
      new x509.KeyUsagesExtension(
        x509.KeyUsageFlags.keyCertSign | x509.KeyUsageFlags.cRLSign,
        true,
      ),
      await x509.SubjectKeyIdentifierExtension.create(keys.publicKey),
    ],
  });
  return { keyPem: await exportKey(keys.privateKey), certPem: cert.toString('pem') + '\n' };
}

/** Intermediate CA: signed by the root, 3 years, signs only end certificates (pathLen 0). */
export async function createIntermediate(
  root: PemPaar,
  name = 'Infobildschirme Zwischen-CA',
  jahre = 3,
): Promise<PemPaar> {
  const ca = await loadCa(root);
  const keys = (await subtle.generateKey(CA_ALG, true, ['sign', 'verify'])) as CryptoKeyPair;
  const now = Date.now();
  const notAfter = new Date(Math.min(now + jahre * 365 * DAY_MS, ca.cert.notAfter.getTime()));
  const cert = await x509.X509CertificateGenerator.create({
    serialNumber: serial(),
    subject: `CN=${name}`,
    issuer: ca.cert.subject,
    notBefore: new Date(now - BACKDATE_MS),
    notAfter,
    publicKey: keys.publicKey,
    signingKey: ca.key,
    signingAlgorithm: signingAlgOf(ca),
    extensions: [
      new x509.BasicConstraintsExtension(true, 0, true),
      new x509.KeyUsagesExtension(
        x509.KeyUsageFlags.keyCertSign | x509.KeyUsageFlags.cRLSign,
        true,
      ),
      await x509.SubjectKeyIdentifierExtension.create(keys.publicKey),
      await x509.AuthorityKeyIdentifierExtension.create(ca.cert),
    ],
  });
  return { keyPem: await exportKey(keys.privateKey), certPem: cert.toString('pem') + '\n' };
}

/** TLS certificate of the gateway (server authentication), signed by the intermediate CA. */
export async function issueGatewayCert(
  intermediate: PemPaar,
  hosts: readonly string[],
  tage = GATEWAY_TAGE,
): Promise<PemPaar> {
  if (hosts.length === 0) throw new Error('Mindestens ein Hostname für das Gateway');
  const ca = await loadCa(intermediate);
  const keys = (await subtle.generateKey(LEAF_ALG, true, ['sign', 'verify'])) as CryptoKeyPair;
  const now = Date.now();
  const names = hosts.map((h) =>
    /^[0-9.]+$/.test(h) || h.includes(':')
      ? { type: 'ip' as const, value: h }
      : { type: 'dns' as const, value: h },
  );
  const cert = await x509.X509CertificateGenerator.create({
    serialNumber: serial(),
    subject: `CN=${hosts[0]}`,
    issuer: ca.cert.subject,
    notBefore: new Date(now - BACKDATE_MS),
    notAfter: new Date(Math.min(now + tage * DAY_MS, ca.cert.notAfter.getTime())),
    publicKey: keys.publicKey,
    signingKey: ca.key,
    signingAlgorithm: signingAlgOf(ca),
    extensions: [
      new x509.BasicConstraintsExtension(false, undefined, true),
      new x509.KeyUsagesExtension(x509.KeyUsageFlags.digitalSignature, true),
      new x509.ExtendedKeyUsageExtension([x509.ExtendedKeyUsage.serverAuth]),
      new x509.SubjectAlternativeNameExtension(names),
      await x509.SubjectKeyIdentifierExtension.create(keys.publicKey),
      await x509.AuthorityKeyIdentifierExtension.create(ca.cert),
    ],
  });
  return { keyPem: await exportKey(keys.privateKey), certPem: cert.toString('pem') + '\n' };
}

/**
 * Certificate for signing manifests (spec 6.7). The player trusts it via the root CA and
 * checks the extended key usage codeSigning.
 */
export async function issueManifestCert(
  intermediate: PemPaar,
  tage = MANIFEST_TAGE,
): Promise<PemPaar> {
  const ca = await loadCa(intermediate);
  const keys = (await subtle.generateKey(LEAF_ALG, true, ['sign', 'verify'])) as CryptoKeyPair;
  const now = Date.now();
  const cert = await x509.X509CertificateGenerator.create({
    serialNumber: serial(),
    subject: `CN=${MANIFEST_CN}`,
    issuer: ca.cert.subject,
    notBefore: new Date(now - BACKDATE_MS),
    notAfter: new Date(Math.min(now + tage * DAY_MS, ca.cert.notAfter.getTime())),
    publicKey: keys.publicKey,
    signingKey: ca.key,
    signingAlgorithm: signingAlgOf(ca),
    extensions: [
      new x509.BasicConstraintsExtension(false, undefined, true),
      new x509.KeyUsagesExtension(x509.KeyUsageFlags.digitalSignature, true),
      new x509.ExtendedKeyUsageExtension([x509.ExtendedKeyUsage.codeSigning]),
      await x509.SubjectKeyIdentifierExtension.create(keys.publicKey),
      await x509.AuthorityKeyIdentifierExtension.create(ca.cert),
    ],
  });
  return { keyPem: await exportKey(keys.privateKey), certPem: cert.toString('pem') + '\n' };
}

export class CsrFehler extends Error {}

export interface GeraeteZertifikat {
  certPem: string;
  seriennummer: string;
  fingerabdruck: Buffer;
  gueltigBis: Date;
}

/** Checks a CSR: valid signature and an EC P-256 key. Returns the parsed request. */
export async function checkCsr(csrPem: string): Promise<x509.Pkcs10CertificateRequest> {
  let csr: x509.Pkcs10CertificateRequest;
  try {
    csr = new x509.Pkcs10CertificateRequest(csrPem);
  } catch {
    throw new CsrFehler('Die Zertifikatsanfrage ist nicht lesbar.');
  }
  const alg = csr.publicKey.algorithm as EcKeyAlgorithm;
  if (alg.name !== 'ECDSA' || alg.namedCurve !== 'P-256') {
    throw new CsrFehler('Nur Schlüssel vom Typ EC P-256 werden angenommen.');
  }
  if (!(await csr.verify()))
    throw new CsrFehler('Die Signatur der Zertifikatsanfrage stimmt nicht.');
  return csr;
}

/**
 * Device certificate for a player (client authentication), 1 year (spec 6.1). The subject
 * comes from us, not from the CSR: CN and URI name carry the player ID.
 */
export async function signDeviceCsr(
  ca: Ca,
  csrPem: string,
  playerId: string,
  tage = GERAET_TAGE,
): Promise<GeraeteZertifikat> {
  const csr = await checkCsr(csrPem);
  const now = Date.now();
  const seriennummer = serial();
  const publicKey = await csr.publicKey.export(LEAF_ALG, ['verify']);
  const cert = await x509.X509CertificateGenerator.create({
    serialNumber: seriennummer,
    subject: `CN=${playerId}`,
    issuer: ca.cert.subject,
    notBefore: new Date(now - BACKDATE_MS),
    notAfter: new Date(Math.min(now + tage * DAY_MS, ca.cert.notAfter.getTime())),
    publicKey,
    signingKey: ca.key,
    signingAlgorithm: signingAlgOf(ca),
    extensions: [
      new x509.BasicConstraintsExtension(false, undefined, true),
      new x509.KeyUsagesExtension(x509.KeyUsageFlags.digitalSignature, true),
      new x509.ExtendedKeyUsageExtension([x509.ExtendedKeyUsage.clientAuth]),
      new x509.SubjectAlternativeNameExtension([
        { type: 'url', value: `urn:infobildschirme:player:${playerId}` },
      ]),
      await x509.SubjectKeyIdentifierExtension.create(publicKey),
      await x509.AuthorityKeyIdentifierExtension.create(ca.cert),
    ],
  });
  return {
    certPem: cert.toString('pem') + '\n',
    seriennummer,
    fingerabdruck: fingerprint(cert.rawData),
    gueltigBis: cert.notAfter,
  };
}

/** SHA-256 over the DER encoding of a certificate. */
export function fingerprint(der: ArrayBuffer | Buffer | Uint8Array): Buffer {
  return createHash('sha256')
    .update(Buffer.from(der as ArrayBuffer))
    .digest();
}

export function fingerprintOfPem(certPem: string): Buffer {
  return fingerprint(new x509.X509Certificate(certPem).rawData);
}
