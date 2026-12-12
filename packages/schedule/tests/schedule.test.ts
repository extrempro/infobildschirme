import { describe, expect, it } from 'vitest';
import {
  aktiveAusnahme,
  aufloesen,
  istDatum,
  istUhrzeit,
  minuten,
  ortszeit,
  teilweiseInAbschaltzeit,
  sonderUeberschneiden,
  ueberschneiden,
  type SonderEintrag,
  type SpielplanEintrag,
  type Ausnahme,
  type Plan,
  type StandardEintrag,
} from '../src/index.ts';

const TZ = 'Europe/Berlin';

function eintrag(teil: Partial<StandardEintrag> = {}): StandardEintrag {
  return {
    id: 'e1',
    art: 'standard',
    modus: 'fest',
    playlist_id: 'p1',
    tage: [1, 2, 3, 4, 5, 6, 7],
    von: '07:00',
    bis: '22:00',
    gueltig_ab: null,
    gueltig_bis: null,
    ...teil,
  };
}

function plan(teil: Partial<Plan> = {}): Plan {
  return { zeitzone: TZ, abschaltzeit: null, eintraege: [eintrag()], ...teil };
}

// 2027-01-13 is a Wednesday (winter time, UTC+1); 2027-07-14 a Wednesday (summer time, UTC+2).
const at = (iso: string) => new Date(iso);

describe('ortszeit', () => {
  it('converts UTC to local time in winter and summer', () => {
    expect(ortszeit(at('2027-01-13T06:30:00Z'), TZ)).toEqual({
      datum: '2027-01-13',
      tag: 3,
      minute: 7 * 60 + 30,
    });
    expect(ortszeit(at('2027-07-14T06:30:00Z'), TZ)).toEqual({
      datum: '2027-07-14',
      tag: 3,
      minute: 8 * 60 + 30,
    });
  });

  it('moves to the next local day after local midnight', () => {
    expect(ortszeit(at('2027-01-13T23:30:00Z'), TZ)).toMatchObject({
      datum: '2027-01-14',
      tag: 4,
      minute: 30,
    });
  });
});

describe('aufloesen – step 6 and 7', () => {
  it('plays the playlist inside the window and falls back outside', () => {
    const p = plan();
    expect(aufloesen(p, at('2027-01-13T06:00:00Z'))).toEqual({
      art: 'playlist',
      playlist_id: 'p1',
      eintrag_id: 'e1',
    });
    expect(aufloesen(p, at('2027-01-13T05:59:00Z'))).toEqual({
      art: 'rueckfall',
      grund: 'keine_playlist',
    });
    // 22:00 local is the first minute outside the window.
    expect(aufloesen(p, at('2027-01-13T21:00:00Z')).art).toBe('rueckfall');
    expect(aufloesen(p, at('2027-01-13T20:59:00Z')).art).toBe('playlist');
  });

  it('falls back without entries', () => {
    expect(aufloesen(plan({ eintraege: [] }), at('2027-01-13T10:00:00Z')).art).toBe('rueckfall');
  });

  it('respects the weekdays', () => {
    const p = plan({ eintraege: [eintrag({ tage: [1, 2, 3, 4, 5] })] });
    expect(aufloesen(p, at('2027-01-15T10:00:00Z')).art).toBe('playlist'); // Friday
    expect(aufloesen(p, at('2027-01-16T10:00:00Z')).art).toBe('rueckfall'); // Saturday
  });

  it('runs a window past midnight into the next day', () => {
    const p = plan({ eintraege: [eintrag({ von: '20:00', bis: '02:00', tage: [5] })] });
    // Friday 23:30 and Saturday 01:30 local
    expect(aufloesen(p, at('2027-01-15T22:30:00Z')).art).toBe('playlist');
    expect(aufloesen(p, at('2027-01-16T00:30:00Z')).art).toBe('playlist');
    expect(aufloesen(p, at('2027-01-16T01:00:00Z')).art).toBe('rueckfall'); // 02:00
    // Thursday night is not covered.
    expect(aufloesen(p, at('2027-01-15T00:30:00Z')).art).toBe('rueckfall');
  });

  it('accepts 24:00 as the end of the day', () => {
    const p = plan({ eintraege: [eintrag({ von: '18:00', bis: '24:00' })] });
    expect(aufloesen(p, at('2027-01-13T22:59:00Z')).art).toBe('playlist'); // 23:59
    expect(aufloesen(p, at('2027-01-13T23:00:00Z')).art).toBe('rueckfall'); // 00:00
  });

  it('applies the validity period by the start day', () => {
    const p = plan({
      eintraege: [
        eintrag({
          von: '22:00',
          bis: '02:00',
          gueltig_ab: '2027-01-13',
          gueltig_bis: '2027-01-13',
        }),
      ],
    });
    expect(aufloesen(p, at('2027-01-12T22:00:00Z')).art).toBe('rueckfall'); // Tue 23:00
    expect(aufloesen(p, at('2027-01-13T22:00:00Z')).art).toBe('playlist'); // Wed 23:00
    expect(aufloesen(p, at('2027-01-14T00:30:00Z')).art).toBe('playlist'); // Thu 01:30, from Wed
    expect(aufloesen(p, at('2027-01-14T22:00:00Z')).art).toBe('rueckfall'); // Thu 23:00
  });

  it('lets the later start win when entries overlap anyway', () => {
    const p = plan({
      eintraege: [
        eintrag({ id: 'a', playlist_id: 'pa', von: '07:00', bis: '22:00' }),
        eintrag({ id: 'b', playlist_id: 'pb', von: '12:00', bis: '14:00' }),
      ],
    });
    expect(aufloesen(p, at('2027-01-13T12:00:00Z'))).toMatchObject({ playlist_id: 'pb' });
    expect(aufloesen(p, at('2027-01-13T14:00:00Z'))).toMatchObject({ playlist_id: 'pa' });
  });
});

