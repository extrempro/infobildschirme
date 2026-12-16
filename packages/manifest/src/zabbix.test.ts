import { describe, expect, it } from 'vitest';
import {
  engpassSchluessel,
  livePruefen,
  tunnelZiel,
  zabbixStandorteSchema,
  zabbixEngpaesseSchema,
  zabbixGruppenSchema,
  zabbixFirewallsSchema,
  zabbixFolieSchema,
  zabbixWanSchema,
  zabbixWlanSchema,
} from './zabbix.ts';

const quelle = '11111111-1111-4111-8111-111111111111';

describe('Zabbix-Folie und Live-Daten', () => {
  it('Folie: Quelle, Ansicht, Titel', () => {
    const f = {
      id: '22222222-2222-4222-8222-222222222222',
      art: 'vorlage',
      vorlage: 'zabbix',
      dauer_ms: 15_000,
      quelle,
      ansicht: 'uebersicht',
      titel: null,
    };
    expect(zabbixFolieSchema.parse(f)).toEqual(f);
    expect(zabbixFolieSchema.safeParse({ ...f, ansicht: 'tabelle' }).success).toBe(false);
    const s = { ...f, ansicht: 'statistik', items: ['101', '102'], zeitraum: '24h' };
    expect(zabbixFolieSchema.parse(s)).toEqual(s);
    expect(zabbixFolieSchema.safeParse({ ...s, items: ['1', '2', '3', '4', '5'] }).success).toBe(
      false,
    );
    expect(zabbixFolieSchema.safeParse({ ...s, items: ['abc'] }).success).toBe(false);
    expect(zabbixFolieSchema.safeParse({ ...s, zeitraum: '30d' }).success).toBe(false);
    expect(zabbixFolieSchema.safeParse({ ...f, token: 'x' }).success).toBe(false);
    expect(zabbixFolieSchema.parse({ ...f, ansicht: 'wan' })).toMatchObject({ ansicht: 'wan' });
  });

  it('Stand: Firewalls mit Grenzen', () => {
    const fw = {
      name: 'Firewall A',
      standort: null,
      grad: -1,
      cpu: 23,
      speicher: null,
      platte: 40,
      sitzungen: 10,
      laufzeit: 3600,
      ha: { modus: 'aktiv-passiv', mitglieder: 2, synchron: 2 },
    };
    expect(zabbixFirewallsSchema.parse([fw])).toEqual([fw]);
    expect(zabbixFirewallsSchema.safeParse([{ ...fw, cpu: 101 }]).success).toBe(false);
    expect(zabbixFirewallsSchema.safeParse([{ ...fw, grad: 6 }]).success).toBe(false);
    expect(zabbixFirewallsSchema.safeParse([{ ...fw, ha: { ...fw.ha, modus: 'x' } }]).success).toBe(
      false,
    );
    expect(zabbixFirewallsSchema.safeParse(Array(21).fill(fw)).success).toBe(false);
    expect(
      zabbixFolieSchema.safeParse({
        ...{
          id: '22222222-2222-4222-8222-222222222222',
          art: 'vorlage',
          vorlage: 'zabbix',
          dauer_ms: 15_000,
          quelle,
          titel: null,
        },
        ansicht: 'firewalls',
      }).success,
    ).toBe(true);
  });

  it('Stand: Host-Gruppen und Engpässe mit Grenzen', () => {
    const g = [{ id: '2', name: 'Server', hosts: 3, ok: 1, schwere: [0, 0, 0, 0, 1, 1] }];
    expect(zabbixGruppenSchema.parse(g)).toEqual(g);
    expect(zabbixGruppenSchema.safeParse([{ ...g[0], schwere: [0, 0] }]).success).toBe(false);
    const e = {
      cpu: [{ host: 'A', wert: 94 }],
      speicher: [],
      platte: [{ host: 'B', fs: '/', wert: 91 }],
    };
    expect(zabbixEngpaesseSchema.parse({ '': e, '3,7': e })).toEqual({ '': e, '3,7': e });
    expect(zabbixEngpaesseSchema.safeParse({ 'x;y': e }).success).toBe(false);
    expect(
      zabbixEngpaesseSchema.safeParse({ '': { ...e, cpu: [{ host: 'A', wert: 101 }] } }).success,
    ).toBe(false);
    expect(engpassSchluessel(['7', '3'])).toBe('3,7');
  });

  it('Standorte: Ziel eines Tunnels am Namen, Schema', () => {
    const orte = ['Standort A', 'Standort B', 'Standort B2'];
    expect(tunnelZiel('vpn-zu-standort_b', orte, 'Standort A')).toBe('Standort B');
    expect(tunnelZiel('VPN Standort B2 Backup', orte, 'Standort A')).toBe('Standort B2');
    expect(tunnelZiel('zu-standort-a', orte, 'Standort A')).toBeNull();
    expect(tunnelZiel('dialup', orte, null)).toBeNull();
    const s = {
      tunnel: [{ firewall: 'FW A', standort: null, tunnel: 't1', oben: true }],
      orte: ['Standort A'],
    };
    expect(zabbixStandorteSchema.parse(s)).toEqual(s);
    expect(zabbixStandorteSchema.safeParse({ ...s, orte: [''] }).success).toBe(false);
    expect(
      zabbixFolieSchema.safeParse({
        id: '22222222-2222-4222-8222-222222222222',
        art: 'vorlage',
        vorlage: 'zabbix',
        dauer_ms: 15_000,
        quelle,
        titel: null,
        ansicht: 'standorte',
        zuordnung: [{ firewall: 'FW A', tunnel: 't1', ziel: null }],
      }).success,
    ).toBe(true);
  });

  it('Stand: WLAN mit Grenzen', () => {
    const w = {
      standorte: [{ name: null, online: 1, gesamt: 2, unbekannt: 0, geraete: 3 }],
      unten: [{ name: 'AP 1', standort: null, grund: 'unten' }],
      online: 1,
      gesamt: 2,
      geraete: 3,
    };
    expect(zabbixWlanSchema.parse(w)).toEqual(w);
    expect(zabbixWlanSchema.safeParse({ ...w, unten: Array(31).fill(w.unten[0]) }).success).toBe(
      false,
    );
    expect(
      zabbixWlanSchema.safeParse({ ...w, unten: [{ ...w.unten[0], grund: 'weg' }] }).success,
    ).toBe(false);
    expect(zabbixWlanSchema.safeParse({ ...w, online: -1 }).success).toBe(false);
  });

  it('Live: ein neuerer Server mit zusätzlichen Feldern bricht ältere Player nicht', () => {
    const live = {
      abgerufen_am: '2026-12-15T10:00:00.000Z',
      quellen: {
        [quelle]: {
          name: 'Monitoring A',
          stand: { version: '8.0.0', hosts: 1, probleme: [0, 0, 0, 0, 0, 0], neu: { x: 1 } },
          stand_am: '2026-12-15T10:00:00.000Z',
          fehler: null,
          neu: true,
        },
      },
      neu: 1,
    };
    const l = livePruefen(live);
    expect(l?.quellen[quelle]?.stand).toEqual({
      version: '8.0.0',
      hosts: 1,
      probleme: [0, 0, 0, 0, 0, 0],
    });
  });

  it('Stand: WAN mit Grenzen', () => {
    const fw = {
      name: 'Firewall A',
      standort: null,
      leitungen: [
        { name: 'wan1', beschreibung: '', oben: true, ein: 1, aus: null, bandbreite: 1e9 },
      ],
      pruefungen: [
        {
          name: 'Internet',
          leitungen: [{ name: 'wan1', lebt: false, latenz: null, jitter: null, verlust: null }],
        },
      ],
    };
    expect(zabbixWanSchema.parse([fw])).toEqual([fw]);
    expect(zabbixWanSchema.safeParse(Array(21).fill(fw)).success).toBe(false);
    // unknown fields of a newer server are dropped, not rejected (0.121.0)
    expect(zabbixWanSchema.parse([{ ...fw, extra: 1 }])).toEqual([fw]);
    expect(
      zabbixWanSchema.safeParse([{ ...fw, leitungen: [{ ...fw.leitungen[0], oben: 'ja' }] }])
        .success,
    ).toBe(false);
  });

  it('Live: gültige Daten, Zeit mit Bruchteilen und Versatz aus der Datenbank', () => {
    const live = {
      abgerufen_am: '2026-12-15T10:00:00.000Z',
      quellen: {
        [quelle]: {
          name: 'Monitoring A',
          stand: {
            version: '8.0.0',
            hosts: 3,
            probleme: [0, 0, 1, 0, 2, 0],
            top: [{ name: 'Platte', host: 'A', schweregrad: 4, seit: '2026-12-15T09:00:00.000Z' }],
          },
          stand_am: '2026-12-15T09:59:01.123456+00:00',
          fehler: null,
        },
      },
    };
    expect(livePruefen(live)).toEqual(live);
    // anything wrong counts as none
    expect(livePruefen({ ...live, quellen: { x: live.quellen[quelle] } })).toBeNull();
    expect(livePruefen({ abgerufen_am: 'gestern', quellen: {} })).toBeNull();
    const kaputt = structuredClone(live);
    kaputt.quellen[quelle]!.stand.probleme = [1, 2];
    expect(livePruefen(kaputt)).toBeNull();
  });
});
