import { describe, expect, it } from 'vitest';
import { HolenFehler, type Holer } from '../spielplan/holen.ts';
import { endpunkt, rufen, standHolen, ZabbixFehler } from './api.ts';

const z = { adresse: 'https://monitoring.example.com/zabbix', token: 'geheim' };

function holer(
  antworten: Record<string, unknown>,
  gesehen: { methode: string; auth?: string }[] = [],
): Holer {
  return async (_url, o) => {
    const anfrage = JSON.parse(o.body!);
    gesehen.push({ methode: anfrage.method, auth: o.kopf?.authorization });
    const a = antworten[anfrage.method];
    if (a instanceof Error) throw a;
    return {
      status: 200,
      text: JSON.stringify({ jsonrpc: '2.0', id: anfrage.id, ...(a as object) }),
    };
  };
}

describe('Zabbix-API', () => {
  it('Endpunkt mit und ohne api_jsonrpc.php', () => {
    expect(endpunkt('https://monitoring.example.com/zabbix/')).toBe(
      'https://monitoring.example.com/zabbix/api_jsonrpc.php',
    );
    expect(endpunkt('https://monitoring.example.com/api_jsonrpc.php?x=1')).toBe(
      'https://monitoring.example.com/api_jsonrpc.php',
    );
  });

  it('Stand: Version ohne Token, Hosts und Probleme mit Bearer-Token', async () => {
    const gesehen: { methode: string; auth?: string }[] = [];
    const s = await standHolen(
      z,
      holer(
        {
          'apiinfo.version': { result: '8.0.1' },
          'host.get': { result: '42' },
          'problem.get': { result: [{ severity: '5' }, { severity: '2' }, { severity: '2' }] },
          'trigger.get': {
            result: [
              {
                description: 'Platte\u0007 fast voll',
                priority: '5',
                lastchange: '1797000000',
                hosts: [{ name: 'Server A' }],
              },
              { priority: '9', lastchange: 'x' },
            ],
          },
        },
        gesehen,
      ),
    );
    expect(s).toEqual({
      version: '8.0.1',
      hosts: 42,
      probleme: [0, 0, 2, 0, 0, 1],
      top: [
        {
          name: 'Platte fast voll',
          host: 'Server A',
          schweregrad: 5,
          seit: new Date(1797000000_000).toISOString(),
        },
        { name: 'Problem', host: '', schweregrad: 5, seit: new Date(0).toISOString() },
      ],
    });
    expect(gesehen).toEqual([
      { methode: 'apiinfo.version', auth: undefined },
      { methode: 'host.get', auth: 'Bearer geheim' },
      { methode: 'problem.get', auth: 'Bearer geheim' },
      { methode: 'trigger.get', auth: 'Bearer geheim' },
    ]);
  });

  it('Fehler werden zu eigenen Meldungen, ohne Rohtext von Zabbix', async () => {
    const mit = (error: object) => holer({ 'host.get': { error } });
    await expect(
      rufen(
        z,
        'host.get',
        {},
        { holer: mit({ code: -32602, message: 'Invalid params.', data: 'Not authorized.' }) },
      ),
    ).rejects.toThrow('Token prüfen');
    await expect(
      rufen(
        z,
        'host.get',
        {},
        {
          holer: mit({
            code: -32500,
            message: 'Application error.',
            data: 'No permissions to call "host.get".',
          }),
        },
      ),
    ).rejects.toThrow('Der Rolle fehlt der API-Zugriff');
    await expect(
      rufen(
        z,
        'host.get',
        {},
        { holer: mit({ code: -1, message: 'x', data: 'irgendwas intern' }) },
      ),
    ).rejects.toThrow(/^Zabbix meldet einen Fehler bei host.get\.$/);
    const keinJson: Holer = async () => ({ status: 200, text: '<html>' });
    await expect(rufen(z, 'host.get', {}, { holer: keinJson })).rejects.toThrow(ZabbixFehler);
    const weg: Holer = async () => {
      throw new HolenFehler('Zieladresse der API ist nicht erlaubt');
    };
    await expect(rufen(z, 'host.get', {}, { holer: weg })).rejects.toThrow(
      'Zieladresse von Zabbix ist nicht erlaubt',
    );
    const verboten: Holer = async () => ({ status: 403, text: '' });
    await expect(rufen(z, 'host.get', {}, { holer: verboten })).rejects.toThrow('Token prüfen');
  });
});
