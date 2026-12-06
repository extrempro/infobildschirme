import { X509Certificate } from 'node:crypto';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createIntermediate, createRoot, issueGatewayCert, type PemPaar } from './ca.ts';
import {
  dateien,
  erneuerungsGrund,
  gatewayHosts,
  paarLesen,
  serverZertifikateErneuern,
  signiererLaden,
  standMelden,
  warnungenAus,
} from './erneuerung.ts';
import { signaturPruefen } from '../manifest/signatur.ts';

const DAY = 864e5;
const URL_GW = 'wss://gateway.signage.example.com:8443/v1/verbinden';

let wurzel: PemPaar;
let zwischen: PemPaar;
let pfad: string;

beforeAll(async () => {
  wurzel = await createRoot('Test Wurzel');
  zwischen = await createIntermediate(wurzel, 'Test Zwischen');
});
beforeEach(async () => {
  pfad = await mkdtemp(join(tmpdir(), 'zertifikate-'));
});
afterEach(async () => {
  await rm(pfad, { recursive: true, force: true });
});

describe('gatewayHosts', () => {
  it('nimmt den Hostnamen aus GATEWAY_URL, auch ohne Port und für IPv6', () => {
    expect(gatewayHosts(URL_GW)).toEqual(['gateway.signage.example.com']);
    expect(gatewayHosts('wss://gateway.signage.example.com/v1/verbinden')).toEqual([
      'gateway.signage.example.com',
    ]);
    expect(gatewayHosts('wss://[::1]:8443/v1/verbinden')).toEqual(['::1']);
  });
});

describe('serverZertifikateErneuern', () => {
  it('stellt beim ersten Lauf beide Zertifikate aus und legt den Schlüssel geschützt ab', async () => {
    const stand = await serverZertifikateErneuern({ pfad, zwischen, gatewayUrl: URL_GW });
    expect(stand.map((s) => [s.art, s.erneuert, s.grund, s.fehler])).toEqual([
      ['gateway', true, 'fehlt', null],
      ['manifest', true, 'fehlt', null],
    ]);
    const gw = await paarLesen(pfad, 'gateway');
    const cert = new X509Certificate(gw!.certPem);
    expect(cert.checkHost('gateway.signage.example.com')).toBeTruthy();
    expect(cert.checkIssued(new X509Certificate(zwischen.certPem))).toBe(true);
    expect((await stat(dateien(pfad, 'gateway').key)).mode & 0o777).toBe(0o600);
    expect((await stat(dateien(pfad, 'manifest').key)).mode & 0o777).toBe(0o600);
  });

  it('lässt gültige Zertifikate in Ruhe', async () => {
    await serverZertifikateErneuern({ pfad, zwischen, gatewayUrl: URL_GW });
    const vorher = await readFile(dateien(pfad, 'gateway').cert, 'utf8');
    const stand = await serverZertifikateErneuern({ pfad, zwischen, gatewayUrl: URL_GW });
    expect(stand.every((s) => !s.erneuert)).toBe(true);
    expect(await readFile(dateien(pfad, 'gateway').cert, 'utf8')).toBe(vorher);
    expect(stand[0]!.gueltigBis!.getTime()).toBeGreaterThan(Date.now() + 390 * DAY);
  });

  it('erneuert 30 Tage vor Ablauf, nicht früher', async () => {
    await serverZertifikateErneuern({ pfad, zwischen, gatewayUrl: URL_GW, tage: 31 });
    let stand = await serverZertifikateErneuern({ pfad, zwischen, gatewayUrl: URL_GW });
    expect(stand.every((s) => !s.erneuert)).toBe(true);
    const jetzt = new Date(Date.now() + 2 * DAY);
    stand = await serverZertifikateErneuern({ pfad, zwischen, gatewayUrl: URL_GW, jetzt });
    expect(stand.map((s) => [s.erneuert, s.grund])).toEqual([
      [true, 'läuft bald ab'],
      [true, 'läuft bald ab'],
    ]);
  });

  it('erneuert bei neuem Hostnamen und bei neuer Zwischen-CA', async () => {
    await serverZertifikateErneuern({ pfad, zwischen, gatewayUrl: URL_GW });
    let stand = await serverZertifikateErneuern({
      pfad,
      zwischen,
      gatewayUrl: 'wss://neu.signage.example.com/v1/verbinden',
    });
    expect(stand.map((s) => s.grund)).toEqual(['Hostname geändert', null]);

    const neueZwischen = await createIntermediate(wurzel, 'Neue Zwischen');
    stand = await serverZertifikateErneuern({ pfad, zwischen: neueZwischen, gatewayUrl: URL_GW });
    expect(stand.map((s) => s.grund)).toEqual(['andere Zwischen-CA', 'andere Zwischen-CA']);
  });

  it('erneuert, wenn Schlüssel und Zertifikat nicht zusammenpassen oder kaputt sind', async () => {
    await serverZertifikateErneuern({ pfad, zwischen, gatewayUrl: URL_GW });
    const fremd = await issueGatewayCert(zwischen, ['gateway.signage.example.com']);
    await writeFile(dateien(pfad, 'gateway').key, fremd.keyPem);
    await writeFile(dateien(pfad, 'manifest').cert, 'kein Zertifikat');
    const stand = await serverZertifikateErneuern({ pfad, zwischen, gatewayUrl: URL_GW });
    expect(stand.map((s) => s.grund)).toEqual(['Schlüssel passt nicht', 'nicht lesbar']);
  });

  it('erneuert nicht täglich, wenn die Zwischen-CA selbst bald endet', async () => {
    const kurz = await createIntermediate(wurzel, 'Kurze Zwischen', 20 / 365);
    await serverZertifikateErneuern({ pfad, zwischen: kurz, gatewayUrl: URL_GW });
    const stand = await serverZertifikateErneuern({ pfad, zwischen: kurz, gatewayUrl: URL_GW });
    expect(stand.every((s) => !s.erneuert)).toBe(true);
  });

  it('meldet einen Fehler und behält das alte Zertifikat', async () => {
    await serverZertifikateErneuern({ pfad, zwischen, gatewayUrl: URL_GW, tage: 10 });
    const kaputt = { keyPem: 'kein Schlüssel', certPem: zwischen.certPem };
    const stand = await serverZertifikateErneuern({ pfad, zwischen: kaputt, gatewayUrl: URL_GW });
    expect(stand.every((s) => s.fehler !== null && !s.erneuert)).toBe(true);
    expect(stand[0]!.gueltigBis).not.toBeNull();
  });
});