describe('aufloesen – step 4 shutdown time', () => {
  const abschaltzeit = { aus_ab: '22:00', an_um: '06:00', wochenende: false };

  it('switches off in the shutdown time before any entry', () => {
    const p = plan({ abschaltzeit, eintraege: [eintrag({ von: '00:00', bis: '24:00' })] });
    expect(aufloesen(p, at('2027-01-13T21:30:00Z'))).toEqual({ art: 'aus', grund: 'abschaltzeit' });
    expect(aufloesen(p, at('2027-01-14T04:59:00Z')).art).toBe('aus'); // 05:59
    expect(aufloesen(p, at('2027-01-14T05:00:00Z')).art).toBe('playlist'); // 06:00
  });

  it('handles a shutdown window within one day', () => {
    const p = plan({ abschaltzeit: { aus_ab: '01:00', an_um: '05:00', wochenende: false } });
    expect(aufloesen(p, at('2027-01-13T00:30:00Z')).art).toBe('aus'); // 01:30
    expect(aufloesen(p, at('2027-01-13T23:30:00Z')).art).toBe('rueckfall'); // 00:30
  });

  it('switches off all weekend', () => {
    const p = plan({ abschaltzeit: { ...abschaltzeit, wochenende: true } });
    expect(aufloesen(p, at('2027-01-16T10:00:00Z')).art).toBe('aus'); // Saturday
    expect(aufloesen(p, at('2027-01-17T10:00:00Z')).art).toBe('aus'); // Sunday
    expect(aufloesen(p, at('2027-01-18T10:00:00Z')).art).toBe('playlist'); // Monday
  });

  it('ignores a shutdown with equal times', () => {
    const p = plan({ abschaltzeit: { aus_ab: '06:00', an_um: '06:00', wochenende: false } });
    expect(aufloesen(p, at('2027-01-13T10:00:00Z')).art).toBe('playlist');
  });
});

