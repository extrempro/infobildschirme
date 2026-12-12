import { describe, expect, it } from 'vitest';
import { flotteZeile, type FlotteRoh } from './flotte.ts';
import { bildschirmWerte, textformat, tokenPasst } from './messwerte.ts';

describe('Messwerte', () => {
  it('nur mit passendem Token', () => {
    expect(tokenPasst('Bearer geheim', 'geheim')).toBe(true);
    expect(tokenPasst('Bearer falsch', 'geheim')).toBe(false);
    expect(tokenPasst(null, 'geheim')).toBe(false);
    expect(tokenPasst('Bearer geheim', undefined)).toBe(false);
  });

  it('Prometheus-Textformat mit Hilfe, Typ und Labels', () => {
    expect(
      textformat([
        { name: 'a_wert', hilfe: 'Hilfe', werte: [{ wert: 3 }] },
        { name: 'b', hilfe: 'B', werte: [{ labels: { zustand: 'on"line' }, wert: Number.NaN }] },
      ]),
    ).toBe(
      '# HELP a_wert Hilfe\n# TYPE a_wert gauge\na_wert 3\n# HELP b B\n# TYPE b gauge\nb{zustand="online"} 0\n',
    );
  });
});

describe('Werte je Bildschirm (0.72.0)', () => {
  const now = Date.parse('2026-12-12T10:00:00Z');
  const roh = (over: Partial<FlotteRoh>): FlotteRoh => ({
    id: '00000000-0000-4000-8000-000000000001',
    gruppe_id: '00000000-0000-4000-8000-0000000000a1',
    bereich_id: '00000000-0000-4000-8000-0000000000b1',
    aktiv: true,
    nummer: 3,
    name: 'Foyer "links"',
    gruppe: 'Gruppe A',
    standort: 'Standort A',
    bereich: 'Bereich A',
    letzter_heartbeat: new Date(now - 30_000),
    messwerte: {},
    update_ring: 1,
    version: 'infobildschirme-agent/0.71.0',
    zertifikat_gueltig_bis: new Date(now + 200 * 864e5),
    update_version: null,
    update_zustand: null,
    manifest_version: 'a'.repeat(32),
    version_hinweis: null,
    gesperrt: false,
    ...over,
  });
  it('liefert gemeldete Werte mit Kürzel, Name und Gruppe, fehlende gar nicht', () => {
    const z = flotteZeile(
      roh({
        messwerte: {
          temperatur_c: 51,
          manifest_version: 'a'.repeat(32),
          hardware: { ssd: { gesund: false, verschleiss_prozent: 12 } },
          gesundheit: {
            ui_neustarts: 0,
            ui_fehler: 0,
            bilder_verworfen: 0,
            bild: { zustand: 'schwarz', geprueft: '2026-12-12T09:55:00Z' },
          },
        },
      }),
      now,
    );
    const text = textformat(bildschirmWerte([z], now));
    const l = 'bildschirm="S-03",name="Foyer links",gruppe="Gruppe A"';
    expect(text).toContain(`infobildschirme_bildschirm_online{${l}} 1`);
    expect(text).toContain(`infobildschirme_bildschirm_letzte_meldung_sekunden{${l}} 30`);
    expect(text).toContain(`infobildschirme_bildschirm_temperatur_celsius{${l}} 51`);
    expect(text).toContain(`infobildschirme_bildschirm_ssd_gesund{${l}} 0`);
    expect(text).toContain(`infobildschirme_bildschirm_bild_gestoert{${l}} 1`);
    expect(text).toContain(`infobildschirme_bildschirm_neuer_stand_wartet_sekunden{${l}} 0`);
    // not reported by this player: no value line, only HELP/TYPE
    expect(text).not.toMatch(/infobildschirme_bildschirm_paketverlust_prozent\{/);
  });
});
