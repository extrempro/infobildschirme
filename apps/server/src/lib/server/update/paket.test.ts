import { createHash, X509Certificate } from 'node:crypto';
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zstdCompressSync } from 'node:zlib';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createIntermediate, createRoot, issueManifestCert, type PemPaar } from '../ca/ca.ts';
import { signaturPruefen, signiererAus } from '../manifest/signatur.ts';
import {
  paketPruefen,
  PaketFehler,
  secureBootLesen,
  updateSignieren,
  type UpdateInhalt,
} from './paket.ts';

const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const system = Buffer.alloc(100_000, 'system-');
const gepackt = zstdCompressSync(system);
const kernel = Buffer.from('kernel-paket');

const ordner: string[] = [];
afterEach(() => {
  for (const o of ordner.splice(0)) rmSync(o, { recursive: true, force: true });
});

function inhalt(): UpdateInhalt {
  return {
    art: 'infobildschirme-update',
    version: '0.11.0',
    system: {
      datei: 'system.raw.zst',
      sha256: sha(gepackt),
      groesse: gepackt.length,
      entpackt_sha256: sha(system),
      entpackt_groesse: system.length,
    },
    kernel: { datei: 'kernel.efi', sha256: sha(kernel), groesse: kernel.length },
  };
}

function paket(json: unknown = inhalt(), dateien: Record<string, Buffer> = {}): string {
  const o = mkdtempSync(join(tmpdir(), 'update-'));
  ordner.push(o);
  writeFileSync(join(o, 'inhalt.json'), JSON.stringify(json) + '\n');
  for (const [name, data] of Object.entries({
    'system.raw.zst': gepackt,
    'kernel.efi': kernel,
    ...dateien,
  })) {
    writeFileSync(join(o, name), data);
  }
  return o;
}

let wurzel: PemPaar;
let zwischen: PemPaar;
let manifest: PemPaar;
beforeAll(async () => {
  wurzel = await createRoot('Test Wurzel');
  zwischen = await createIntermediate(wurzel, 'Test Zwischen');
  manifest = await issueManifestCert(zwischen);
});

