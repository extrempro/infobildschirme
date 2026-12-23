import { describe, expect, it } from 'vitest';
import type { Live, ZabbixFolie } from '@infobildschirme/manifest';
import {
  achse24,
  wocheTage,
  bitText,
  linienPfad,
  netzDaten,
  skalaWert,
  altHinweis,
  dauerText,
  engpaesseDaten,
  gruppenDaten,
  firewallsDaten,
  laufzeitText,
  standorteDaten,
  karteDaten,
  statistikDaten,
  wanDaten,
  wlanDaten,
  wertText,
  zabbixDaten,
  ZEILEN,
} from './zabbix.ts';

const quelle = '11111111-1111-4111-8111-111111111111';
const folie: ZabbixFolie = {
  id: '22222222-2222-4222-8222-222222222222',
  art: 'vorlage',
  vorlage: 'zabbix',
  dauer_ms: 15_000,
  quelle,
  ansicht: 'uebersicht',
  titel: null,
};
const jetzt = Date.parse('2026-12-15T10:00:00Z');
const problem = (i: number, grad = 4) => ({
  name: `Problem ${i}`,
  host: `Host ${i}`,
  schweregrad: grad,
  seit: new Date(jetzt - (i + 1) * 3_600_000).toISOString(),
});
function live(standAm: string | null, top = [problem(0, 5), problem(1)]): Live {
  return {
    abgerufen_am: new Date(jetzt).toISOString(),
    quellen: {
      [quelle]: {
        name: 'Monitoring A',
        stand: standAm ? { version: '8.0.0', hosts: 42, probleme: [0, 1, 2, 0, 4, 1], top } : null,
        stand_am: standAm,
        fehler: null,
      },
    },
  };
}

describe('Zabbix-Folie', () => {
  it('Dauer in Worten', () => {
    const vor = (min: number) => new Date(jetzt - min * 60_000).toISOString();
    expect(dauerText(vor(0), jetzt)).toBe('gerade eben');
    expect(dauerText(vor(5), jetzt)).toBe('seit 5 Min.');
    expect(dauerText(vor(120), jetzt)).toBe('seit 2 Std.');
    expect(dauerText(vor(190), jetzt)).toBe('seit 3 Std. 10 Min.');
    expect(dauerText(vor(1500), jetzt)).toBe('seit 1 Tag');
    expect(dauerText(vor(3 * 1440), jetzt)).toBe('seit 3 Tagen');
    // a clock running behind never gives a negative time
    expect(dauerText(new Date(jetzt + 60_000).toISOString(), jetzt)).toBe('gerade eben');
  });

  it('Kacheln von „Katastrophe“ abwärts, Titel aus der Datenquelle, weitere Probleme', () => {
    const d = zabbixDaten(folie, live('2026-12-15T09:59:00Z'), false, 'Europe/Berlin', jetzt);
    expect(d.titel).toBe('Monitoring A');
    expect(d.kacheln!.map((k) => [k.name, k.n])).toEqual([
      ['Katastrophe', 1],
      ['Hoch', 4],
      ['Mittel', 0],
      ['Warnung', 2],
      ['Information', 1],
      ['Nicht klassifiziert', 0],
    ]);
    expect(d.hosts).toBe(42);
    expect(d.probleme.map((p) => [p.grad, p.dauer])).toEqual([
      ['Katastrophe', 'seit 1 Std.'],
      ['Hoch', 'seit 2 Std.'],
    ]);
    expect(d.weitere).toBe(6);
    expect(d.stand).toBe('10:59');
    expect(d.hinweis).toBeNull();
  });

  it('eigener Titel, Zeilen je Format', () => {
    const viele = Array.from({ length: 20 }, (_, i) => problem(i));
    const l = live('2026-12-15T09:59:00Z', viele);
    expect(zabbixDaten({ ...folie, titel: 'Netz' }, l, false, 'Europe/Berlin', jetzt).titel).toBe(
      'Netz',
    );
    expect(zabbixDaten(folie, l, false, 'Europe/Berlin', jetzt).probleme).toHaveLength(ZEILEN.quer);
    expect(zabbixDaten(folie, l, true, 'Europe/Berlin', jetzt).probleme).toHaveLength(ZEILEN.hoch);
  });

  it('alte Zahlen und keine Zahlen sagen es', () => {
    expect(
      zabbixDaten(folie, live('2026-12-15T09:50:00Z'), false, 'Europe/Berlin', jetzt).hinweis,
    ).toBe('Zahlen von 10:50 Uhr – Zabbix ist gerade nicht erreichbar.');
    const ohne = zabbixDaten(folie, live(null), false, 'Europe/Berlin', jetzt);
    expect(ohne.kacheln).toBeNull();
    expect(ohne.hinweis).toBe('Noch keine Zahlen von Zabbix.');
    const nichts = zabbixDaten(folie, null, false, 'Europe/Berlin', jetzt);
    expect(nichts.titel).toBe('Zabbix');
    expect(nichts.hinweis).toBe('Noch keine Zahlen von Zabbix.');
  });
});

