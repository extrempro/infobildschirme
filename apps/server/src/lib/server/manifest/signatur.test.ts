import { beforeAll, describe, expect, it } from 'vitest';
import {
  createIntermediate,
  createRoot,
  issueGatewayCert,
  issueManifestCert,
  type PemPaar,
} from '../ca/ca.ts';
import { signaturPruefen, signiererAus, signiererAusUmgebung } from './signatur.ts';

let wurzel: PemPaar;
let zwischen: PemPaar;
let manifest: PemPaar;

beforeAll(async () => {
  wurzel = await createRoot('Test Wurzel');
  zwischen = await createIntermediate(wurzel, 'Test Zwischen');
  manifest = await issueManifestCert(zwischen);
});

describe('Manifest-Signatur', () => {
  it('signiert und prüft gegen die Wurzel-CA', () => {
    const s = signiererAus(manifest.keyPem, manifest.certPem + zwischen.certPem);
    const inhalt = '{"schema":1,"name":"Foyer – Ä"}';
    const sig = s.signieren(inhalt);
    expect(signaturPruefen(inhalt, sig, s.zertifikat, wurzel.certPem)).toBe(true);
    expect(signaturPruefen(inhalt + ' ', sig, s.zertifikat, wurzel.certPem)).toBe(false);
  });

  it('lehnt eine fremde Wurzel und eine Kette ohne Zwischen-CA ab', async () => {
    const s = signiererAus(manifest.keyPem, manifest.certPem + zwischen.certPem);
    const sig = s.signieren('x');
    const fremd = await createRoot('Fremd');
    expect(signaturPruefen('x', sig, s.zertifikat, fremd.certPem)).toBe(false);
    expect(signaturPruefen('x', sig, manifest.certPem, wurzel.certPem)).toBe(false);
  });

  it('nimmt nur ein Zertifikat mit codeSigning und passendem Schlüssel', async () => {
    const gateway = await issueGatewayCert(zwischen, ['localhost']);
    expect(() => signiererAus(gateway.keyPem, gateway.certPem)).toThrow(/codeSigning/);
    const anderes = await issueManifestCert(zwischen);
    expect(() => signiererAus(anderes.keyPem, manifest.certPem)).toThrow(/passt nicht/);
    expect(() => signiererAus(zwischen.keyPem, manifest.certPem)).toThrow(/P-256/);
  });

  it('liest die Einstellungen aus der Umgebung', () => {
    expect(signiererAusUmgebung({})).toBeNull();
    // Without a key the certificate file is not read (empty secret = off).
    expect(signiererAusUmgebung({ MANIFEST_SIGNATUR_CERT_FILE: '/gibt/es/nicht.pem' })).toBeNull();
    expect(() => signiererAusUmgebung({ MANIFEST_SIGNATUR_KEY: manifest.keyPem })).toThrow(
      /CERT fehlt/,
    );
    expect(
      signiererAusUmgebung({
        MANIFEST_SIGNATUR_KEY: manifest.keyPem,
        MANIFEST_SIGNATUR_CERT: manifest.certPem + zwischen.certPem,
      })?.zertifikat,
    ).toContain('BEGIN CERTIFICATE');
  });
});
