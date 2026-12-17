import { describe, expect, it } from 'vitest';
import { einrichtungAus, SCHRITTE, type EinrichtungsStand } from './einrichtung.ts';

const leer: EinrichtungsStand = {
  oidc: false,
  ca: false,
  sso: false,
  logo: false,
  spielplan: false,
  notfallTexte: false,
  standorte: false,
  gruppen: false,
  player: false,
  ring0: false,
  sicherung: false,
  ausgeblendet: false,
  uebersprungen: [],
};
const alles = Object.fromEntries(
  Object.entries(leer).map(([k, v]) => [k, typeof v === 'boolean' ? true : v]),
) as unknown as EinrichtungsStand;

describe('einrichtungAus', () => {
  it('hat jeden Schritt genau einmal, in der Reihenfolge von „Einstieg 2“', () => {
    expect(einrichtungAus(leer).schritte.map((s) => s.id)).toEqual([...SCHRITTE]);
  });

  it('zählt erledigte und übersprungene Schritte; fertig erst, wenn keiner mehr offen ist', () => {
    const e = einrichtungAus({ ...leer, logo: true, uebersprungen: ['spielplan'] });
    expect(e.erledigt).toBe(2);
    expect(e.fertig).toBe(false);
    expect(e.schritte.find((s) => s.id === 'spielplan')?.uebersprungen).toBe(true);
    expect(einrichtungAus({ ...leer, uebersprungen: [...SCHRITTE] }).fertig).toBe(true);
    expect(einrichtungAus({ ...alles, ausgeblendet: false }).fertig).toBe(true);
  });

  it('zeigt einen erledigten Schritt nie als übersprungen', () => {
    const e = einrichtungAus({ ...leer, logo: true, uebersprungen: ['darstellung'] });
    const d = e.schritte.find((s) => s.id === 'darstellung')!;
    expect(d).toMatchObject({ erledigt: true, uebersprungen: false });
    expect(e.erledigt).toBe(1);
  });

  it('Schritte außerhalb der App haben keinen Knopf, alle anderen einen „… öffnen“', () => {
    for (const s of einrichtungAus(leer).schritte) {
      if (s.href) expect(s.knopf).toMatch(/ öffnen$/);
      else expect(s.knopf).toBeNull();
    }
    expect(
      einrichtungAus(leer)
        .schritte.filter((s) => !s.href)
        .map((s) => s.id),
    ).toEqual(['anmeldung', 'zertifikate']);
  });
});