describe('aufloesen – step 1 emergency', () => {
  it('shows the emergency above everything, also in the shutdown time', () => {
    const notfall = { id: 'n1', text: 'Bitte verlassen Sie das Gebäude.' };
    expect(aufloesen(plan({ notfall }), at('2027-01-13T10:00:00Z'))).toEqual({
      art: 'notfall',
      notfall_id: 'n1',
      text: 'Bitte verlassen Sie das Gebäude.',
    });
    const nachts = plan({
      notfall,
      abschaltzeit: { aus_ab: '20:00', an_um: '06:00', wochenende: true },
    });
    expect(aufloesen(nachts, at('2027-01-13T23:00:00Z')).art).toBe('notfall');
  });

  it('without emergency the schedule applies', () => {
    expect(aufloesen(plan({ notfall: null }), at('2027-01-13T10:00:00Z')).art).toBe('playlist');
  });
});

describe('aufloesen – step 2 special entry', () => {
  const sonder = (teil: Partial<SonderEintrag> = {}): SonderEintrag => ({
    id: 's1',
    art: 'sonder',
    playlist_id: 'premiere',
    datum: '2027-01-13',
    von: '17:00',
    bis: '24:00',
    ...teil,
  });

  it('plays on its date, before the standard entry and in the shutdown time', () => {
    const p = plan({
      eintraege: [eintrag(), sonder()],
      abschaltzeit: { aus_ab: '20:00', an_um: '06:00', wochenende: false },
    });
    expect(aufloesen(p, at('2027-01-13T16:30:00Z'))).toMatchObject({ playlist_id: 'premiere' });
    // 23:30 local: shutdown time, still on
    expect(aufloesen(p, at('2027-01-13T22:30:00Z'))).toMatchObject({ playlist_id: 'premiere' });
    // another day: the standard entry
    expect(aufloesen(p, at('2027-01-14T16:30:00Z'))).toMatchObject({ playlist_id: 'p1' });
    // before 17:00
    expect(aufloesen(p, at('2027-01-13T14:00:00Z'))).toMatchObject({ playlist_id: 'p1' });
  });

  it('two special entries: the later start wins; overlap is detected', () => {
    const p = plan({ eintraege: [sonder(), sonder({ id: 's2', playlist_id: 'b', von: '19:00' })] });
    expect(aufloesen(p, at('2027-01-13T18:30:00Z'))).toMatchObject({ playlist_id: 'b' });
    expect(sonderUeberschneiden(sonder(), sonder({ von: '23:00' }))).toBe(true);
    expect(sonderUeberschneiden(sonder({ bis: '19:00' }), sonder({ von: '19:00' }))).toBe(false);
    expect(sonderUeberschneiden(sonder(), sonder({ datum: '2027-01-14' }))).toBe(false);
  });
});