describe('Zabbix-Statistik', () => {
  it('Werte mit Einheit', () => {
    expect(wertText(0.5, '%')).toBe('0,5 %');
    expect(wertText(87.25, '%')).toBe('87,3 %');
    expect(wertText(1536, 'B')).toBe('1,5 KB');
    expect(wertText(5 * 1024 ** 3, 'B')).toBe('5 GB');
    expect(wertText(12_500_000, 'bps')).toBe('12,5 Mbps');
    expect(wertText(0.0123, 's')).toBe('12,3 ms');
    expect(wertText(1234.5, '')).toBe('1.235');
    expect(wertText(3, 'Prozesse')).toBe('3 Prozesse');
  });

  const s = (folieItems: string[], reihen: Live['quellen'][string]['reihen']): Live => ({
    abgerufen_am: new Date(jetzt).toISOString(),
    quellen: {
      [quelle]: {
        name: 'Monitoring A',
        stand: null,
        stand_am: null,
        fehler: null,
        reihen,
      },
    },
  });
  const t0 = jetzt / 1000 - 24 * 3600;
  const statistik: ZabbixFolie = {
    ...folie,
    ansicht: 'statistik',
    items: ['101', '102'],
    zeitraum: '24h',
  };

  it('je Wert ein Feld mit aktuellem Wert, Spanne, Linie und Zeiten; fehlende Werte benannt', () => {
    const d = statistikDaten(
      statistik,
      s(statistik.items!, {
        '101|24h': {
          host: 'Server A',
          name: 'CPU-Last',
          einheit: '%',
          punkte: [
            [t0, 10],
            [t0 + 12 * 3600, 50],
            [t0 + 24 * 3600, 30],
          ],
          stand_am: new Date(jetzt - 60_000).toISOString(),
        },
      }),
      'Europe/Berlin',
      jetzt,
    );
    expect(d.untertitel).toBe('Letzte 24 Stunden');
    expect(d.stand).toBe('10:59');
    expect(d.hinweis).toBeNull();
    const [a, b] = d.felder;
    expect(a).toMatchObject({
      name: 'CPU-Last',
      host: 'Server A',
      aktuell: '30 %',
      min: '10 %',
      max: '50 %',
    });
    expect(a!.linie).toBe('0,290 500,10 1000,150');
    expect(a!.zeiten).toEqual(['11:00', '23:00', '11:00']);
    expect(a!.beschreibung).toBe('CPU-Last, Server A: zuletzt 30 %, Minimum 10 %, Maximum 50 %.');
    expect(b).toMatchObject({ name: 'Wert fehlt', aktuell: null, linie: '' });
  });

  it('ohne Reihen: Hinweis', () => {
    const d = statistikDaten(statistik, s(statistik.items!, undefined), 'Europe/Berlin', jetzt);
    expect(d.hinweis).toBe('Noch keine Zahlen von Zabbix.');
    expect(d.felder).toHaveLength(2);
  });
});

describe('Zabbix-Karte', () => {
  const karte: ZabbixFolie = {
    ...folie,
    ansicht: 'karte',
    karte: {
      format: 'quer',
      hintergrund: null,
      knoten: [
        { id: 'k1', hostid: '1', name: 'Router', x: 10, y: 20 },
        { id: 'k2', hostid: '2', name: 'Server A', x: 50, y: 50 },
        { id: 'k3', hostid: '3', name: 'Alt', x: 90, y: 80 },
      ],
      verbindungen: [
        { von: 'k1', nach: 'k2' },
        { von: 'k2', nach: 'k3' },
      ],
    },
  };
  const mit = (hoststatus?: Record<string, number>): Live => ({
    abgerufen_am: new Date(jetzt).toISOString(),
    quellen: {
      [quelle]: {
        name: 'Monitoring A',
        stand: {
          version: '8.0.0',
          hosts: 2,
          probleme: [0, 0, 0, 0, 1, 0],
          ...(hoststatus ? { hoststatus } : {}),
        },
        stand_am: new Date(jetzt - 30_000).toISOString(),
        fehler: null,
      },
    },
  });

  it('Zustand je Host mit Wort, Linien, Zusammenfassung', () => {
    const d = karteDaten(karte, mit({ '1': -1, '2': 4 }), 'Europe/Berlin', jetzt);
    expect(d.knoten.map((n) => [n.name, n.zustand, n.wort])).toEqual([
      ['Router', 'ok', null],
      ['Server A', 'problem', 'Hoch'],
      ['Alt', 'fehlt', 'Fehlt in Zabbix'],
    ]);
    expect(d.linien).toEqual([
      { x1: 10, y1: 20, x2: 50, y2: 50, schwer: true },
      { x1: 50, y1: 50, x2: 90, y2: 80, schwer: true },
    ]);
    expect(d.zusammenfassung).toBe('1 Host mit Problemen · 1 ohne Problem · 1 fehlt in Zabbix');
    expect(d.hinweis).toBeNull();
  });

  it('ohne Zustand der Hosts: unbekannt und Hinweis', () => {
    const d = karteDaten(karte, mit(), 'Europe/Berlin', jetzt);
    expect(d.knoten.every((n) => n.zustand === 'unbekannt')).toBe(true);
    expect(d.zusammenfassung).toBe('');
    expect(d.hinweis).toBe('Noch keine Zahlen von Zabbix.');
  });
});

