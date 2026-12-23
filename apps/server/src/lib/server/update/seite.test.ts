import { describe, expect, it } from 'vitest';
import {
  agentVersion,
  freigabeWarnung,
  type BildschirmStand,
  secureBootHinweis,
  secureBootWechsel,
  wartetAufFreigabe,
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
    expect(freigabeWarnung(u(0, 5), 1, [], jetzt)).toMatch(/hat die Freigabe erst seit 5 Stunden/);
    expect(freigabeWarnung(u(0, 30), 1, [], jetzt)).toBeUndefined();
    expect(
      freigabeWarnung(u(0, 30), 1, [b('S-01', 0, 'zurueckgesetzt'), b('S-02', 2, 'fehler')], jetzt),
    ).toBe('Fehler oder zurückgesetzt in einem früheren Ring: S-01.');
  });

  it('warnt, solange Bildschirme früherer Ringe die Version noch nicht haben', () => {
    const wartet = (k: string, ring: 0 | 1 | 2) => ({ ...b(k, ring, 'laedt'), ziel: '0.13.0' });
    const fertig = { ...wartet('S-09', 0), player_version: '0.13.0', zustand: 'aktuell' };
    expect(freigabeWarnung(u(0, 30), 1, [fertig], jetzt)).toBeUndefined();
    expect(freigabeWarnung(u(1, 30), 2, [wartet('S-01', 0), wartet('S-02', 1)], jetzt)).toBe(
      'Noch nicht aktuell in einem früheren Ring: S-01, S-02.',
    );
    const prueft = { ...fertig, kuerzel: 'S-10', zustand: 'pruefung' };
    expect(freigabeWarnung(u(0, 30), 1, [fertig, prueft], jetzt)).toBe(
      'Wird in einem früheren Ring noch geprüft: S-10.',
    );
    // later rings, screens without a device or with another target do not count
    const ohne = [
      wartet('S-03', 2),
      { ...wartet('S-04', 0), player_version: null },
      { ...wartet('S-05', 0), ziel: '0.14.0' },
    ];
    expect(freigabeWarnung(u(0, 30), 1, ohne, jetzt)).toBeUndefined();
    // all reasons together, each screen once, long lists shortened
    const viele = [1, 2, 3, 4, 5, 6, 7].map((n) => wartet(`S-0${n}`, 0));
    const zurueck = { ...b('S-08', 0, 'zurueckgesetzt'), ziel: '0.13.0' };
    expect(freigabeWarnung(u(0, 5), 1, [...viele, zurueck], jetzt)).toBe(
      'Fehler oder zurückgesetzt in einem früheren Ring: S-08. ' +
        'Noch nicht aktuell in einem früheren Ring: S-01, S-02, S-03, S-04, S-05 und 2 weitere. ' +
        'Ring 0 (Staging) hat die Freigabe erst seit 5 Stunden (empfohlen: 24).',
    );
  });

  it('liest die Version aus der Meldung des Agents', () => {
    expect(agentVersion('infobildschirme-agent/0.13.0')).toBe('0.13.0');
    expect(agentVersion(null)).toBeNull();
  });
});

describe('Wartet auf die erste Freigabe', () => {
  const p = (art: 'image' | 'agent', version: string, ring: 0 | 1 | 2 | null = null) => ({
    art,
    version,
    ring,
    staende: {},
    zurueckgezogen: false,
  });
  it('nur neue Pakete, die nichts Neueres ersetzt', () => {
    const neu = p('image', '0.10.0');
    expect(wartetAufFreigabe(neu, [neu, p('image', '0.9.0', 2)])).toBe(true);
    expect(wartetAufFreigabe(p('image', '0.10.0', 0), [])).toBe(false);
    expect(wartetAufFreigabe(neu, [neu, p('image', '0.11.0')])).toBe(false);
    // the other kind has its own release
    expect(wartetAufFreigabe(neu, [neu, p('agent', '0.11.0', 0)])).toBe(true);
  });
  it('nichts, was zurückgezogen wurde oder schon auf einem Bildschirm war', () => {
    expect(wartetAufFreigabe({ ...p('image', '0.10.0'), zurueckgezogen: true }, [])).toBe(false);
    expect(wartetAufFreigabe({ ...p('image', '0.10.0'), staende: { zurueckgesetzt: 1 } }, [])).toBe(
      false,
    );
  });
  it('kein Agent-Paket, wenn ein freigegebenes Image denselben Agent bringt', () => {
    const agent = p('agent', '0.10.0');
    expect(wartetAufFreigabe(agent, [p('image', '0.10.0', 0)])).toBe(false);
    expect(wartetAufFreigabe(agent, [p('image', '0.10.0')])).toBe(true);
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
