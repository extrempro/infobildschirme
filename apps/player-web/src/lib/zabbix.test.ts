import { describe, expect, it } from 'vitest';
import type { Live, ZabbixFolie } from '@infobildschirme/manifest';
import { dauerText, zabbixDaten, ZEILEN } from './zabbix.ts';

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