describe('aufloesen – step 3 exceptions', () => {
  const ausnahme = (teil: Partial<Ausnahme> = {}): Ausnahme => ({
    id: 'a1',
    von: '2027-01-12',
    bis: '2027-01-13',
    wirkung: 'aus',
    gruppe: false,
    ...teil,
  });

  it('switches off or shows the fallback on whole local days', () => {
    const aus = plan({ ausnahmen: [ausnahme()] });
    expect(aufloesen(aus, at('2027-01-13T10:00:00Z'))).toEqual({
      art: 'aus',
      grund: 'ausnahme',
      ausnahme_id: 'a1',
    });
    // 00:30 local on the 14th: over
    expect(aufloesen(aus, at('2027-01-13T23:30:00Z'))).toEqual({
      art: 'rueckfall',
      grund: 'keine_playlist',
    });
    expect(aufloesen(aus, at('2027-01-14T10:00:00Z'))).toMatchObject({ playlist_id: 'p1' });
    // the day before: not yet
    expect(aufloesen(aus, at('2027-01-11T10:00:00Z'))).toMatchObject({ playlist_id: 'p1' });
    const rueckfall = plan({ ausnahmen: [ausnahme({ wirkung: 'rueckfall' })] });
    expect(aufloesen(rueckfall, at('2027-01-13T10:00:00Z'))).toEqual({
      art: 'rueckfall',
      grund: 'ausnahme',
      ausnahme_id: 'a1',
    });
  });

  it('special entries and emergencies go before; the weekly plan goes on', () => {
    const p = plan({
      ausnahmen: [ausnahme()],
      eintraege: [
        eintrag(),
        {
          id: 's1',
          art: 'sonder',
          playlist_id: 'gala',
          datum: '2027-01-13',
          von: '18:00',
          bis: '20:00',
        },
      ],
    });
    expect(aufloesen(p, at('2027-01-13T17:30:00Z'))).toMatchObject({ playlist_id: 'gala' });
    expect(
      aufloesen({ ...p, notfall: { id: 'n', text: 'x' } }, at('2027-01-13T10:00:00Z')).art,
    ).toBe('notfall');
    const wochenplan = plan({ ausnahmen: [ausnahme({ wirkung: 'wochenplan' })] });
    expect(aufloesen(wochenplan, at('2027-01-13T10:00:00Z'))).toMatchObject({ playlist_id: 'p1' });
  });

  it('one for the group beats one for the area; at the same level the stronger wins', () => {
    const bereich = ausnahme({ id: 'b' });
    const gruppe = ausnahme({ id: 'g', wirkung: 'wochenplan', gruppe: true });
    expect(aktiveAusnahme([bereich, gruppe], '2027-01-13')?.id).toBe('g');
    expect(
      aufloesen(plan({ ausnahmen: [bereich, gruppe] }), at('2027-01-13T10:00:00Z')),
    ).toMatchObject({
      playlist_id: 'p1',
    });
    const r = ausnahme({ id: 'r', wirkung: 'rueckfall' });
    expect(aktiveAusnahme([r, bereich], '2027-01-13')?.id).toBe('b');
    expect(aktiveAusnahme([r, bereich], '2027-01-14')).toBeNull();
  });
});

describe('aufloesen – step 5 entries from the performance schedule', () => {
  const sp = (teil: Partial<SpielplanEintrag> = {}): SpielplanEintrag => ({
    id: 'sp1',
    art: 'standard',
    modus: 'spielplan',
    playlist_id: 'abend',
    tage: [1, 2, 3, 4, 5, 6, 7],
    gueltig_ab: null,
    gueltig_bis: null,
    ...teil,
  });
  // Wednesday 13.01. 19:30–22:15 local
  const vorstellungen = [{ beginn: '2027-01-13T18:30:00Z', ende: '2027-01-13T21:15:00Z' }];

  it('from admission (60 minutes) to the end, before the fixed entry', () => {
    const p = plan({ eintraege: [eintrag(), sp()], vorstellungen });
    expect(aufloesen(p, at('2027-01-13T17:29:00Z'))).toMatchObject({ playlist_id: 'p1' });
    expect(aufloesen(p, at('2027-01-13T17:30:00Z'))).toMatchObject({ playlist_id: 'abend' });
    expect(aufloesen(p, at('2027-01-13T21:14:00Z'))).toMatchObject({ playlist_id: 'abend' });
    // 22:15 local: performance over, the fixed entry ends at 22:00 → fallback
    expect(aufloesen(p, at('2027-01-13T21:15:00Z')).art).toBe('rueckfall');
  });

  it('admission configurable; only on its days and within its validity', () => {
    const p = plan({ eintraege: [sp()], vorstellungen, einlass_minuten: 30 });
    expect(aufloesen(p, at('2027-01-13T17:45:00Z')).art).toBe('rueckfall');
    expect(aufloesen(p, at('2027-01-13T18:00:00Z')).art).toBe('playlist');
    const nurMontag = plan({ eintraege: [sp({ tage: [1] })], vorstellungen });
    expect(aufloesen(nurMontag, at('2027-01-13T19:00:00Z')).art).toBe('rueckfall');
    const abgelaufen = plan({ eintraege: [sp({ gueltig_bis: '2027-01-12' })], vorstellungen });
    expect(aufloesen(abgelaufen, at('2027-01-13T19:00:00Z')).art).toBe('rueckfall');
  });

  it('limited to venues (from 0.73.0): only their performances count', () => {
    const v = [{ ...vorstellungen[0]!, spielstaette: 'Spielstätte B' }];
    const nurA = plan({ eintraege: [sp({ spielstaetten: ['Spielstätte A'] })], vorstellungen: v });
    expect(aufloesen(nurA, at('2027-01-13T19:00:00Z')).art).toBe('rueckfall');
    const auchB = plan({
      eintraege: [sp({ spielstaetten: ['Spielstätte A', 'Spielstätte B'] })],
      vorstellungen: v,
    });
    expect(aufloesen(auchB, at('2027-01-13T19:00:00Z')).art).toBe('playlist');
    // empty list: none count; no list (older server): all count
    const leer = plan({ eintraege: [sp({ spielstaetten: [] })], vorstellungen: v });
    expect(aufloesen(leer, at('2027-01-13T19:00:00Z')).art).toBe('rueckfall');
    expect(
      aufloesen(plan({ eintraege: [sp()], vorstellungen: v }), at('2027-01-13T19:00:00Z')).art,
    ).toBe('playlist');
  });

  it('no performances: no playlist', () => {
    expect(aufloesen(plan({ eintraege: [sp()] }), at('2027-01-13T19:00:00Z')).art).toBe(
      'rueckfall',
    );
  });
});