describe('Zabbix-WAN', () => {
  const wan: ZabbixFolie = { ...folie, ansicht: 'wan' };
  const firewall = (name: string, standort: string | null, oben2: boolean | null) => ({
    name,
    standort,
    leitungen: [
      {
        name: 'wan1',
        beschreibung: 'Glasfaser',
        oben: true,
        ein: 4.12e8,
        aus: 9.6e7,
        bandbreite: 1e9,
      },
      { name: 'wan2', beschreibung: '', oben: oben2, ein: 1e6, aus: null, bandbreite: null },
    ],
    pruefungen: [
      {
        name: 'Internet',
        leitungen: [
          { name: 'wan1', lebt: true, latenz: 12, jitter: 1, verlust: 0 },
          { name: 'wan2', lebt: false, latenz: null, jitter: null, verlust: null },
        ],
      },
      {
        name: 'Standort B',
        leitungen: [{ name: 'wan1', lebt: true, latenz: 48, jitter: 9, verlust: 2 }],
      },
      {
        name: 'Cloud',
        leitungen: [{ name: 'wan2', lebt: false, latenz: null, jitter: null, verlust: null }],
      },
    ],
  });
  const mit = (w: unknown, standAm = new Date(jetzt - 60_000).toISOString()): Live => ({
    abgerufen_am: new Date(jetzt).toISOString(),
    quellen: {
      [quelle]: {
        name: 'Monitoring A',
        stand: { version: '8.0.0', hosts: 2, probleme: [0, 0, 0, 0, 0, 0], wan: w as never },
        stand_am: standAm,
        fehler: null,
      },
    },
  });

  it('Leitungen, Prüfungen und Zusammenfassung', () => {
    const d = wanDaten(
      wan,
      mit([firewall('Firewall A', 'Standort A', false)]),
      'Europe/Berlin',
      jetzt,
    );
    expect(d.titel).toBe('Internet und WAN');
    expect(d.gruppen).toHaveLength(1);
    expect(d.gruppen[0]!.name).toBeNull();
    expect(d.gruppen[0]!.leitungen).toEqual([
      {
        name: 'Glasfaser (wan1)',
        zustand: 'gut',
        wort: 'Oben',
        ein: '412 Mbit/s · 41 %',
        aus: '96 Mbit/s · 10 %',
        einProzent: 41,
        ausProzent: 10,
      },
      {
        name: 'wan2',
        zustand: 'aus',
        wort: 'Unten',
        ein: '–',
        aus: '–',
        einProzent: null,
        ausProzent: null,
      },
    ]);
    expect(d.gruppen[0]!.pruefungen.map((p) => [p.name, p.wort, p.werte])).toEqual([
      ['Internet', 'Gut', 'Latenz 12 ms · Jitter 1 ms · Verlust 0 % · 1 von 2 Leitungen antworten'],
      ['Standort B', 'Erhöht', 'Latenz 48 ms · Jitter 9 ms · Verlust 2 %'],
      ['Cloud', 'Keine Antwort', 'auf der Leitung'],
    ]);
    expect(d.zusammenfassung).toBe('1 von 2 Leitungen unten · 1 Prüfung mit erhöhten Werten');
    expect(d.hinweis).toBeNull();
    expect(d.stand).toBe('10:59');
  });

  it('mehrere Firewalls mit Namen und Standort, unbekannter Zustand', () => {
    const d = wanDaten(
      wan,
      mit([firewall('Firewall A', 'Standort A', true), firewall('Firewall B', null, null)]),
      'Europe/Berlin',
      jetzt,
    );
    expect(d.gruppen.map((g) => g.name)).toEqual(['Firewall A · Standort A', 'Firewall B']);
    expect(d.gruppen[1]!.leitungen[1]!.wort).toBe('Keine Daten');
    expect(d.gruppen[0]!.leitungen[1]!.ein).toBe('1 Mbit/s');
    expect(d.zusammenfassung).toBe('Alle 4 Leitungen oben · 2 Prüfungen mit erhöhten Werten');
  });

  it('Hinweise: keine Zahlen, keine Firewall, alte Zahlen', () => {
    expect(wanDaten(wan, null, 'Europe/Berlin', jetzt).hinweis).toBe(
      'Noch keine Zahlen von Zabbix.',
    );
    expect(wanDaten(wan, mit([]), 'Europe/Berlin', jetzt).hinweis).toBe(
      'Zabbix meldet keine Firewall mit SD-WAN-Prüfungen.',
    );
    const alt = wanDaten(
      wan,
      mit([firewall('A', null, true)], new Date(jetzt - 3_600_000).toISOString()),
      'Europe/Berlin',
      jetzt,
    );
    expect(alt.hinweis).toBe('Zahlen von 10:00 Uhr – Zabbix ist gerade nicht erreichbar.');
  });

  it('Bitraten in Worten', () => {
    expect(bitText(1.25e9)).toBe('1,3 Gbit/s');
    expect(bitText(2.5e7)).toBe('25 Mbit/s');
    expect(bitText(8e5)).toBe('800 kbit/s');
    expect(bitText(12)).toBe('12 bit/s');
  });
});

describe('Zabbix-Firewalls', () => {
  const fws: ZabbixFolie = { ...folie, ansicht: 'firewalls' };
  const fw = (name: string, o: Record<string, unknown> = {}) => ({
    name,
    standort: null,
    grad: -1,
    cpu: 23,
    speicher: 61,
    platte: 40,
    sitzungen: 48210,
    laufzeit: 41 * 86_400,
    ha: { modus: 'aktiv-passiv', mitglieder: 2, synchron: 2 },
    ...o,
  });
  const mit = (f: unknown, standAm = new Date(jetzt - 60_000).toISOString()): Live => ({
    abgerufen_am: new Date(jetzt).toISOString(),
    quellen: {
      [quelle]: {
        name: 'Monitoring A',
        stand: { version: '8.0.0', hosts: 2, probleme: [0, 0, 0, 0, 0, 0], firewalls: f as never },
        stand_am: standAm,
        fehler: null,
      },
    },
  });

  it('Karten mit Zustand, Auslastung in Worten, Angaben, Neustart; Probleme zuerst', () => {
    const d = firewallsDaten(
      fws,
      mit([
        fw('Firewall A', { standort: 'Standort A' }),
        fw('Firewall B', {
          grad: 4,
          cpu: 86,
          speicher: 92.4,
          laufzeit: 2 * 3600 + 600,
          ha: { modus: 'aktiv-passiv', mitglieder: 2, synchron: 1 },
        }),
      ]),
      'Europe/Berlin',
      jetzt,
    );
    expect(d.karten.map((k) => [k.name, k.wort])).toEqual([
      ['Firewall B', 'Hoch'],
      ['Firewall A', 'Kein Problem'],
    ]);
    expect(d.karten[0]!.werte.map((w) => w.text)).toEqual([
      '86 % · hoch',
      '92 % · kritisch',
      '40 %',
    ]);
    expect(d.karten[0]!.angaben).toEqual([
      'Läuft seit 2 Std. 10 Min.',
      'HA aktiv-passiv · 1 von 2 nicht synchron',
      '48.210 Sitzungen',
    ]);
    expect(d.karten[0]!.hinweis).toBe('Neu gestartet um 08:49 Uhr');
    expect(d.karten[1]!.angaben[0]).toBe('Läuft seit 41 Tagen');
    expect(d.karten[1]!.hinweis).toBeNull();
    expect(d.zusammenfassung).toBe('2 Firewalls · 1 mit Problemen · 1 HA nicht synchron');
    expect(d.hinweis).toBeNull();
  });

  it('ohne Werte, ohne HA, viele Firewalls', () => {
    const viele = Array.from({ length: 6 }, (_, i) =>
      fw(`Firewall ${i}`, { cpu: null, ha: null, grad: null, laufzeit: null, sitzungen: null }),
    );
    const d = firewallsDaten(fws, mit(viele), 'Europe/Berlin', jetzt);
    expect(d.karten).toHaveLength(4);
    expect(d.weitere).toBe(2);
    expect(d.karten[0]!.wort).toBe('Keine Daten');
    expect(d.karten[0]!.werte[0]!.text).toBe('keine Daten');
    expect(d.karten[0]!.angaben).toEqual([]);
    expect(d.zusammenfassung).toBe('6 Firewalls · keine Probleme');
  });

  it('Reihenfolge: Probleme, dann ohne Daten, dann ohne Problem', () => {
    const d = firewallsDaten(
      fws,
      mit([fw('A'), fw('B', { grad: null }), fw('C', { grad: 2 })]),
      'Europe/Berlin',
      jetzt,
    );
    expect(d.karten.map((k) => k.name)).toEqual(['C', 'B', 'A']);
  });

  it('Hinweise und Laufzeit', () => {
    expect(firewallsDaten(fws, null, 'Europe/Berlin', jetzt).hinweis).toBe(
      'Noch keine Zahlen von Zabbix.',
    );
    expect(firewallsDaten(fws, mit([]), 'Europe/Berlin', jetzt).hinweis).toBe(
      'Zabbix meldet keine Firewall mit SNMP-Werten.',
    );
    expect(laufzeitText(300)).toBe('5 Min.');
    expect(laufzeitText(7200)).toBe('2 Std.');
    expect(laufzeitText(86_400)).toBe('1 Tag');
    expect(laufzeitText(1000 * 86_400)).toBe('1.000 Tagen');
  });
});

