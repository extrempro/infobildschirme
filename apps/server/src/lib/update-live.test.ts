import { describe, expect, it } from 'vitest';
import {
  andereVersion,
  anzeigeZustand,
  HAENGT_NACH_MS,
  rang,
  type StandAnzeige,
  zeigtMeldezeit,
  zielVersion,
  fortschrittText,
  groesseText,
  prozent,
  rate,
  restText,
  istAgentPaket,
  istReleaseVersion,
  versionAusName,
  versionFehler,
  zaehlen,
} from './update-live.ts';

describe('Updates live', () => {
  it('Version aus dem Dateinamen', () => {
    expect(versionAusName('infobildschirme-update_0.40.0.tar')).toBe('0.40.0');
    expect(versionAusName('infobildschirme-update_0.41.0-rc1.tar')).toBe('0.41.0-rc1');
    expect(versionAusName('update.tar')).toBeNull();
    expect(versionAusName('infobildschirme-agent_0.136.0.tar')).toBe('0.136.0');
    expect(istAgentPaket('infobildschirme-agent_0.136.0.tar')).toBe(true);
    expect(istAgentPaket('infobildschirme-update_0.136.0.tar')).toBe(false);
  });
  it('nur Versionen aus drei Zahlen', () => {
    for (const v of ['0.140.0', '1.0.0', '10.20.30']) expect(istReleaseVersion(v)).toBe(true);
    for (const v of ['0.41.0-rc1', '0.136.1-test1', '1.0', '1.0.0.1', 'dev', '..', '12345.0.0']) {
      expect(istReleaseVersion(v)).toBe(false);
    }
    expect(versionFehler('0.41.0-rc1')).toContain('Version 0.41.0-rc1 geht nicht');
  });
  it('Größen, Restzeit, Fortschritt', () => {
    expect(groesseText(850 * 1_048_576)).toBe('850 MB');
    expect(groesseText(1.8 * 1024 * 1_048_576)).toBe('1,8 GB');
    expect(restText(15)).toBe('noch etwa 15 s');
    expect(restText(240)).toBe('noch etwa 4 min');
    expect(restText(4200)).toBe('noch etwa 1 h 10 min');
    const gb = 1024 * 1_048_576;
    expect(fortschrittText(1.2 * gb, 1.8 * gb, 45 * 1_048_576)).toBe(
      '1,2 GB von 1,8 GB · 45 MB/s · noch etwa 14 s',
    );
    expect(fortschrittText(100 * 1_048_576, 200 * 1_048_576, 2.5 * 1_048_576)).toBe(
      '100 MB von 200 MB · 2,5 MB/s · noch etwa 40 s',
    );
    expect(fortschrittText(10, 100, null)).toBe('0 MB von 0 MB');
    expect(prozent(999, 1000)).toBe(99);
    expect(prozent(1000, 1000)).toBe(100);
    expect(prozent(5, 0)).toBe(0);
  });
  it('Geschwindigkeit aus zwei Meldungen', () => {
    expect(rate(undefined, { bytes: 10, zeit: 1000 })).toBeNull();
    expect(rate({ bytes: 0, zeit: 0 }, { bytes: 10_000, zeit: 2000 })).toBe(5000);
    expect(rate({ bytes: 100, zeit: 0 }, { bytes: 50, zeit: 1000 })).toBeNull();
  });
});

