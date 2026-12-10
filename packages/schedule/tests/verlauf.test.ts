import { describe, expect, it } from 'vitest';
import {
  ergebnisSchluessel,
  nachDatum,
  ortsMitternacht,
  tagesVerlauf,
  zusammenfassen,
  zustand,
  type Plan,
  type StandardEintrag,
} from '../src/index.ts';

const TZ = 'Europe/Berlin';
const fest = (teil: Partial<StandardEintrag> = {}): StandardEintrag => ({
  id: 'f1',
  art: 'standard',
  modus: 'fest',
  playlist_id: 'p1',
  tage: [1, 2, 3, 4, 5, 6, 7],
  von: '07:00',
  bis: '22:00',
  gueltig_ab: null,
  gueltig_bis: null,
  ...teil,
});
const plan = (teil: Partial<Plan> = {}): Plan => ({
  zeitzone: TZ,
  abschaltzeit: { aus_ab: '23:00', an_um: '06:00', wochenende: false },
  eintraege: [fest()],
  ...teil,
});
const kurz = (p: Plan, datum: string) =>
  tagesVerlauf(p, datum).abschnitte.map((a) => `${a.vonZeit}-${a.bisZeit} ${a.zustand.ebene}`);

describe('ortsMitternacht', () => {
  it('finds local midnight in winter, summer and on switch days', () => {
    expect(ortsMitternacht('2027-01-13', TZ).toISOString()).toBe('2027-01-12T23:00:00.000Z');
    expect(ortsMitternacht('2027-07-14', TZ).toISOString()).toBe('2027-07-13T22:00:00.000Z');
    expect(ortsMitternacht('2027-03-28', TZ).toISOString()).toBe('2027-03-27T23:00:00.000Z');
    expect(ortsMitternacht('2027-10-31', TZ).toISOString()).toBe('2027-10-30T22:00:00.000Z');
    expect(nachDatum('2027-12-31')).toBe('2028-01-01');
  });
});

describe('tagesVerlauf', () => {
  it('splits a day into shutdown, fallback and the entry', () => {
    expect(kurz(plan(), '2027-01-13')).toEqual([
      '00:00-06:00 abschaltzeit',
      '06:00-07:00 rueckfall',
      '07:00-22:00 fest',
      '22:00-23:00 rueckfall',
      '23:00-24:00 abschaltzeit',
    ]);
  });

  it('has 23 and 25 hours on the switch days', () => {
    const sommer = tagesVerlauf(plan(), '2027-03-28');
    expect(sommer.laenge).toBe(1380);
    expect(sommer.abschnitte.map((a) => a.vonZeit)).toEqual([
      '00:00',
      '06:00',
      '07:00',
      '22:00',
      '23:00',
    ]);
    expect(tagesVerlauf(plan(), '2027-10-31').laenge).toBe(1500);
  });

  it('shows special entries, exceptions, performances and the extension', () => {
    const p = plan({
      abschaltzeit: { aus_ab: '23:00', an_um: '06:00', wochenende: false, verlaengern: true },
      eintraege: [
        fest(),
        {
          id: 's1',
          art: 'sonder',
          playlist_id: 'gala',
          datum: '2027-01-13',
          von: '05:00',
          bis: '06:30',
        },
        {
          id: 'v1',
          art: 'standard',
          modus: 'spielplan',
          playlist_id: 'abend',
          tage: [3],
          gueltig_ab: null,
          gueltig_bis: null,
        },
      ],
      // 19:30–22:45 local, admission 60 minutes
      vorstellungen: [{ beginn: '2027-01-13T18:30:00Z', ende: '2027-01-13T21:45:00Z' }],
      einlass_minuten: 60,
    });
    expect(kurz(p, '2027-01-13')).toEqual([
      '00:00-05:00 abschaltzeit',
      // the level below changes (shutdown time ends): own section, same result
      '05:00-06:00 sonder',
      '06:00-06:30 sonder',
      '06:30-07:00 rueckfall',
      '07:00-18:30 fest',
      '18:30-22:00 spielplan',
      '22:00-22:45 spielplan',
      '22:45-23:00 rueckfall',
      '23:00-23:15 rueckfall',
      '23:15-24:00 abschaltzeit',
    ]);
    // 23:00–23:15: shutdown time, but extended
    const z = tagesVerlauf(p, '2027-01-13').abschnitte[8]!.zustand;
    expect(z.spuren.abschaltzeit).toBe('verlaengert');
    const ausnahme = plan({
      ausnahmen: [
        { id: 'a1', von: '2027-01-13', bis: '2027-01-13', wirkung: 'rueckfall', gruppe: false },
      ],
    });
    const balken = zusammenfassen(tagesVerlauf(ausnahme, '2027-01-13'), ergebnisSchluessel);
    expect(balken.map((a) => `${a.vonZeit}-${a.bisZeit} ${a.zustand.ebene}`)).toEqual([
      '00:00-24:00 ausnahme',
    ]);
    // the lane of the fixed entry still shows it (covered by the exception)
    const spur = zusammenfassen(tagesVerlauf(ausnahme, '2027-01-13'), (z) => String(z.spuren.fest));
    expect(spur.map((a) => `${a.vonZeit}-${a.bisZeit} ${a.zustand.spuren.fest}`)).toEqual([
      '00:00-07:00 null',
      '07:00-22:00 f1',
      '22:00-24:00 null',
    ]);
    const s = zustand(ausnahme, new Date('2027-01-13T10:00:00Z')).spuren;
    expect(s).toMatchObject({ fest: 'f1', ausnahme: { wirkung: 'rueckfall' }, abschaltzeit: null });
  });
});