describe('Zabbix-WLAN', () => {
  const wl: ZabbixFolie = { ...folie, ansicht: 'wlan' };
  const mit = (w: unknown, standAm = new Date(jetzt - 60_000).toISOString()): Live => ({
    abgerufen_am: new Date(jetzt).toISOString(),
    quellen: {
      [quelle]: {
        name: 'Monitoring A',
        stand: { version: '8.0.0', hosts: 2, probleme: [0, 0, 0, 0, 0, 0], wlan: w as never },
        stand_am: standAm,
        fehler: null,
      },
    },
  });
  const wlan = {
    standorte: [
      {
        name: 'Standort B',
        online: 12,
        gesamt: 12,
        unbekannt: 0,
        geraete: 141,
        ein: 6.1e7,
        aus: 1e7,
        auffaellig: [],
        auffaelligAnzahl: 0,
      },
      {
        name: 'Standort A',
        online: 19,
        gesamt: 20,
        unbekannt: 0,
        geraete: 1388,
        ein: 1.42e8,
        aus: 3e7,
        auffaellig: [
          { name: 'AP 2.14', grund: 'unten' },
          { name: 'AP 3.07', grund: 'hoch', art: 'cpu', wert: 84 },
        ],
        auffaelligAnzahl: 2,
      },
      {
        name: 'Standort C',
        online: 9,
        gesamt: 9,
        unbekannt: 0,
        geraete: 61,
        ein: 3.3e7,
        aus: 5e6,
        auffaellig: [{ name: 'AP 1.11', grund: 'hoch', art: 'speicher', wert: 81 }],
        auffaelligAnzahl: 1,
      },
      { name: null, online: 1, gesamt: 2, unbekannt: 1, geraete: 1, ein: null, aus: null },
    ],
    unten: [{ name: 'AP 2.14', standort: 'Standort A', grund: 'unten' }],
    online: 41,
    gesamt: 43,
    geraete: 1591,
    ein: 2.36e8,
    aus: 4.5e7,
  };

  it('drei Kacheln, Tabelle je Standort mit Auffälligem, Ausfall zuerst', () => {
    const d = wlanDaten(wl, mit(wlan), false, 'Europe/Berlin', jetzt);
    expect(d.titel).toBe('WLAN');
    expect(d.kacheln).toEqual([
      {
        titel: 'Access Points online',
        wert: '41 von 43',
        unter: '1 Access Point unten · 1 ohne Daten',
        zustand: 'problem',
      },
      { titel: 'Verbundene Geräte', wert: '1.591', unter: 'Ø 39 je Access Point', zustand: 'ok' },
      { titel: 'Datenverkehr', wert: '↓ 236 Mbit/s', unter: '↑ 45 Mbit/s', zustand: 'ok' },
    ]);
    expect(d.mitVerkehr).toBe(true);
    expect(
      d.zeilen.map((z) => [z.name, z.zustand, z.aps, z.geraete, z.verkehr, z.auffaellig]),
    ).toEqual([
      ['Standort A', 'problem', '19 von 20', '1.388', '142 Mbit/s', 'AP 2.14 unten · +1 weitere'],
      ['Standort C', 'hinweis', '9 von 9', '61', '33 Mbit/s', 'AP 1.11 Speicher 81 % · hoch'],
      ['Ohne Standort', 'unbekannt', '1 von 2 · 1 ohne Daten', '1', '–', '–'],
      ['Standort B', 'ok', '12 von 12', '141', '61 Mbit/s', '–'],
    ]);
    expect(d.hinweis).toBeNull();
  });

  it('älterer Server ohne Verkehr und Auffälliges: zwei Kacheln, ohne Spalte', () => {
    const alt = {
      ...wlan,
      ein: undefined,
      aus: undefined,
      standorte: wlan.standorte.map(({ name, online, gesamt, unbekannt, geraete }) => ({
        name,
        online,
        gesamt,
        unbekannt,
        geraete,
      })),
    };
    const d = wlanDaten(wl, mit(alt), true, 'Europe/Berlin', jetzt);
    expect(d.kacheln.map((k) => k.titel)).toEqual(['Access Points online', 'Verbundene Geräte']);
    expect(d.mitVerkehr).toBe(false);
    expect(d.zeilen[0]).toMatchObject({ name: 'Standort A', zustand: 'problem', auffaellig: '–' });
  });

  it('kritische Last macht den Standort zum Problem, viele Standorte gekürzt', () => {
    const viele = Array.from({ length: 9 }, (_, i) => ({
      name: `Standort ${i}`,
      online: 1,
      gesamt: 1,
      unbekannt: 0,
      geraete: 1,
      ein: 1,
      aus: 1,
      auffaellig: i === 8 ? [{ name: 'AP X', grund: 'kritisch', art: 'cpu', wert: 95 }] : [],
      auffaelligAnzahl: i === 8 ? 1 : 0,
    }));
    const d = wlanDaten(
      wl,
      mit({ ...wlan, standorte: viele, online: 9, gesamt: 9 }),
      false,
      'Europe/Berlin',
      jetzt,
    );
    expect(d.zeilen).toHaveLength(7);
    expect(d.weitere).toBe(2);
    expect(d.zeilen[0]).toMatchObject({
      name: 'Standort 8',
      zustand: 'problem',
      auffaellig: 'AP X CPU 95 % · kritisch',
    });
  });

  it('Hinweise', () => {
    expect(wlanDaten(wl, null, false, 'Europe/Berlin', jetzt).hinweis).toBe(
      'Noch keine Zahlen von Zabbix.',
    );
    const leer = wlanDaten(
      wl,
      mit({ standorte: [], unten: [], online: 0, gesamt: 0, geraete: null }),
      false,
      'Europe/Berlin',
      jetzt,
    );
    expect(leer.hinweis).toBe('Zabbix meldet keine Access Points.');
    expect(leer.kacheln).toEqual([]);
  });
});

