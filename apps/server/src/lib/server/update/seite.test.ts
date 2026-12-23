import { describe, expect, it } from 'vitest';
import {
  agentVersion,
  freigabeWarnung,
  type BildschirmStand,
  secureBootHinweis,
  secureBootWechsel,
} from './seite.ts';

const jetzt = new Date('2026-12-10T12:00:00Z');
const vor = (stunden: number) => new Date(jetzt.getTime() - stunden * 3_600_000);
const ohneAgent: BildschirmStand['agent'] = {
  player_version: null,
  ziel: null,
  bytes: null,
  gesamt: null,
  seit: null,
  jetzt: null,
  erneut: null,
  update_version: null,
  zustand: null,
  meldung: null,
};
const b = (kuerzel: string, ring: 0 | 1 | 2, zustand: string | null): BildschirmStand => ({
  id: kuerzel,
  kuerzel,
  name: kuerzel,
  ring,
  player_version: '0.12.0',
  ziel: null,
  bytes: null,
  gesamt: null,
  seit: null,
  jetzt: null,
  erneut: null,
  update_version: zustand ? '0.13.0' : null,
  zustand,
  meldung: null,
  agent: ohneAgent,
});

describe('Warnung vor der Freigabe', () => {
  const u = (ring: 0 | 1 | 2 | null, stunden: number | null) => ({
    version: '0.13.0',
    ring,
    freigegeben_am: stunden === null ? null : vor(stunden),
  });

  it('Ring 0 und schon freigegebene Ringe ohne Warnung', () => {
    expect(freigabeWarnung(u(null, null), 0, [], jetzt)).toBeUndefined();
    expect(freigabeWarnung(u(2, 1), 1, [], jetzt)).toBeUndefined();
  });

  it('warnt bei übersprungenem Ring, kurzer Laufzeit und Fehlern im früheren Ring', () => {
    expect(freigabeWarnung(u(null, null), 1, [], jetzt)).toMatch(/Ring 0 \(Staging\) hat/);
    expect(freigabeWarnung(u(0, 30), 2, [], jetzt)).toMatch(/Ring 1 \(Pilot\) hat/);
    expect(freigabeWarnung(u(0, 5), 1, [], jetzt)).toMatch(/erst seit 5 Stunden/);
    expect(freigabeWarnung(u(0, 30), 1, [], jetzt)).toBeUndefined();
    expect(
      freigabeWarnung(u(0, 30), 1, [b('S-01', 0, 'zurueckgesetzt'), b('S-02', 2, 'fehler')], jetzt),
    ).toMatch(/S-01 einen Fehler oder ein Zurücksetzen/);
  });

  it('liest die Version aus der Meldung des Agents', () => {
    expect(agentVersion('infobildschirme-agent/0.13.0')).toBe('0.13.0');
    expect(agentVersion(null)).toBeNull();
  });
});

describe('Secure Boot (0.126.0)', () => {
  const jetzt = new Date('2026-12-16T12:00:00Z');
  const z = (bis: string, fp = 'a'.repeat(64)) => ({
    name: null,
    gueltig_bis: bis,
    fingerabdruck: fp,
  });
  it('Hinweis ab 12 Monaten vor Ablauf, nach dem neuesten Update mit Zertifikat', () => {
    expect(secureBootHinweis([], jetzt)).toBeNull();
    expect(secureBootHinweis([{ version: '2.0.0', secure_boot: null }], jetzt)).toBeNull();
    expect(
      secureBootHinweis([{ version: '2.0.0', secure_boot: z('2028-01-01T00:00:00Z') }], jetzt),
    ).toBeNull();
    expect(
      secureBootHinweis(
        [
          { version: '2.0.0', secure_boot: null },
          { version: '1.0.0', secure_boot: z('2027-06-01T00:00:00Z') },
        ],
        jetzt,
      ),
    ).toEqual({ version: '1.0.0', gueltig_bis: '2027-06-01T00:00:00Z', abgelaufen: false });
    expect(
      secureBootHinweis([{ version: '1.0.0', secure_boot: z('2026-01-01T00:00:00Z') }], jetzt)
        ?.abgelaufen,
    ).toBe(true);
  });

  it('meldet ein anderes Zertifikat als die nächstältere Version mit Zertifikat', () => {
    expect(
      secureBootWechsel([
        { version: '3.0.0', secure_boot: z('2030-01-01T00:00:00Z', 'b'.repeat(64)) },
        { version: '2.0.0', secure_boot: null },
        { version: '1.1.0', secure_boot: z('2030-01-01T00:00:00Z') },
        { version: '1.0.0', secure_boot: z('2030-01-01T00:00:00Z') },
      ]),
    ).toEqual(['1.1.0', null, null, null]);
  });
});
