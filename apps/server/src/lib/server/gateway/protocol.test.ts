import { describe, expect, it } from 'vitest';
import { BEFEHLE, parseEingehend } from './protocol.ts';

const hb = (messwerte: unknown) => JSON.stringify({ v: 1, typ: 'heartbeat', messwerte });

describe('Heartbeat mit Netz und Wiedergabe', () => {
  it('nimmt gültige Angaben an', () => {
    const n = parseEingehend(
      hb({
        temperatur_c: 45,
        netz: {
          art: 'wlan',
          schnittstelle: 'wlan0',
          adresse: '10.0.0.23/24',
          router: '10.0.0.1',
          ssid: 'Test A',
          vpn: 'verbunden',
          vpn_adresse: '100.64.0.5/16',
        },
        wiedergabe: {
          zustand: 'playlist',
          playlist_id: '00000000-0000-4000-8000-000000000001',
          playlist: 'Foyer',
          folie: 1,
          folien: 3,
        },
      }),
    );
    expect(n?.typ).toBe('heartbeat');
  });

  it('lehnt Unbekanntes und Unsinn ab', () => {
    expect(parseEingehend(hb({ latenz_ms: 5 }))).toBeNull(); // only the gateway measures it
    expect(parseEingehend(hb({ netz: { art: 'funk' } }))).toBeNull();
    expect(parseEingehend(hb({ netz: { schnittstelle: 'eth0; rm -rf' } }))).toBeNull();
    expect(parseEingehend(hb({ netz: { adresse: '<script>' } }))).toBeNull();
    expect(parseEingehend(hb({ netz: { geheim: 'x' } }))).toBeNull();
    expect(parseEingehend(hb({ wiedergabe: { zustand: 'playlist', folie: 501 } }))).toBeNull();
    expect(parseEingehend(hb({ wiedergabe: { zustand: 'x' } }))).toBeNull();
    expect(parseEingehend(hb({ wiedergabe: { zustand: 'wegweiser' } }))).not.toBeNull();
  });
});

describe('Heartbeat mit Start, Uhr und HDMI', () => {
  it('nimmt gültige Angaben an', () => {
    const n = parseEingehend(
      hb({
        start: { grund: 'unerwartet', zeit: '2026-12-12T08:00:00Z' },
        uhr_ms: 1797000000000,
        hdmi: { verbunden: true, modell: 'Modell A', modus: '1920x1080' },
      }),
    );
    expect(n?.typ).toBe('heartbeat');
  });
  it.each([
    { start: { grund: 'irgendwas', zeit: '2026-12-12T08:00:00Z' } },
    { hdmi: { verbunden: true, modell: '<script>' } },
    { hdmi: { verbunden: true, modell: 'x'.repeat(14) } },
    { uhr_ms: -1 },
  ])('lehnt %j ab', (m) => {
    expect(parseEingehend(hb(m))).toBeNull();
  });
});

describe('Heartbeat mit Gesundheit', () => {
  it('nimmt Gesundheit, Folienwechsel und neue Startgründe an', () => {
    const n = parseEingehend(
      hb({
        start: { grund: 'watchdog', zeit: '2026-12-12T08:00:00Z' },
        wiedergabe: {
          zustand: 'playlist',
          folie: 1,
          folien: 2,
          folie_seit: '2026-12-12T08:05:00Z',
        },
        gesundheit: {
          ui_neustarts: 1,
          ui_fehler: 3,
          bilder_verworfen: 12,
          bild: { zustand: 'kein_foto', geprueft: '2026-12-12T08:10:00Z' },
        },
      }),
    );
    expect(n?.typ).toBe('heartbeat');
  });
  it.each([
    { gesundheit: { ui_neustarts: -1, ui_fehler: 0, bilder_verworfen: 0 } },
    {
      gesundheit: {
        ui_neustarts: 0,
        ui_fehler: 0,
        bilder_verworfen: 0,
        bild: { zustand: 'bunt', geprueft: '2026-12-12T08:10:00Z' },
      },
    },
    { gesundheit: { ui_neustarts: 0, ui_fehler: 0, bilder_verworfen: 0, extra: 1 } },
  ])('lehnt %j ab', (m) => {
    expect(parseEingehend(hb(m))).toBeNull();
  });
});

describe('Heartbeat mit Verbindung, Hardware und Sync', () => {
  const gut = {
    verbindung: { abbrueche_24h: 2, dns_ok: true, dns_ms: 12, wlan_kanal: 36, wlan_mhz: 5180 },
    hardware: {
      drosselungen: 3,
      takt_prozent: 40.5,
      dateisystem_fehler: 0,
      io_fehler: 0,
      wurzel_schreibgeschuetzt: true,
      ssd: {
        gesund: true,
        verschleiss_prozent: 7,
        medienfehler: 0,
        geprueft: '2026-12-12T08:00:00Z',
      },
    },
    sync: {
      letzter_abgleich: '2026-12-12T08:00:00Z',
      offen_dateien: 1,
      offen_bytes: 2048,
      pruefsummenfehler: 1,
      letzter_fehler: 'abcdef012345',
      problem: 'Neuer Stand abgelehnt: Manifest: Vorlagen-Folie ohne Spielplan',
    },
  };
  it('nimmt gültige Angaben an', () => {
    expect(parseEingehend(hb(gut))?.typ).toBe('heartbeat');
  });
  it.each([
    { ...gut, verbindung: { abbrueche_24h: -1 } },
    { ...gut, sync: { ...gut.sync, letzter_fehler: '../etc' } },
    { ...gut, sync: { ...gut.sync, problem: 'x'.repeat(221) } },
    { ...gut, hardware: { ssd: { verschleiss_prozent: 3 } } },
  ])('lehnt ungültige ab (%#)', (m) => {
    expect(parseEingehend(hb(m))).toBeNull();
  });
});