describe('aufloesen – step 4 extended during performances', () => {
  // Late performance 20:00–23:00 local, shutdown from 22:00
  const vorstellungen = [{ beginn: '2027-01-13T19:00:00Z', ende: '2027-01-13T22:00:00Z' }];
  const abschaltzeit = { aus_ab: '22:00', an_um: '06:00', wochenende: false, verlaengern: true };

  it('stays on until 30 minutes after the end, then off', () => {
    const p = plan({ abschaltzeit, vorstellungen });
    // 23:29 local: still on (no entry → fallback instead of off)
    expect(aufloesen(p, at('2027-01-13T22:29:00Z'))).toMatchObject({ art: 'rueckfall' });
    expect(aufloesen(p, at('2027-01-13T22:30:00Z'))).toEqual({ art: 'aus', grund: 'abschaltzeit' });
  });

  it('limited to venues (from 0.73.0)', () => {
    const v = [{ ...vorstellungen[0]!, spielstaette: 'Spielstätte B' }];
    const nurA = plan({
      abschaltzeit: { ...abschaltzeit, spielstaetten: ['Spielstätte A'] },
      vorstellungen: v,
    });
    expect(aufloesen(nurA, at('2027-01-13T22:29:00Z')).art).toBe('aus');
    const b = plan({
      abschaltzeit: { ...abschaltzeit, spielstaetten: ['Spielstätte B'] },
      vorstellungen: v,
    });
    expect(aufloesen(b, at('2027-01-13T22:29:00Z')).art).toBe('rueckfall');
  });

  it('without the option off as usual', () => {
    const p = plan({ abschaltzeit: { ...abschaltzeit, verlaengern: false }, vorstellungen });
    expect(aufloesen(p, at('2027-01-13T21:30:00Z')).art).toBe('aus');
  });
});