describe('Update-Paket', () => {
  it('prüft Dateien und entpacktes System und signiert den Inhalt', async () => {
    const { inhalt: i, text } = await paketPruefen(paket());
    expect(i.version).toBe('0.11.0');
    expect(JSON.parse(text)).toEqual(inhalt());
    const s = signiererAus(manifest.keyPem, manifest.certPem + zwischen.certPem);
    const u = updateSignieren(text, s, new Date('2026-12-09T10:00:00Z'));
    expect(u.inhalt).toBe(text);
    expect(u.version).toBe(sha(Buffer.from(text)).slice(0, 32));
    expect(u.erstellt_am).toBe('2026-12-09T10:00:00.000Z');
    expect(signaturPruefen(u.inhalt, u.signatur, u.zertifikat, wurzel.certPem)).toBe(true);
  });

  it('Baudatum: gelesen, aber nicht signiert (Player lesen den Inhalt strikt)', async () => {
    expect((await paketPruefen(paket())).gebautAm).toBeNull();
    const gebaut_am = '2026-12-23T10:00:00Z';
    const p = await paketPruefen(paket({ ...inhalt(), gebaut_am }));
    expect(p.gebautAm).toBe(gebaut_am);
    expect(p.text).toBe(JSON.stringify(inhalt()));
    await expect(paketPruefen(paket({ ...inhalt(), gebaut_am: 'gestern' }))).rejects.toThrow(
      'gebaut_am ist ungültig',
    );
  });

  const falsch: [string, () => string, RegExp][] = [
    [
      'Kernel verändert',
      () => paket(undefined, { 'kernel.efi': Buffer.from('anderer-kern') }),
      /kernel.efi: Prüfsumme/,
    ],
    [
      'System zu groß',
      () => paket(undefined, { 'system.raw.zst': Buffer.concat([gepackt, Buffer.from('x')]) }),
      /Bytes|größer/,
    ],
    [
      'entpackt anders',
      () => paket({ ...inhalt(), system: { ...inhalt().system, entpackt_sha256: sha(kernel) } }),
      /entpacktes System: Prüfsumme/,
    ],
    [
      'kein zstd',
      () => {
        const roh = Buffer.from('kein zstd');
        return paket(
          { ...inhalt(), system: { ...inhalt().system, sha256: sha(roh), groesse: roh.length } },
          { 'system.raw.zst': roh },
        );
      },
      /entpacken/,
    ],
    [
      'Version mit Schrägstrich',
      () => paket({ ...inhalt(), version: '../x' }),
      /Version \.\.\/x geht nicht/,
    ],
    [
      'Version mit Zusatz',
      () => paket({ ...inhalt(), version: '0.41.0-rc1' }),
      /Version 0\.41\.0-rc1 geht nicht: erlaubt sind nur drei Zahlen/,
    ],
    ['zusätzliches Feld', () => paket({ ...inhalt(), befehl: 'x' }), /ungültig/],
    [
      'anderer Dateiname',
      () => paket({ ...inhalt(), kernel: { ...inhalt().kernel, datei: '../kernel.efi' } }),
      /kernel.datei ist ungültig/,
    ],
    [
      'Verweis statt Datei',
      () => {
        const o = paket();
        rmSync(join(o, 'kernel.efi'));
        symlinkSync(join(paket(), 'kernel.efi'), join(o, 'kernel.efi'));
        return o;
      },
      /kernel.efi fehlt oder ist keine Datei/,
    ],
  ];
  for (const [name, bauen, meldung] of falsch) {
    it(`lehnt ab: ${name}`, async () => {
      const fehler = await paketPruefen(bauen()).catch((e: unknown) => e);
      expect(fehler).toBeInstanceOf(PaketFehler);
      expect((fehler as Error).message).toMatch(meldung);
    });
  }

  it('lehnt kaputtes JSON ab', async () => {
    const o = paket();
    writeFileSync(join(o, 'inhalt.json'), '{');
    await expect(paketPruefen(o)).rejects.toThrow('inhalt.json ist kein JSON');
  });
});

describe('Secure-Boot-Zertifikat im Paket (0.126.0)', () => {
  const mitDatei = (text?: string) => {
    const o = mkdtempSync(join(tmpdir(), 'sb-'));
    ordner.push(o);
    if (text !== undefined) writeFileSync(join(o, 'secure-boot.pem'), text);
    return o;
  };

  it('ohne Datei nichts, mit Zertifikat Name, Ablauf und Fingerabdruck', async () => {
    expect(await secureBootLesen(mitDatei())).toBeNull();
    const z = await createRoot('Test Secure Boot', 2);
    const x = new X509Certificate(z.certPem);
    expect(await secureBootLesen(mitDatei(z.certPem))).toEqual({
      name: 'Test Secure Boot',
      gueltig_bis: new Date(x.validTo).toISOString(),
      fingerabdruck: x.fingerprint256.replaceAll(':', '').toLowerCase(),
    });
  });

  it('lehnt Schlüssel, mehrere Zertifikate und Unsinn ab', async () => {
    const z = await createRoot('Test Secure Boot', 2);
    for (const [text, fehler] of [
      [z.keyPem + z.certPem, /enthält einen Schlüssel/],
      [z.certPem + z.certPem, /kein Zertifikat/],
      ['kein Zertifikat', /kein Zertifikat/],
      ['x'.repeat(17 * 1024), /keine gültige Datei/],
    ] as const) {
      const f = await secureBootLesen(mitDatei(text)).catch((e: unknown) => e);
      expect(f).toBeInstanceOf(PaketFehler);
      expect((f as Error).message).toMatch(fehler);
    }
    const o = mitDatei();
    symlinkSync('/etc/hostname', join(o, 'secure-boot.pem'));
    await expect(secureBootLesen(o)).rejects.toThrow(/keine gültige Datei/);
  });
});
