import { describe, expect, it } from 'vitest';
import {
  dauerText,
  erreichbarkeit,
  kurve,
  luecken,
  schoeneStriche,
  stundenWerte,
  tagesWerte,
  verfuegbarkeit,
  zeitStriche,
} from './verlauf.ts';

const t = (min: number) => new Date(Date.UTC(2027, 0, 13, 0, min));

describe('luecken', () => {
  it('findet Pausen über 12 Minuten und das Ende ohne Meldung', () => {
    const zeiten = [t(0), t(5), t(10), t(15), t(20)];
    expect(luecken(zeiten, t(25))).toEqual([]);
    expect(luecken(zeiten, t(40))).toEqual([{ von: t(20), bis: t(40) }]);
    expect(luecken([t(10), t(0), t(40)], t(41))).toEqual([{ von: t(10), bis: t(40) }]);
  });

  it('ohne Stichproben gibt es keine bekannte Lücke', () => {
    expect(luecken([], t(60))).toEqual([]);
  });
});

describe('kurve', () => {
  const opts = { breite: 300, hoehe: 80 };

  it('zeichnet Werte von links nach rechts und trennt die Linie an Lücken', () => {
    const k = kurve(
      [
        { zeit: t(0), wert: 40 },
        { zeit: t(5), wert: 50 },
        { zeit: t(60), wert: 45 },
        { zeit: t(65), wert: null },
      ],
      t(0),
      t(120),
      opts,
    );
    expect(k.pfade).toHaveLength(2);
    expect(k.pfade[0]).toMatch(/^M0 /);
    expect(k.pfade[1]).toMatch(/^M150 /);
    expect(k.min).toBe(40);
    expect(k.max).toBe(50);
    expect(k.letzter).toBe(45);
  });

  it('nimmt die Schwelle in den Bereich auf, damit die Linie sichtbar ist', () => {
    const k = kurve([{ zeit: t(0), wert: 40 }], t(0), t(60), { ...opts, schwelle: 70 });
    expect(k.oben).toBeGreaterThan(70);
    expect(k.schwelleY).toBeGreaterThan(0);
    expect(k.schwelleY).toBeLessThan(80);
    // Higher values are further up (smaller y).
    const y40 = Number(k.pfade[0]!.split(' ')[1]);
    expect(y40).toBeGreaterThan(k.schwelleY!);
  });

  it('ohne Werte: leere Kurve', () => {
    const k = kurve([], t(0), t(60), opts);
    expect(k.pfade).toEqual([]);
    expect(k.min).toBeNull();
    expect(k.letzter).toBeNull();
  });

  it('lässt Werte außerhalb des Zeitraums weg', () => {
    const k = kurve(
      [
        { zeit: t(-10), wert: 99 },
        { zeit: t(10), wert: 20 },
      ],
      t(0),
      t(60),
      opts,
    );
    expect(k.max).toBe(20);
  });
});

describe('dauerText', () => {
  it('schreibt Laufzeiten deutsch', () => {
    expect(dauerText(59)).toBe('0 Min.');
    expect(dauerText(4 * 60)).toBe('4 Min.');
    expect(dauerText(5 * 3600 + 12 * 60)).toBe('5 Std. 12 Min.');
    expect(dauerText(86400 + 3 * 3600)).toBe('1 Tag 3 Std.');
    expect(dauerText(2 * 86400)).toBe('2 Tage 0 Std.');
    expect(dauerText(null)).toBe('–');
    expect(dauerText(-1)).toBe('–');
  });
});

describe('stundenWerte', () => {
  // 11.12.2026, 11:18 in Berlin (UTC+1).
  const bis = new Date(Date.UTC(2026, 11, 11, 10, 18));
  const um = (tag: number, std: number, min: number) => new Date(Date.UTC(2026, 11, tag, std, min));

  it('trennt dieselbe Uhrzeit von gestern und heute', () => {
    const w = stundenWerte(
      [
        { zeit: um(10, 10, 30), wert: 40 },
        { zeit: um(10, 10, 40), wert: 50 },
        { zeit: um(11, 10, 5), wert: 60 },
      ],
      bis,
    );
    expect(w.map((x) => x.ab)).toEqual(['11:00', '10.12. 11:00']);
    expect(new Set(w.map((x) => x.stunde)).size).toBe(2);
    expect(w[1]).toMatchObject({ mittel: 45, max: 50 });
  });

  it('lässt Stichproben ohne Wert weg', () => {
    expect(stundenWerte([{ zeit: um(11, 9, 0), wert: null }], bis)).toEqual([]);
  });
});

