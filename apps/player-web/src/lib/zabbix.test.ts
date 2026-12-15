import { describe, expect, it } from 'vitest';
import type { Live, ZabbixFolie } from '@infobildschirme/manifest';
import { dauerText, karteDaten, statistikDaten, wertText, zabbixDaten, ZEILEN } from './zabbix.ts';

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