describe('erneuerungsGrund', () => {
  it('erkennt ein fehlendes und ein abgelaufenes Zertifikat', async () => {
    expect(erneuerungsGrund(null, zwischen.certPem, new Date(), null)).toBe('fehlt');
    const paar = await issueGatewayCert(zwischen, ['gateway.signage.example.com'], 5);
    const spaeter = new Date(Date.now() + 6 * DAY);
    expect(erneuerungsGrund(paar, zwischen.certPem, spaeter, null)).toBe('abgelaufen');
  });

  it('prüft IP-Adressen als IP', async () => {
    const paar = await issueGatewayCert(zwischen, ['10.0.0.10']);
    expect(erneuerungsGrund(paar, zwischen.certPem, new Date(), ['10.0.0.10'])).toBeNull();
    expect(erneuerungsGrund(paar, zwischen.certPem, new Date(), ['10.0.0.11'])).toBe(
      'Hostname geändert',
    );
  });
});

describe('signiererLaden', () => {
  it('signiert mit dem Zertifikat aus der Ablage, prüfbar gegen die Wurzel', async () => {
    expect(await signiererLaden(pfad, zwischen.certPem)).toBeNull();
    await serverZertifikateErneuern({ pfad, zwischen, gatewayUrl: URL_GW });
    const s = (await signiererLaden(pfad, zwischen.certPem))!;
    const inhalt = '{"schema":1}';
    expect(signaturPruefen(inhalt, s.signieren(inhalt), s.zertifikat, wurzel.certPem)).toBe(true);
  });
});

describe('standMelden', () => {
  it('meldet beide Zertifikate und das Ablaufdatum der Zwischen-CA', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const stand = await serverZertifikateErneuern({ pfad, zwischen, gatewayUrl: URL_GW });
    await standMelden({ query } as never, stand, zwischen.certPem);
    expect(query).toHaveBeenCalledTimes(3);
    expect(query.mock.calls.map((c) => (c[1] as unknown[])[0])).toEqual([
      'gateway',
      'manifest',
      'zwischen',
    ]);
    expect((query.mock.calls[0]![1] as unknown[])[2]).toBe(true);
  });
});

describe('warnungenAus', () => {
  const jetzt = new Date('2027-03-01T12:00:00Z');
  const in_ = (tage: number) => new Date(jetzt.getTime() + tage * DAY);

  it('warnt 14 Tage vor Ablauf, für die Zwischen-CA 6 Monate vorher', () => {
    const w = warnungenAus(
      [
        { art: 'gateway', gueltig_bis: in_(15), fehler: null },
        { art: 'manifest', gueltig_bis: in_(14), fehler: 'kaputt' },
        { art: 'zwischen', gueltig_bis: in_(180), fehler: null },
      ],
      jetzt,
    );
    expect(w.map((x) => [x.art, x.fehler])).toEqual([
      ['manifest', 'kaputt'],
      ['zwischen', null],
    ]);
  });

  it('warnt, wenn ein Zertifikat fehlt, und übergeht Unbekanntes', () => {
    const w = warnungenAus(
      [
        { art: 'gateway', gueltig_bis: null, fehler: 'fehlt' },
        { art: 'zwischen', gueltig_bis: in_(400), fehler: null },
        { art: 'anderes', gueltig_bis: null, fehler: null },
      ],
      jetzt,
    );
    expect(w.map((x) => x.art)).toEqual(['gateway']);
  });
});