describe('Heartbeat mit Anmeldung an der Notfall-Konsole (0.101.0)', () => {
  it('nimmt die Zeit der letzten Anmeldung an', () => {
    expect(parseEingehend(hb({ wartung: { anmeldung: '2026-12-15T08:00:00Z' } }))?.typ).toBe(
      'heartbeat',
    );
  });
  it.each([
    { wartung: { anmeldung: 'gestern' } },
    { wartung: { anmeldung: '2026-12-15T08:00:00Z', benutzer: 'root' } },
    { wartung: {} },
  ])('lehnt %j ab', (m) => {
    expect(parseEingehend(hb(m))).toBeNull();
  });
});

describe('Heartbeat mit Display-Steuerung (0.105.0)', () => {
  const display = (steuerung: unknown) => ({
    display: { steuerbar: false, aus: false, steuerung },
  });
  it('nimmt das Ergebnis von „Display prüfen“ an', () => {
    expect(
      parseEingehend(
        hb(
          display({
            art: 'mdc',
            modell: 'QM43C',
            an: true,
            eingang: 'HDMI 1',
            temperatur_c: 41,
            geprueft: '2026-12-15T09:00:00Z',
          }),
        ),
      )?.typ,
    ).toBe('heartbeat');
    expect(
      parseEingehend(hb(display({ art: 'keine', geprueft: '2026-12-15T09:00:00Z' })))?.typ,
    ).toBe('heartbeat');
  });
  it.each([
    { art: 'lan', geprueft: '2026-12-15T09:00:00Z' },
    { art: 'mdc', modell: '<b>', geprueft: '2026-12-15T09:00:00Z' },
    { art: 'mdc', temperatur_c: 300, geprueft: '2026-12-15T09:00:00Z' },
    { art: 'mdc' },
  ])('lehnt %j ab', (s) => {
    expect(parseEingehend(hb(display(s)))).toBeNull();
  });
  it('kennt den Befehl', () => {
    expect(BEFEHLE).toContain('display_pruefen');
  });
});

describe('Heartbeat mit Secure Boot (0.106.0)', () => {
  it('nimmt an, setup und aus an, sonst nichts', () => {
    for (const z of ['an', 'aus', 'setup']) {
      expect(parseEingehend(hb({ hardware: { secure_boot: z } }))?.typ).toBe('heartbeat');
    }
    expect(parseEingehend(hb({ hardware: { secure_boot: 'ja' } }))).toBeNull();
    // Datenpartition (0.123.0)
    expect(
      parseEingehend(hb({ hardware: { daten: { verschluesselt: false, grund: 'kein-tpm' } } }))
        ?.typ,
    ).toBe('heartbeat');
    expect(parseEingehend(hb({ hardware: { daten: { verschluesselt: 'ja' } } }))).toBeNull();
    expect(
      parseEingehend(hb({ hardware: { daten: { verschluesselt: true, grund: 'x'.repeat(161) } } })),
    ).toBeNull();
  });
});

describe('hello mit Geräteangaben (0.107.0)', () => {
  const hallo = (geraet?: unknown) =>
    JSON.stringify({ v: 1, typ: 'hello', version: 'a', image: 'b', geraet });
  it('nimmt gültige Angaben an, sonst nichts', () => {
    expect(parseEingehend(hallo())?.typ).toBe('hello');
    expect(
      parseEingehend(
        hallo({
          hersteller: 'Hersteller A',
          modell: 'Mini-PC X',
          bios: '1.07',
          bios_datum: '2025-03-14',
          cpu: 'CPU @ 2.00GHz',
          ram_mb: 8000,
          ssd_gb: 128,
        }),
      )?.typ,
    ).toBe('hello');
    expect(parseEingehend(hallo({ modell: '<script>' }))).toBeNull();
    expect(parseEingehend(hallo({ seriennummer: '1' }))).toBeNull();
    expect(parseEingehend(hallo({ bios_datum: '14.03.2025' }))).toBeNull();
  });
});

describe('Heartbeat mit Korrektur des Displays (0.110.0)', () => {
  it('nimmt die letzte Korrektur an, sonst nichts', () => {
    const d = (korrektur: unknown) => hb({ display: { steuerbar: true, aus: false, korrektur } });
    expect(
      parseEingehend(
        d({ zeit: '2026-12-15T09:00:00Z', art: 'eingang', eingang: 'HDMI 1', vorher: 'HDMI 2' }),
      )?.typ,
    ).toBe('heartbeat');
    expect(parseEingehend(d({ zeit: '2026-12-15T09:00:00Z', art: 'an' }))?.typ).toBe('heartbeat');
    expect(parseEingehend(d({ zeit: '2026-12-15T09:00:00Z', art: 'weg' }))).toBeNull();
    expect(
      parseEingehend(d({ zeit: '2026-12-15T09:00:00Z', art: 'eingang', eingang: '<x>' })),
    ).toBeNull();
  });
});
