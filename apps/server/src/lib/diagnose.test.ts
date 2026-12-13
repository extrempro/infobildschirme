import { describe, expect, it } from 'vitest';
import {
  fehltGrund,
  imageVersion,
  mittelMax,
  prozessZeilen,
  ramText,
  selbsttestPunkte,
  signalGuete,
  speicherText,
  versionAelter,
} from './diagnose.ts';

describe('Diagnose-Hilfen (0.79.0)', () => {
  it('vergleicht Versionen, auch am Ende des Image-Namens', () => {
    expect(versionAelter('0.68.2', '0.69.0')).toBe(true);
    expect(versionAelter('0.70.0', '0.69.0')).toBe(false);
    expect(versionAelter('0.69.0', '0.69.0')).toBe(false);
    expect(versionAelter('0.9.0', '0.10.0')).toBe(true);
    expect(versionAelter('0.68.2', 'debian-13-0.72.0')).toBe(true);
    expect(versionAelter(null, '0.1.0')).toBe(false);
    expect(versionAelter('test', '0.1.0')).toBe(false);
    expect(imageVersion('debian-13-0.72.0')).toBe('0.72.0');
    expect(imageVersion('unbekannt')).toBeNull();
  });

  it('nennt den Grund für fehlende Werte', () => {
    expect(fehltGrund('wiedergabe', '0.68.2')).toBe(
      'braucht Agent ab 0.70.0, der Player hat 0.68.2',
    );
    expect(fehltGrund('wiedergabe', '0.72.0')).toBe('noch keine Meldung seit dem Start');
    expect(fehltGrund('ramCpu', null)).toBe('braucht Agent ab 0.79.0');
  });

  it('Signal in Worten', () => {
    expect(signalGuete(-61)).toBe('gut');
    expect(signalGuete(-67)).toBe('gut');
    expect(signalGuete(-72)).toBe('mittel');
    expect(signalGuete(-81)).toBe('schwach');
    expect(signalGuete(null)).toBeNull();
  });

  it('Speicher und Arbeitsspeicher als absolute Werte', () => {
    expect(speicherText(62, 11.2)).toBe('18,3 von 29,5 GB belegt (62 %)');
    expect(speicherText(62, null)).toBe('62 % belegt');
    expect(speicherText(null, 3)).toBeNull();
    expect(ramText(28, 7782)).toBe('2,1 von 7,6 GB belegt (28 %)');
    expect(ramText(28, null)).toBe('28 % belegt');
  });

  it('Selbsttest als Liste', () => {
    expect(selbsttestPunkte('✓ DNS ok · ✓ Uhr synchron · ✗ Keine Inhalte')).toEqual([
      { ok: true, text: 'DNS ok' },
      { ok: true, text: 'Uhr synchron' },
      { ok: false, text: 'Keine Inhalte' },
    ]);
    expect(selbsttestPunkte('Unbekannter Befehl')).toBeNull();
    expect(selbsttestPunkte(null)).toBeNull();
  });

  it('Mittel und Höchstwert', () => {
    expect(mittelMax([10, null, 30])).toEqual({ mittel: 20, max: 30 });
    expect(mittelMax([null])).toBeNull();
  });

  it('Prozessliste als Zeilen (0.81.0)', () => {
    expect(prozessZeilen('Chromium ×12: 1234 MB, 45 % · infobildschirme: 30 MB, 1 %')).toEqual([
      { name: 'Chromium', anzahl: 12, ramMb: 1234, cpu: 45 },
      { name: 'infobildschirme', anzahl: 1, ramMb: 30, cpu: 1 },
    ]);
    expect(prozessZeilen('Unbekannter Befehl')).toBeNull();
    expect(prozessZeilen(null)).toBeNull();
  });
});
