import { describe, expect, it } from 'vitest';
import { parseEingehend } from './protocol.ts';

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

describe('Heartbeat mit Start, Uhr und HDMI (ab 0.69.0)', () => {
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