describe('daylight saving time', () => {
  // 2027-03-28: 02:00 → 03:00 (CET → CEST). 2027-10-31: 03:00 → 02:00.
  it('keeps local times on the day clocks go forward', () => {
    const p = plan({
      abschaltzeit: { aus_ab: '22:00', an_um: '06:00', wochenende: false },
      eintraege: [eintrag({ von: '00:00', bis: '24:00' })],
    });
    expect(aufloesen(p, at('2027-03-28T03:59:00Z')).art).toBe('aus'); // 05:59 CEST
    expect(aufloesen(p, at('2027-03-28T04:00:00Z')).art).toBe('playlist'); // 06:00 CEST
    expect(aufloesen(p, at('2027-03-27T05:00:00Z')).art).toBe('playlist'); // 06:00 CET the day before
  });

  it('never activates a window inside the skipped hour', () => {
    const p = plan({ eintraege: [eintrag({ von: '02:00', bis: '03:00' })] });
    expect(aufloesen(p, at('2027-03-28T00:59:00Z')).art).toBe('rueckfall'); // 01:59 CET
    expect(aufloesen(p, at('2027-03-28T01:00:00Z')).art).toBe('rueckfall'); // 03:00 CEST
    expect(aufloesen(p, at('2027-03-27T01:30:00Z')).art).toBe('playlist'); // 02:30 the day before
  });

  it('activates a window in the repeated hour twice', () => {
    const p = plan({ eintraege: [eintrag({ von: '02:00', bis: '03:00' })] });
    expect(aufloesen(p, at('2027-10-31T00:30:00Z')).art).toBe('playlist'); // 02:30 CEST
    expect(aufloesen(p, at('2027-10-31T01:30:00Z')).art).toBe('playlist'); // 02:30 CET
    expect(aufloesen(p, at('2027-10-31T02:00:00Z')).art).toBe('rueckfall'); // 03:00 CET
  });
});

describe('ueberschneiden', () => {
  it('detects overlapping and touching windows', () => {
    const a = eintrag({ von: '07:00', bis: '12:00' });
    expect(ueberschneiden(a, eintrag({ von: '11:00', bis: '14:00' }))).toBe(true);
    expect(ueberschneiden(a, eintrag({ von: '12:00', bis: '14:00' }))).toBe(false);
  });

  it('only compares common weekdays', () => {
    const a = eintrag({ tage: [1, 2] });
    expect(ueberschneiden(a, eintrag({ tage: [3, 4] }))).toBe(false);
    expect(ueberschneiden(a, eintrag({ tage: [2] }))).toBe(true);
  });

  it('sees the part after midnight, also from Sunday into Monday', () => {
    const nacht = eintrag({ tage: [7], von: '22:00', bis: '02:00' });
    expect(ueberschneiden(nacht, eintrag({ tage: [1], von: '01:00', bis: '05:00' }))).toBe(true);
    expect(ueberschneiden(nacht, eintrag({ tage: [1], von: '02:00', bis: '05:00' }))).toBe(false);
  });

  it('ignores entries in separate validity periods', () => {
    const a = eintrag({ gueltig_bis: '2027-01-31' });
    expect(ueberschneiden(a, eintrag({ gueltig_ab: '2027-02-02' }))).toBe(false);
    expect(ueberschneiden(a, eintrag({ gueltig_ab: '2027-01-31' }))).toBe(true);
  });
});

describe('teilweiseInAbschaltzeit', () => {
  const abschaltzeit = { aus_ab: '22:00', an_um: '06:00', wochenende: false };

  it('warns when an entry reaches into the shutdown time', () => {
    expect(teilweiseInAbschaltzeit(eintrag({ von: '07:00', bis: '22:00' }), abschaltzeit)).toBe(
      false,
    );
    expect(teilweiseInAbschaltzeit(eintrag({ von: '05:00', bis: '09:00' }), abschaltzeit)).toBe(
      true,
    );
    expect(teilweiseInAbschaltzeit(eintrag({ von: '07:00', bis: '23:00' }), null)).toBe(false);
  });

  it('warns for weekend days when the weekend is off', () => {
    const wochenende = { ...abschaltzeit, wochenende: true };
    expect(teilweiseInAbschaltzeit(eintrag({ tage: [1, 2, 3, 4, 5] }), wochenende)).toBe(false);
    expect(teilweiseInAbschaltzeit(eintrag({ tage: [6] }), wochenende)).toBe(true);
  });
});

describe('format checks', () => {
  it('validates times and dates', () => {
    expect(istUhrzeit('07:30')).toBe(true);
    expect(istUhrzeit('24:00')).toBe(false);
    expect(istUhrzeit('7:30')).toBe(false);
    expect(minuten('24:00', true)).toBe(1440);
    expect(() => minuten('24:00')).toThrow();
    expect(istDatum('2028-02-29')).toBe(true);
    expect(istDatum('2027-02-29')).toBe(false);
  });
});