describe('Verfügbarkeit', () => {
  const ab = new Date('2026-12-05T00:00:00Z');
  const bis = new Date('2026-12-05T10:00:00Z');
  // a sample every 5 minutes, except 2 hours without heartbeat (04:00–06:00)
  const zeiten: Date[] = [];
  for (let t = ab.getTime() + 300_000; t <= bis.getTime(); t += 300_000) {
    const h = new Date(t).getUTCHours();
    if (h >= 4 && h < 6) continue;
    zeiten.push(new Date(t));
  }
  it('zählt nur Lücken über 12 Minuten', () => {
    expect(verfuegbarkeit(zeiten, ab, bis)).toBeCloseTo(1 - 7_500_000 / 36_000_000, 3);
    expect(verfuegbarkeit([], ab, bis)).toBe(0);
    expect(verfuegbarkeit(zeiten, ab, new Date(ab.getTime() + 1_800_000))).toBeNull();
  });
  it('je Stunde, vor Beginn der Beobachtung leer', () => {
    const e = erreichbarkeit(zeiten, ab, bis, 3600_000, new Date('2026-12-05T01:00:00Z'));
    expect(e).toHaveLength(10);
    expect(e[0]!.anteil).toBeNull();
    expect(e[1]!.anteil).toBe(1);
    expect(e[4]!.anteil).toBe(0);
  });
  it('Werte je Tag', () => {
    const t = tagesWerte([
      { zeit: new Date('2026-12-04T12:00:00Z'), wert: 40 },
      { zeit: new Date('2026-12-05T12:00:00Z'), wert: 50 },
      { zeit: new Date('2026-12-05T13:00:00Z'), wert: 60 },
    ]);
    expect(t.map((x) => [x.ab, x.mittel, x.max])).toEqual([
      ['5.12.', 55, 60],
      ['4.12.', 40, 40],
    ]);
  });
});

describe('Achsen (0.79.0)', () => {
  it('runde Striche für die y-Achse', () => {
    expect(schoeneStriche(0, 100)).toEqual([0, 25, 50, 75, 100]);
    expect(schoeneStriche(41, 63)).toEqual([40, 50, 60, 70]);
    expect(schoeneStriche(-83, -52)).toEqual([-90, -80, -70, -60, -50]);
    expect(schoeneStriche(5, 5)).toEqual([5, 5]);
  });

  it('Werte ab 0: die Achse beginnt bei 0, nicht darunter (0.133.7)', () => {
    const k = kurve(
      [
        { zeit: new Date('2027-01-13T10:00:00Z'), wert: 0 },
        { zeit: new Date('2027-01-13T10:05:00Z'), wert: 3 },
      ],
      new Date('2027-01-13T09:00:00Z'),
      new Date('2027-01-13T11:00:00Z'),
      { breite: 100, hoehe: 100, schwelle: 12 },
    );
    expect(k.unten).toBe(0);
    expect(k.striche[0]!.wert).toBe(0);
    // negative readings (dBm) keep their margin below
    const s = kurve(
      [{ zeit: new Date('2027-01-13T10:00:00Z'), wert: -60 }],
      new Date('2027-01-13T09:00:00Z'),
      new Date('2027-01-13T11:00:00Z'),
      { breite: 100, hoehe: 100, schwelle: -80 },
    );
    expect(s.unten).toBeLessThan(-80);
  });

  it('feste Skala für Prozent', () => {
    const k = kurve(
      [
        { zeit: new Date('2027-01-13T10:00:00Z'), wert: 30 },
        { zeit: new Date('2027-01-13T10:05:00Z'), wert: 40 },
      ],
      new Date('2027-01-13T09:00:00Z'),
      new Date('2027-01-13T11:00:00Z'),
      { breite: 100, hoehe: 100, bereich: [0, 100] },
    );
    expect([k.unten, k.oben]).toEqual([0, 100]);
    expect(k.striche.map((s) => s.wert)).toEqual([0, 25, 50, 75, 100]);
    expect(k.punkte.map((p) => p.y)).toEqual([70, 60]);
  });

  it('Zeitachse: alle 6 Stunden bzw. jeden Tag in Berliner Zeit', () => {
    const bis = new Date('2027-01-13T13:00:00Z'); // 14:00 local
    const tag = zeitStriche(new Date(bis.getTime() - 24 * 3600_000), bis);
    expect(tag.map((s) => s.text)).toEqual(['18:00', '00:00', '06:00', '12:00']);
    expect(tag[0]!.anteil).toBeCloseTo(4 / 24);
    const woche = zeitStriche(new Date(bis.getTime() - 7 * 24 * 3600_000), bis);
    expect(woche).toHaveLength(7);
    expect(woche[0]!.text).toBe('Do. 7.');
  });
});
