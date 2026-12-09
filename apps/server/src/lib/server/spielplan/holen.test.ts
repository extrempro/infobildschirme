import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { adressePruefen, holen, HolenFehler, sichererLookup, verboteneAdresse } from './holen.ts';

describe('verboteneAdresse', () => {
  it('sperrt Server selbst, Link-Local, Metadaten, Multicast', () => {
    for (const ip of [
      '127.0.0.1',
      '127.1.2.3',
      '::1',
      '0.0.0.0',
      '::',
      '169.254.169.254',
      'fe80::1',
      'fd00:ec2::254',
      '224.0.0.1',
      '::ffff:127.0.0.1',
      '::ffff:169.254.169.254',
      'kein-ip',
    ]) {
      expect(verboteneAdresse(ip), ip).toBe(true);
    }
  });
  it('erlaubt öffentliche und interne Netze', () => {
    for (const ip of ['203.0.113.10', '10.0.0.5', '192.168.1.2', '172.16.0.1', '2001:db8::1']) {
      expect(verboteneAdresse(ip), ip).toBe(false);
    }
  });
  it('Loopback nur mit Erlaubnis (Tests)', () => {
    expect(verboteneAdresse('127.0.0.1', true)).toBe(false);
    expect(verboteneAdresse('169.254.169.254', true)).toBe(true);
  });
});

describe('adressePruefen', () => {
  it('nimmt https und http', () => {
    expect(adressePruefen(' https://api.example.com/spielplan.json ')).toEqual({
      ok: true,
      url: 'https://api.example.com/spielplan.json',
    });
    expect(adressePruefen('http://10.0.0.5:8080/x').ok).toBe(true);
  });
  it('lehnt Unpassendes mit Meldung ab', () => {
    const faelle: [string, string][] = [
      ['api.example.com', 'vollständige Adresse'],
      ['ftp://api.example.com/x', 'https:// oder http://'],
      ['file:///etc/passwd', 'https:// oder http://'],
      ['https://nutzer:pw@api.example.com/', 'Zugangsdaten'],
      ['http://localhost:3000/', 'Server selbst'],
      ['http://127.0.0.1/', 'nicht erlaubt'],
      ['http://[::1]/', 'nicht erlaubt'],
      ['http://169.254.169.254/latest/meta-data', 'nicht erlaubt'],
      [`https://api.example.com/${'x'.repeat(1000)}`, 'zu lang'],
    ];
    for (const [roh, teil] of faelle) {
      const p = adressePruefen(roh);
      expect(p.ok, roh).toBe(false);
      if (!p.ok) expect(p.fehler, roh).toContain(teil);
    }
  });
});

describe('sichererLookup', () => {
  it('lehnt Namen ab, die auf den Server selbst zeigen', async () => {
    const err = await new Promise<NodeJS.ErrnoException | null>((resolve) =>
      sichererLookup(false)('localhost', {}, (e) => resolve(e)),
    );
    expect(err?.code).toBe('EVERBOTEN');
  });
});

describe('holen (gegen einen lokalen Testserver)', () => {
  let server: Server;
  let basis: string;
  beforeAll(async () => {
    server = createServer((req, res) => {
      if (req.url === '/gut') res.end('{"ok":true}');
      else if (req.url === '/gross') res.end('x'.repeat(5000));
      else if (req.url === '/laenge') {
        res.writeHead(200, { 'content-length': '999999' });
        res.end();
      } else if (req.url === '/weiter') res.writeHead(302, { location: '/gut' }).end();
      else if (req.url === '/schleife') res.writeHead(302, { location: '/schleife' }).end();
      else if (req.url === '/metadaten')
        res.writeHead(302, { location: 'http://169.254.169.254/' }).end();
      else if (req.url === '/langsam') setTimeout(() => res.end('{}'), 2000);
      else res.writeHead(404).end();
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    basis = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });
  const o = { timeoutMs: 1000, maxBytes: 1024, loopback: true };

  it('liest die Antwort und folgt Weiterleitungen', async () => {
    expect(await holen(`${basis}/gut`, o)).toEqual({ status: 200, text: '{"ok":true}' });
    expect(await holen(`${basis}/weiter`, o)).toEqual({ status: 200, text: '{"ok":true}' });
    expect((await holen(`${basis}/fehlt`, o)).status).toBe(404);
  });
  it('Grenzen: Größe, Zeit, Weiterleitungen', async () => {
    await expect(holen(`${basis}/gross`, o)).rejects.toThrow('zu groß');
    await expect(holen(`${basis}/laenge`, o)).rejects.toThrow('zu groß');
    await expect(holen(`${basis}/langsam`, { ...o, timeoutMs: 200 })).rejects.toThrow(
      'Zeitüberschreitung',
    );
    await expect(holen(`${basis}/schleife`, o)).rejects.toThrow('Zu viele Weiterleitungen');
  });
  it('Weiterleitung auf Metadaten ist verboten', async () => {
    await expect(holen(`${basis}/metadaten`, o)).rejects.toThrow('nicht erlaubt');
  });
  it('ohne Erlaubnis ist der Server selbst gesperrt', async () => {
    await expect(holen(`${basis}/gut`, { ...o, loopback: false })).rejects.toThrow(
      new HolenFehler('Zieladresse der API ist nicht erlaubt'),
    );
  });
});
