// Signature of manifests (spec 6.7): ECDSA P-256 with SHA-256 over the UTF-8 bytes of the
// manifest text, DER-encoded and base64. The certificate (with intermediate CA) travels
// along; the player trusts only the root CA and checks the key usage codeSigning.
import { X509Certificate, createPrivateKey, sign, verify } from 'node:crypto';
import { readSetting } from '../config.ts';

export interface Signierer {
  /** Signing certificate and intermediate CA, PEM. */
  zertifikat: string;
  signieren(inhalt: string): string;
}

const CODE_SIGNING = '1.3.6.1.5.5.7.3.3';

export function signiererAus(keyPem: string, certPem: string): Signierer {
  const key = createPrivateKey(keyPem);
  if (key.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') {
    throw new Error('Manifest-Signatur: Schlüssel muss EC P-256 sein');
  }
  const cert = new X509Certificate(certPem);
  if (!cert.checkPrivateKey(key)) {
    throw new Error('Manifest-Signatur: Schlüssel passt nicht zum Zertifikat');
  }
  if (!(cert.keyUsage ?? []).includes(CODE_SIGNING)) {
    throw new Error('Manifest-Signatur: Zertifikat ohne Verwendungszweck codeSigning');
  }
  return {
    zertifikat: certPem.trim() + '\n',
    signieren: (inhalt) =>
      sign('sha256', Buffer.from(inhalt, 'utf8'), { key, dsaEncoding: 'der' }).toString('base64'),
  };
}

/** Signer from MANIFEST_SIGNATUR_KEY/_CERT (or *_FILE); null when not set up. */
export function signiererAusUmgebung(env: NodeJS.ProcessEnv = process.env): Signierer | null {
  // Like the CA settings: without a key (empty secret) signing is off and the certificate
  // file is not read at all.
  const key = readSetting('MANIFEST_SIGNATUR_KEY', env);
  if (!key) return null;
  const cert = readSetting('MANIFEST_SIGNATUR_CERT', env);
  if (!cert) throw new Error('MANIFEST_SIGNATUR_CERT fehlt zum Schlüssel der Manifest-Signatur');
  return signiererAus(key, cert);
}

/**
 * Checks a signature against the first certificate of the chain and the chain against the
 * root CA (as the player does it).
 */
export function signaturPruefen(
  inhalt: string,
  signatur: string,
  kettePem: string,
  wurzelPem: string,
): boolean {
  const pems =
    kettePem.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) ?? [];
  if (pems.length < 2) return false;
  const [blatt, zwischen] = pems.map((p) => new X509Certificate(p)) as [
    X509Certificate,
    X509Certificate,
  ];
  const wurzel = new X509Certificate(wurzelPem);
  const jetzt = Date.now();
  const gueltig = (c: X509Certificate) =>
    Date.parse(c.validFrom) <= jetzt && jetzt <= Date.parse(c.validTo);
  if (!gueltig(blatt) || !gueltig(zwischen)) return false;
  if (!blatt.verify(zwischen.publicKey) || !zwischen.verify(wurzel.publicKey)) return false;
  if (!zwischen.ca || !(blatt.keyUsage ?? []).includes(CODE_SIGNING)) return false;
  return verify(
    'sha256',
    Buffer.from(inhalt, 'utf8'),
    { key: blatt.publicKey, dsaEncoding: 'der' },
    Buffer.from(signatur, 'base64'),
  );
}