describe('Zabbix-Host-Gruppen und -Engpässe', () => {
  const mit = (
    stand: Record<string, unknown>,
    standAm = new Date(jetzt - 60_000).toISOString(),
  ): Live => ({
    abgerufen_am: new Date(jetzt).toISOString(),
    quellen: {
      [quelle]: {
        name: 'Monitoring A',
        stand: { version: '8.0.0', hosts: 2, probleme: [0, 0, 0, 0, 0, 0], ...stand } as never,
        stand_am: standAm,
        fehler: null,
      },
    },
  });
  const gruppen = [
    { id: '1', name: 'Drucker', hosts: 24, ok: 24, schwere: [0, 0, 0, 0, 0, 0] },
    { id: '2', name: 'Server', hosts: 45, ok: 42, schwere: [0, 0, 0, 0, 2, 1] },
    { id: '3', name: 'Speicher', hosts: 6, ok: 5, schwere: [0, 0, 1, 0, 0, 0] },
  ];

  it('Gruppen: Probleme zuerst, Schweregrade in Worten, Auswahl, Zusammenfassung', () => {
    const f: ZabbixFolie = { ...folie, ansicht: 'gruppen' };
    const d = gruppenDaten(f, mit({ gruppen }), false, 'Europe/Berlin', jetzt);
    expect(d.titel).toBe('Host-Gruppen');
    expect(d.zeilen.map((z) => [z.name, z.zahl, z.wort])).toEqual([
      ['Server', '42 von 45 ohne Problem', 'Katastrophe · 1, Hoch · 2'],
      ['Speicher', '5 von 6 ohne Problem', 'Warnung · 1'],
      ['Drucker', '24 von 24 ohne Problem', 'Kein Problem'],
    ]);
    expect(d.zusammenfassung).toBe('3 Gruppen · 2 mit Problemen');
    const w = gruppenDaten(
      { ...f, gruppen: ['1', '9'] },
      mit({ gruppen }),
      false,
      'Europe/Berlin',
      jetzt,
    );
    expect(w.zeilen.map((z) => z.name)).toEqual(['Drucker']);
    expect(w.zusammenfassung).toBe('1 Gruppe · keine Probleme · 1 gewählte fehlt in Zabbix');
    expect(
      gruppenDaten({ ...f, gruppen: ['9'] }, mit({ gruppen }), false, 'Europe/Berlin', jetzt)
        .hinweis,
    ).toMatch(/gibt es in Zabbix nicht mehr/);
    expect(gruppenDaten(f, null, false, 'Europe/Berlin', jetzt).hinweis).toBe(
      'Noch keine Zahlen von Zabbix.',
    );
  });

  it('Engpässe: Spalten aus der Auswahl der Folie, Wörter ab 80 %', () => {
    const e = {
      cpu: [
        { host: 'Server A', wert: 94 },
        { host: 'Server D', wert: 81 },
      ],
      speicher: [],
      platte: [{ host: 'Server E', fs: 'D:', wert: 97.4 }],
    };
    const f: ZabbixFolie = { ...folie, ansicht: 'engpaesse', gruppen: ['7', '3'] };
    const d = engpaesseDaten(f, mit({ engpaesse: { '3,7': e } }), 'Europe/Berlin', jetzt);
    expect(d.titel).toBe('Engpässe');
    expect(d.spalten.map((s) => s.titel)).toEqual(['CPU-Last', 'Arbeitsspeicher', 'Plattenplatz']);
    expect(d.spalten[0]!.zeilen.map((z) => z.text)).toEqual(['94 % · kritisch', '81 % · hoch']);
    expect(d.spalten[1]!.zeilen).toEqual([]);
    expect(d.spalten[2]!.zeilen[0]).toMatchObject({
      host: 'Server E · D:',
      text: '97 % · kritisch',
    });
    expect(d.hinweis).toBeNull();
    // the choice of another slide is not this one
    expect(
      engpaesseDaten(
        { ...f, gruppen: undefined },
        mit({ engpaesse: { '3,7': e } }),
        'Europe/Berlin',
        jetzt,
      ).hinweis,
    ).toBe('Noch keine Zahlen von Zabbix.');
    expect(
      engpaesseDaten(
        f,
        mit({ engpaesse: { '3,7': { cpu: [], speicher: [], platte: [] } } }),
        'Europe/Berlin',
        jetzt,
      ).hinweis,
    ).toBe('Zabbix meldet keine Werte aus den Vorlagen für Linux und Windows.');
  });
});

describe('Zabbix-Standorte', () => {
  const mit = (st: unknown, standAm = new Date(jetzt - 60_000).toISOString()): Live => ({
    abgerufen_am: new Date(jetzt).toISOString(),
    quellen: {
      [quelle]: {
        name: 'Monitoring A',
        stand: { version: '8.0.0', hosts: 2, probleme: [0, 0, 0, 0, 0, 0], standorte: st as never },
        stand_am: standAm,
        fehler: null,
      },
    },
  });
  const t = (firewall: string, standort: string | null, tunnel: string, oben: boolean | null) => ({
    firewall,
    standort,
    tunnel,
    oben,
  });
  const st = {
    orte: ['Standort A', 'Standort B', 'Standort C'],
    tunnel: [
      // both ends of A–B, one down
      t('FW A', 'Standort A', 'zu-standort-b', true),
      t('FW B', 'Standort B', 'zu-standort-a', false),
      // A–C both down
      t('FW A', 'Standort A', 'zu-standort-c-1', false),
      t('FW C', 'Standort C', 'zu-standort-a', false),
      // B–C up, the target by hand
      t('FW B', 'Standort B', 'tunnel-x', true),
      // dial-up without a site in the name
      t('FW A', 'Standort A', 'dialup', true),
    ],
  };
  const f: ZabbixFolie = {
    ...folie,
    ansicht: 'standorte',
    zuordnung: [{ firewall: 'FW B', tunnel: 'tunnel-x', ziel: 'Standort C' }],
  };

  it('Paare aus beiden Enden, Ausfälle zuerst, Zuordnung von Hand', () => {
    const d = standorteDaten(f, mit(st), false, 'Europe/Berlin', jetzt);
    expect(d.zeilen.map((z) => [z.name, z.wort, z.zahl])).toEqual([
      ['Standort A ↔ Standort C', 'Unten', '0 von 2 Tunneln oben'],
      ['Standort A ↔ Standort B', 'Eingeschränkt', '1 von 2 Tunneln oben'],
      ['Standort B ↔ Standort C', 'Oben', '1 von 1 Tunnel oben'],
    ]);
    expect(d.zusammenfassung).toBe(
      '3 Verbindungen · 1 unten · 1 eingeschränkt · 1 Tunnel ohne Zuordnung',
    );
    expect(d.hinweis).toBeNull();
  });

  it('„Nicht zeigen“ blendet aus; ohne Zuordnung ein Hinweis', () => {
    const aus: ZabbixFolie = {
      ...f,
      zuordnung: [{ firewall: 'FW A', tunnel: 'dialup', ziel: null }],
    };
    expect(standorteDaten(aus, mit(st), false, 'Europe/Berlin', jetzt).zusammenfassung).toBe(
      '2 Verbindungen · 1 unten · 1 eingeschränkt · 1 Tunnel ohne Zuordnung',
    );
    const leer = standorteDaten(
      { ...folie, ansicht: 'standorte' },
      mit({ orte: [], tunnel: [t('FW A', null, 'x', true)] }),
      false,
      'Europe/Berlin',
      jetzt,
    );
    expect(leer.hinweis).toMatch(/Keinem Tunnel ist ein Standort zugeordnet/);
    expect(
      standorteDaten(
        { ...folie, ansicht: 'standorte' },
        mit({ orte: [], tunnel: [] }),
        false,
        'Europe/Berlin',
        jetzt,
      ).hinweis,
    ).toBe('Zabbix meldet keine VPN-Tunnel.');
  });
});

