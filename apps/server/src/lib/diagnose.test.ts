import { describe, expect, it } from 'vitest';
import {
  imageVersion,
  mittelMax,
  prozessZeilen,
  eingangZeile,
  geraetZeilen,
  secureBootZeile,
  datenZeile,
  steuerungZeile,
  ramText,
  selbsttestPunkte,
  signalGuete,
  speicherText,
  versionAelter,
} from './diagnose.ts';

describe('Diagnose-Hilfen', () => {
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

describe('Display-Steuerung (0.105.0)', () => {
  const geprueft = '2026-12-15T09:00:00Z';
  it('MDC mit Modell, Zustand, Eingang und Temperatur', () => {
    expect(
      steuerungZeile({
        art: 'mdc',
        modell: 'QM43C',
        an: true,
        eingang: 'HDMI 1',
        temperaturC: 41,
        geprueft,
      }),
    ).toEqual({
      k: 'Display-Steuerung',
      v: 'RS232 (Samsung MDC)',
      m: 'QM43C · an · Eingang HDMI 1 · 41 °C · geprüft 15.12., 10:00',
      ton: 'ok',
    });
  });
  it('CEC im Standby, keine Steuerung, nicht geprüft', () => {
    expect(
      steuerungZeile({
        art: 'cec',
        modell: null,
        an: false,
        eingang: null,
        temperaturC: null,
        geprueft,
      }).m,
    ).toBe('im Standby · geprüft 15.12., 10:00');
    expect(
      steuerungZeile({
        art: 'keine',
        modell: null,
        an: null,
        eingang: null,
        temperaturC: null,
        geprueft,
      }).v,
    ).toBe('Keine');
    expect(steuerungZeile(null).ton).toBe('fehlt');
  });
});

describe('Secure Boot (0.106.0)', () => {
  it('an, Setup-Modus, aus, unbekannt', () => {
    expect(secureBootZeile('an')).toMatchObject({ v: 'An', ton: 'ok' });
    expect(secureBootZeile('setup')).toMatchObject({ v: 'Setup-Modus', ton: 'warn' });
    expect(secureBootZeile('aus').v).toBe('Aus');
    expect(secureBootZeile(null).ton).toBe('fehlt');
    expect(datenZeile({ verschluesselt: true, grund: '' })).toMatchObject({
      v: 'Verschlüsselt',
      ton: 'ok',
    });
    expect(datenZeile({ verschluesselt: true, grund: 'neu-angelegt' }).ton).toBe('warn');
    expect(datenZeile({ verschluesselt: false, grund: 'vor-0.123' }).m).toContain('Gerät behalten');
    expect(datenZeile({ verschluesselt: false, grund: 'kein-tpm' }).m).toContain('TPM');
    expect(datenZeile({ verschluesselt: false, grund: 'fehler: Dateisystem fehlerhaft' }).m).toBe(
      'Fehler: Dateisystem fehlerhaft',
    );
    expect(datenZeile(null).ton).toBe('fehlt');
  });
});

describe('Geräteangaben (0.107.0)', () => {
  it('Modell mit Board und BIOS, Ausstattung', () => {
    const z = geraetZeilen(
      {
        hersteller: 'Hersteller A',
        modell: 'Mini-PC X',
        version: null,
        board: 'Board 1',
        bios: '1.07',
        biosDatum: '2025-03-14',
        cpu: 'CPU 1',
        ramMb: null,
        ssdGb: 128,
      },
      8192,
    );
    expect(z[0]).toMatchObject({
      k: 'Modell',
      v: 'Hersteller A Mini-PC X',
      m: 'Board Board 1 · BIOS 1.07 vom 14.03.2025',
    });
    expect(z[1]).toMatchObject({ k: 'Ausstattung', v: 'CPU 1', m: '8 GB RAM · 128 GB SSD' });
    expect(geraetZeilen(null)[0]!.ton).toBe('fehlt');
  });
});

describe('Eingang am Display (0.110.0)', () => {
  it('Soll, Lernen, nicht korrigieren, letzte Korrektur', () => {
    expect(eingangZeile(null, null, true)).toMatchObject({
      v: 'wird übernommen',
      m: 'beim nächsten „Display prüfen“',
    });
    expect(eingangZeile('nicht', null, true).v).toBe('nicht korrigiert');
    expect(eingangZeile('HDMI 1', null, false).m).toBe('nur mit RS232 (Samsung MDC)');
    expect(
      eingangZeile(
        'HDMI 1',
        { zeit: '2026-12-15T09:00:00Z', art: 'eingang', eingang: 'HDMI 1', vorher: 'HDMI 2' },
        true,
      ).m,
    ).toBe('alle 5 Minuten geprüft · zuletzt HDMI 2 auf HDMI 1 gestellt (15.12., 10:00)');
  });
});
