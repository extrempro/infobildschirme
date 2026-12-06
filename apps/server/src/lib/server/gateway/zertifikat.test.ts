import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createIntermediate, createRoot, issueGatewayCert, type PemPaar } from '../ca/ca.ts';
import { dateien, serverZertifikateErneuern } from '../ca/erneuerung.ts';
import { gatewayTlsAbwarten, gatewayTlsLesen } from './zertifikat.ts';

let wurzel: PemPaar;
let zwischen: PemPaar;
let pfad: string;
const URL_GW = 'wss://localhost:8443/v1/verbinden';

beforeAll(async () => {
  wurzel = await createRoot('Test Wurzel');
  zwischen = await createIntermediate(wurzel, 'Test Zwischen');
});
beforeEach(async () => {
  pfad = await mkdtemp(join(tmpdir(), 'gw-zertifikat-'));
});
afterEach(async () => {
  await rm(pfad, { recursive: true, force: true });
});

describe('gatewayTlsLesen', () => {
  it('liefert nichts, solange das Zertifikat fehlt', async () => {
    expect(await gatewayTlsLesen(pfad, zwischen.certPem, wurzel.certPem)).toBeNull();
  });

  it('liest Schlüssel und Kette und bemerkt eine Erneuerung am Fingerabdruck', async () => {
    await serverZertifikateErneuern({ pfad, zwischen, gatewayUrl: URL_GW });
    const a = (await gatewayTlsLesen(pfad, zwischen.certPem, wurzel.certPem))!;
    expect(a.tls.cert).toContain(zwischen.certPem.trim());
    expect(a.tls.ca).toEqual([zwischen.certPem, wurzel.certPem]);
    await serverZertifikateErneuern({
      pfad,
      zwischen,
      gatewayUrl: 'wss://127.0.0.1:8443/v1/verbinden',
    });
    const b = (await gatewayTlsLesen(pfad, zwischen.certPem, wurzel.certPem))!;
    expect(b.fingerabdruck).not.toBe(a.fingerabdruck);
  });

  it('übergeht einen halb geschriebenen Stand (Schlüssel passt nicht)', async () => {
    await serverZertifikateErneuern({ pfad, zwischen, gatewayUrl: URL_GW });
    const fremd = await issueGatewayCert(zwischen, ['localhost']);
    await writeFile(dateien(pfad, 'gateway').key, fremd.keyPem);
    expect(await gatewayTlsLesen(pfad, zwischen.certPem, wurzel.certPem)).toBeNull();
  });
});

describe('gatewayTlsAbwarten', () => {
  it('wartet, bis das Zertifikat da ist, und gibt sonst auf', async () => {
    const t = { tls: { key: 'k', cert: 'c', ca: [] }, fingerabdruck: 'f' };
    const lesen = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(t);
    await expect(gatewayTlsAbwarten(lesen, { pauseMs: 1 })).resolves.toBe(t);
    await expect(gatewayTlsAbwarten(async () => null, { versuche: 2, pauseMs: 1 })).rejects.toThrow(
      /Worker/,
    );
  });
});