describe('Verlauf (0.125.0)', () => {
  const standMit = (x: Record<string, unknown>): Live => ({
    abgerufen_am: new Date(jetzt).toISOString(),
    quellen: {
      [quelle]: {
        name: 'Monitoring A',
        stand: { version: '8.0.0', hosts: 2, probleme: [0, 0, 0, 0, 0, 0], ...x } as never,
        stand_am: new Date(jetzt - 60_000).toISOString(),
        fehler: null,
      },
    },
  });

  it('Skala, Linie und Achse', () => {
    expect(skalaWert(540 * 1.05)).toBe(600);
    expect(skalaWert(4.2e6)).toBe(5e6);
    expect(skalaWert(0)).toBe(1);
    expect(linienPfad([0, 50, null, 100], 100)).toBe('M0.0 100.0 L33.3 50.0 M100.0 0.0');
    expect(achse24(jetzt, 'Europe/Berlin')).toEqual([
      '11 Uhr',
      '17 Uhr',
      '23 Uhr',
      '5 Uhr',
      'jetzt',
    ]);
  });

  const st = (name: string, n: number) => ({
    name,
    online: n,
    gesamt: n,
    unbekannt: 0,
    geraete: n * 4,
    ein: 1e6,
    aus: 1e5,
    auffaellig: [],
    auffaelligAnzahl: 0,
  });
  const wlan = (standorte: unknown[], extra: Record<string, unknown>) => ({
    standorte,
    unten: [],
    online: 10,
    gesamt: 10,
    geraete: 40,
    ein: 1e6,
    aus: 1e5,
    ...extra,
  });
  const wl: ZabbixFolie = { ...folie, ansicht: 'wlan' };
  const t0 = Math.floor(jetzt / 1000);

  it('WLAN: Verlauf und meiste Geräte bei wenigen Standorten', () => {
    const verlauf = [
      [t0 - 3 * 3600, 100],
      [t0 - 3 * 3600 + 300, 400],
      [t0 - 300, 250],
      [t0, 240],
    ];
    const top = [{ name: 'AP07', standort: null, geraete: 31, ein: 3.1e6, aus: null }];
    const d = wlanDaten(
      wl,
      standMit({ wlan: wlan([st('Standort A', 5)], { verlauf, top }) }),
      false,
      'Europe/Berlin',
      jetzt,
    );
    expect(d.extra).not.toBeNull();
    expect(d.extra!.hoechst).toBe('Höchstwert 400 um 08:05');
    expect(d.extra!.jetzt).toBe('jetzt 240');
    expect(d.extra!.skala).toBe('500');
    expect(d.extra!.ab).toBe('Verlauf ab 08:00');
    // a gap of three hours breaks the line
    expect(d.extra!.pfad.match(/M/g)).toHaveLength(2);
    expect(d.extra!.flaeche).toBe('');
    expect(d.extra!.top).toEqual([
      { name: 'AP07', standort: 'Ohne Standort', geraete: '31', verkehr: '3,1 Mbit/s' },
    ]);
  });

  it('WLAN: bei vielen Standorten und ohne Daten kein Zusatz', () => {
    const viele = ['A', 'B', 'C', 'D'].map((x) => st(`Standort ${x}`, 2));
    const top = [{ name: 'AP07', standort: null, geraete: 31, ein: null, aus: null }];
    expect(
      wlanDaten(wl, standMit({ wlan: wlan(viele, { top }) }), false, 'Europe/Berlin', jetzt).extra,
    ).toBeNull();
    expect(
      wlanDaten(wl, standMit({ wlan: wlan(viele, { top }) }), true, 'Europe/Berlin', jetzt).extra,
    ).not.toBeNull();
    expect(
      wlanDaten(
        wl,
        standMit({ wlan: wlan([st('Standort A', 2)], {}) }),
        false,
        'Europe/Berlin',
        jetzt,
      ).extra,
    ).toBeNull();
  });

  const sf: ZabbixFolie = { ...folie, ansicht: 'standorte' };
  const ruhig = Array.from({ length: 24 }, () => 0);
  const tun = (
    firewall: string,
    standort: string,
    tunnel: string,
    stunden: (number | null)[] | undefined,
    schnittstelle?: string,
  ) => ({
    firewall,
    standort,
    tunnel,
    oben: true,
    ...(stunden ? { stunden } : {}),
    ...(schnittstelle ? { schnittstelle } : {}),
  });

  it('Standorte: Karten mit Unterbrechungen; Verkehr nur von einer Seite', () => {
    const halb = ruhig.map((_, i) => (i === 3 ? 20 : i === 4 ? 5 : i === 10 ? 2 : 0));
    const voll = ruhig.map((_, i) => (i === 3 ? 10 : 0));
    const d = standorteDaten(
      sf,
      standMit({
        standorte: {
          orte: ['Standort A', 'Standort B'],
          tunnel: [
            tun('FW A', 'Standort A', 'zu-standort-b-1', halb, 'zu-standort-b'),
            tun('FW A', 'Standort A', 'zu-standort-b-2', voll, 'zu-standort-b'),
            tun('FW B', 'Standort B', 'zu-standort-a', ruhig, 'zu-standort-a'),
          ],
          schnittstellen: [
            {
              firewall: 'FW A',
              name: 'zu-standort-b',
              ein: 4.2e6,
              aus: 1e6,
              verlaufEin: Array(24).fill(2e6),
              verlaufAus: Array(24).fill(null),
            },
            {
              firewall: 'FW B',
              name: 'zu-standort-a',
              ein: 9e9,
              aus: 9e9,
              verlaufEin: Array(24).fill(9e9),
              verlaufAus: Array(24).fill(9e9),
            },
          ],
        },
      }),
      false,
      'Europe/Berlin',
      jetzt,
    );
    expect(d.ansicht).toBe('karten');
    const k = d.karten[0]!;
    // hour 3: every tunnel of A down → but B's tunnel was up: eingeschränkt
    expect(k.stunden[3]).toBe('eingeschraenkt');
    expect(k.stunden[0]).toBe('oben');
    expect(k.unterbrechungen).toBe('2 · zusammen 27 Min.');
    expect(k.stabil).toBe(false);
    expect(k.stundenText).toContain('Stunde 4 eingeschränkt');
    // side A (first by name), interface counted once
    expect(k.verkehr!.ein).toBe('4,2 Mbit/s');
    expect(k.verkehr!.skala).toBe('5 Mbit/s');
  });

  it('Standorte: 7 Tage vom Server ab 0.133.0 – Band, Tagesnamen, Verkehr der Woche', () => {
    const wocheAbMs = Math.floor(jetzt / 3_600_000) * 3_600_000 - 167 * 3_600_000;
    const woche = Array.from({ length: 168 }, (_, i) => (i === 30 || i === 31 ? 15 : 0));
    const mitWoche = (t: ReturnType<typeof tun>) => ({ ...t, woche });
    const d = standorteDaten(
      sf,
      standMit({
        standorte: {
          orte: ['Standort A', 'Standort B'],
          wocheAb: new Date(wocheAbMs).toISOString(),
          tunnel: [mitWoche(tun('FW A', 'Standort A', 'zu-standort-b', ruhig, 'zu-standort-b'))],
          schnittstellen: [
            {
              firewall: 'FW A',
              name: 'zu-standort-b',
              ein: 1e6,
              aus: 1e6,
              verlaufEin: Array(24).fill(1e6),
              verlaufAus: Array(24).fill(1e6),
              wocheEin: [...Array(167).fill(1e6), 8e6],
              wocheAus: Array(168).fill(1e6),
            },
          ],
        },
      }),
      false,
      'Europe/Berlin',
      jetzt,
    );
    expect(d.woche).not.toBeNull();
    const k = d.karten[0]!;
    expect(k.stunden).toHaveLength(168);
    expect(k.stunden[30]).toBe('unten');
    // one run of two hours
    expect(k.unterbrechungen).toBe('1 · 30 Min.');
    expect(k.stundenText).toMatch(/^Letzte 7 Tage: \S+ \d+ Uhr, 2 Std\. unten$/);
    expect(k.verkehr!.text).toContain('letzten 7 Tage');
    expect(k.verkehr!.skala).toBe('10 Mbit/s');
    // 7 days: 6 or 7 local midnights, names only under days of at least 8 hours
    expect(d.woche!.grenzen.length).toBeGreaterThanOrEqual(6);
    expect(d.woche!.tage.length).toBeGreaterThanOrEqual(6);
    expect(d.woche!.tage.every((t) => /^(Mo|Di|Mi|Do|Fr|Sa|So|Heute)$/.test(t.text))).toBe(true);
    // 15.12.2026 10:00 UTC: today has 11 hours → „Heute“ at the end
    expect(d.woche!.tage.at(-1)!.text).toBe('Heute');
  });

  it('Standorte: ohne Woche (Server vor 0.133.0) bleiben die 24 Stunden', () => {
    const d = standorteDaten(
      sf,
      standMit({
        standorte: {
          orte: ['Standort A', 'Standort B'],
          tunnel: [tun('FW A', 'Standort A', 'zu-standort-b', ruhig)],
        },
      }),
      false,
      'Europe/Berlin',
      jetzt,
    );
    expect(d.woche).toBeNull();
    expect(d.karten[0]!.stunden).toHaveLength(24);
    expect(d.karten[0]!.stundenText).toBe('Letzte 24 Stunden: durchgehend oben');
  });

  it('wocheTage: Mitternacht in Berlin, auch über die Zeitumstellung', () => {
    // Monday 26.10.2026 00:00 UTC = 01:00 Berlin (winter time since 25.10.)
    const ab = Date.UTC(2026, 9, 26, 0);
    const w = wocheTage(ab, 168, 'Europe/Berlin');
    // local midnights: 23:00 UTC each day → index 23, 47, …
    expect(w.grenzen.slice(0, 3)).toEqual([23, 47, 71]);
    expect(w.tage[0]).toEqual({ text: 'Mo', mitte: Math.round((11.5 / 168) * 1000) / 10 });
    expect(w.tage.at(-1)!.text).toBe('So');
    // across the change in spring: a day of 23 hours
    const fr = wocheTage(Date.UTC(2026, 2, 26, 23), 168, 'Europe/Berlin');
    const d = fr.grenzen.map((g, i) => g - (fr.grenzen[i - 1] ?? 0)).slice(1);
    expect(d).toContain(23);
  });

  it('Standorte: drei bis vier Verbindungen kompakt, mehr oder ohne Verlauf die Liste', () => {
    const paare = (n: number, stunden?: number[]) =>
      Array.from({ length: n }, (_, i) => tun('FW A', 'Standort A', `zu-standort-${i}`, stunden));
    const orte = ['Standort A', ...Array.from({ length: 6 }, (_, i) => `Standort ${i}`)];
    const mitN = (n: number, stunden?: number[]) =>
      standorteDaten(
        sf,
        standMit({ standorte: { orte, tunnel: paare(n, stunden) } }),
        false,
        'Europe/Berlin',
        jetzt,
      );
    expect(mitN(3, ruhig).ansicht).toBe('kompakt');
    expect(mitN(4, ruhig).karten[0]!.unterbrechungen).toBe('keine');
    expect(mitN(5, ruhig).ansicht).toBe('liste');
    expect(mitN(2).ansicht).toBe('liste');
  });
});