describe('Stand je Bildschirm', () => {
  const stand = (x: Partial<StandAnzeige> = {}): StandAnzeige => ({
    player_version: '0.9.0',
    ziel: null,
    update_version: null,
    zustand: null,
    seit: null,
    ...x,
  });

  it('Ziel nur, wenn es neuer ist als die laufende Version', () => {
    expect(zielVersion(stand({ ziel: '0.10.0' }))).toBe('0.10.0');
    expect(zielVersion(stand({ ziel: '0.9.0' }))).toBeNull();
    expect(zielVersion(stand({ ziel: '0.8.0' }))).toBeNull();
    expect(zielVersion(stand({ player_version: null, ziel: '0.8.0' }))).toBe('0.8.0');
  });

  it('ein Zustand je Zelle; ein altes „aktuell“ verdeckt kein wartendes Update', () => {
    const z = (x: Partial<StandAnzeige> = {}, mindest = '0.9.0') =>
      anzeigeZustand(stand(x), mindest);
    expect(z({ ziel: '0.9.0' })).toBe('aktuell');
    expect(z({ ziel: '0.10.0' })).toBe('wartet');
    const alt = { update_version: '0.9.0', zustand: 'aktuell' };
    expect(z(alt)).toBe('aktuell');
    expect(z({ ...alt, ziel: '0.10.0' })).toBe('wartet');
    expect(z({ ziel: '0.10.0', update_version: '0.10.0', zustand: 'laedt' })).toBe('laedt');
  });

  it('aktuell heißt: seitdem hat sich an dem Teil nichts geändert', () => {
    const alt = { update_version: '0.9.0', zustand: 'aktuell' };
    expect(anzeigeZustand(stand(), '0.8.0')).toBe('aktuell');
    expect(anzeigeZustand(stand(), '0.10.0')).toBe('noetig');
    expect(anzeigeZustand(stand(alt), '0.10.0')).toBe('noetig');
    expect(anzeigeZustand(stand({ player_version: null }), '0.10.0')).toBeNull();
    const v = (player_version: string | null, zustand: string | null = null) => ({
      player_version,
      zustand,
    });
    expect(zaehlen([v('0.9.0'), v('0.10.0'), v('0.11.0'), v(null)], '0.10.0')).toEqual({
      aktuell: 2,
      noetig: 1,
      pruefung: 0,
    });
    expect(zaehlen([v('0.10.0', 'pruefung'), v('0.10.0', 'aktuell')], '0.10.0')).toEqual({
      aktuell: 1,
      noetig: 0,
      pruefung: 1,
    });
  });

  it('nennt die Version, wenn die Meldung eine andere betrifft', () => {
    const fehler = { update_version: '0.10.0', zustand: 'fehler' };
    expect(andereVersion(stand({ ...fehler, ziel: '0.10.0' }))).toBeNull();
    expect(andereVersion(stand({ ...fehler, ziel: '0.11.0' }))).toBe('0.10.0');
    expect(andereVersion(stand(fehler))).toBe('0.10.0');
    expect(andereVersion(stand({ update_version: '0.8.0', zustand: 'aktuell' }))).toBeNull();
  });

  it('Meldezeit nur nach einem Problem oder wenn es hängt', () => {
    const seit = '2026-12-10T12:00:00Z';
    const t = Date.parse(seit);
    expect(zeigtMeldezeit(stand({ zustand: 'fehler', seit }), t)).toBe(true);
    expect(zeigtMeldezeit(stand({ zustand: 'fehler' }), t)).toBe(false);
    expect(zeigtMeldezeit(stand({ zustand: 'laedt', seit }), t + HAENGT_NACH_MS)).toBe(false);
    expect(zeigtMeldezeit(stand({ zustand: 'laedt', seit }), t + HAENGT_NACH_MS + 1)).toBe(true);
    expect(zeigtMeldezeit(stand({ zustand: 'wartet', seit }), t * 2)).toBe(false);
    const pruefung = stand({ zustand: 'pruefung', seit });
    expect(zeigtMeldezeit(pruefung, t + 10 * 60_000)).toBe(false);
    expect(zeigtMeldezeit(pruefung, t + 16 * 60_000)).toBe(true);
  });

  it('Reihenfolge: Probleme, in Arbeit, wartet, Rest – auch beim Agent-Paket', () => {
    const b = (
      x: Partial<StandAnzeige>,
      agent: Partial<StandAnzeige> = {},
      mindestAgent = '0.9.0',
    ) => rang({ ...stand(x), agent: stand(agent) }, { image: '0.9.0', agent: mindestAgent });
    expect(b({ zustand: 'laedt' }, { zustand: 'zurueckgesetzt' })).toBe(0);
    expect(b({}, { zustand: 'laedt' })).toBe(1);
    expect(b({ zustand: 'pruefung' })).toBe(1);
    expect(b({ ziel: '0.10.0' })).toBe(2);
    expect(b({ ziel: '0.9.0' })).toBe(3);
    expect(b({}, {}, '0.10.0')).toBe(2);
  });
});