describe('Netzwerk (0.127.0)', () => {
  const nf: ZabbixFolie = { ...folie, ansicht: 'netz', gruppen: ['5'] };
  const mitNetz = (netz: unknown, standAm = new Date(jetzt - 60_000).toISOString()): Live => ({
    abgerufen_am: new Date(jetzt).toISOString(),
    quellen: {
      [quelle]: {
        name: 'Monitoring A',
        stand: {
          version: '8.0.0',
          hosts: 2,
          probleme: [0, 0, 0, 0, 0, 0],
          netz: { '5': netz },
        } as never,
        stand_am: standAm,
        fehler: null,
      },
    },
  });
  const ort = (
    name: string | null,
    geraete: number,
    erreichbar: number,
    unten: string[],
    prozent?: number,
  ) => ({
    name,
    geraete,
    erreichbar,
    unten,
    uplink:
      prozent === undefined
        ? null
        : { geraet: `Core ${name}`, port: 'Uplink 1', prozent, speed: 1e10 },
  });
  const netz = {
    geraete: 40,
    erreichbar: 37,
    ohneDaten: 0,
    unten: [],
    standorte: [
      ort('Standort A', 16, 13, ['Switch 1', 'Switch 2'], 62),
      ort('Standort B', 18, 18, [], 93.4),
      ort(null, 6, 6, []),
    ],
    ports: [{ geraet: 'Core Standort B', port: 'Uplink 1', prozent: 93.4 }],
    fehler: {
      anzahl: 4,
      liste: [
        { geraet: 'Switch B', port: 'Port 12' },
        { geraet: 'Switch A', port: 'Port 3' },
        { geraet: 'Switch A', port: 'Port 7' },
      ],
    },
    betrieb: { oben: 1214, gesamt: 1680 },
  };

  it('Kacheln, Standorte mit Uplink und Hinweis, Ports, Fehler je Gerät', () => {
    const d = netzDaten(nf, mitNetz(netz), false, 'Europe/Berlin', jetzt);
    expect(d.titel).toBe('Netzwerk');
    expect(d.kacheln.map((k) => [k.wert, k.unter, k.zustand])).toEqual([
      ['37 von 40', '3 Geräte nicht erreichbar', 'problem'],
      ['93 %', 'Core Standort B · Uplink 1', 'problem'],
      ['4', 'beim letzten Abruf', 'hinweis'],
      ['1.214', 'von 1.680 · 72 %', 'ok'],
    ]);
    expect(d.standorte.map((s) => [s.name, s.zustand, s.geraete, s.hinweis, s.uplink])).toEqual([
      [
        'Standort A',
        'problem',
        '13 von 16',
        'Switch 1, Switch 2 +1 nicht erreichbar',
        '62 % · 10 Gbit/s',
      ],
      ['Standort B', 'problem', '18 von 18', '', '93 % · kritisch · 10 Gbit/s'],
      ['Ohne Standort', 'ok', '6 von 6', '', '–'],
    ]);
    expect(d.ports[0]).toMatchObject({ text: '93 % · kritisch', stufe: 'kritisch' });
    expect(d.fehler).toBe('Fehler: Switch B Port 12 · Switch A Port 3, Port 7 · +1 weitere');
    expect(d.hinweis).toBeNull();
  });

  it('ohne Uplink, ohne Fehler, ohne Daten, ohne Hosts, alt; Standorte begrenzt', () => {
    const ruhig = {
      ...netz,
      erreichbar: 40,
      ohneDaten: 2,
      standorte: [ort('Standort C', 4, 4, [])],
      fehler: { anzahl: 0, liste: [] },
    };
    const d = netzDaten(nf, mitNetz(ruhig), false, 'Europe/Berlin', jetzt);
    expect(d.kacheln[0]).toMatchObject({ unter: '2 ohne Daten', zustand: 'unbekannt' });
    expect(d.kacheln[1]).toMatchObject({ wert: '–', unter: 'kein Uplink-Port' });
    expect(d.fehler).toBe('Keine Port-Fehler');
    expect(netzDaten(nf, null, false, 'Europe/Berlin', jetzt).hinweis).toBe(
      'Noch keine Zahlen von Zabbix.',
    );
    expect(
      netzDaten({ ...nf, gruppen: ['6'] }, mitNetz(netz), false, 'Europe/Berlin', jetzt).hinweis,
    ).toBe('Noch keine Zahlen von Zabbix.');
    expect(
      netzDaten(nf, mitNetz({ ...ruhig, geraete: 0 }), false, 'Europe/Berlin', jetzt).hinweis,
    ).toBe('Zabbix meldet keine Hosts in den gewählten Gruppen.');
    expect(
      netzDaten(
        nf,
        mitNetz(netz, new Date(jetzt - 3_600_000).toISOString()),
        false,
        'Europe/Berlin',
        jetzt,
      ).hinweis,
    ).toMatch(/Zabbix ist gerade nicht erreichbar/);
    const viele = {
      ...netz,
      standorte: Array.from({ length: 10 }, (_, i) => ort(`Standort ${i}`, 1, 1, [])),
    };
    expect(netzDaten(nf, mitNetz(viele), false, 'Europe/Berlin', jetzt)).toMatchObject({
      weitere: 4,
    });
    expect(netzDaten(nf, mitNetz(viele), true, 'Europe/Berlin', jetzt)).toMatchObject({
      weitere: 2,
    });
  });
});

describe('altHinweis', () => {
  const stand = new Date('2026-12-22T09:30:00Z');
  const jetzt = Date.parse('2026-12-22T09:40:00Z');
  const mit = (abgerufen: string): Live => ({ abgerufen_am: abgerufen, quellen: {} });
  it('nennt den Server, wenn keine neuen Live-Daten kommen (0.133.5)', () => {
    expect(altHinweis(stand, mit('2026-12-22T09:31:00Z'), 'Europe/Berlin', jetzt)).toBe(
      'Zahlen von 10:30 Uhr – keine neuen Daten vom Server.',
    );
    expect(altHinweis(stand, null, 'Europe/Berlin', jetzt)).toContain('vom Server');
  });
  it('nennt Zabbix, wenn der Server antwortet, aber nichts Neues von Zabbix hat', () => {
    expect(altHinweis(stand, mit('2026-12-22T09:39:30Z'), 'Europe/Berlin', jetzt)).toBe(
      'Zahlen von 10:30 Uhr – Zabbix ist gerade nicht erreichbar.',
    );
  });
});
