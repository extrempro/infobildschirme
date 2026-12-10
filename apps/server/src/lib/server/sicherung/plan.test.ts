import { describe, expect, it } from 'vitest';
import {
  einstellungLesen,
  geplantFaellig,
  ordnerName,
  restoreTestFaellig,
  STANDARD,
  vollNoetig,
  zuLoeschen,
  type LaufInfo,
} from './plan.ts';

const lauf = (
  nummer: number,
  umfang: 'voll' | 'inkrementell',
  status: LaufInfo['status'] = 'ok',
): LaufInfo => ({
  id: `l${nummer}`,
  nummer,
  status,
  umfang,
});

describe('Plan der Sicherung', () => {
  it('täglich einmal ab der Uhrzeit (Ortszeit), auch nach einem Fehler nicht noch einmal', () => {
    // 10.12.2026: UTC+1
    const um = (iso: string) => new Date(iso);
    expect(geplantFaellig(um('2026-12-10T02:14:00Z'), '03:15', null)).toBe(false);
    expect(geplantFaellig(um('2026-12-10T02:15:00Z'), '03:15', null)).toBe(true);
    expect(geplantFaellig(um('2026-12-10T05:00:00Z'), '03:15', um('2026-12-10T02:15:00Z'))).toBe(
      false,
    );
    expect(geplantFaellig(um('2026-12-11T02:16:00Z'), '03:15', um('2026-12-10T02:15:00Z'))).toBe(
      true,
    );
    // summer time: 03:15 local = 01:15 UTC
    expect(geplantFaellig(um('2027-07-01T01:15:00Z'), '03:15', null)).toBe(true);
    expect(geplantFaellig(um('2027-07-01T01:14:00Z'), '03:15', null)).toBe(false);
  });

  it('Vollsicherung, wenn die behaltenen Läufe keine enthalten', () => {
    expect(vollNoetig([], 3)).toBe(true);
    expect(vollNoetig([lauf(1, 'voll'), lauf(2, 'inkrementell')], 3)).toBe(false);
    expect(vollNoetig([lauf(1, 'voll'), lauf(2, 'inkrementell'), lauf(3, 'inkrementell')], 3)).toBe(
      true,
    );
    expect(vollNoetig([lauf(1, 'voll'), lauf(2, 'inkrementell', 'fehler')], 3)).toBe(false);
  });

  it('löscht Altes, aber nie die Vollsicherung, auf der behaltene Läufe aufbauen', () => {
    const l = [
      lauf(1, 'voll'),
      lauf(2, 'inkrementell'),
      lauf(3, 'inkrementell', 'fehler'),
      lauf(4, 'inkrementell'),
      lauf(5, 'voll'),
      lauf(6, 'inkrementell'),
      lauf(7, 'inkrementell'),
    ];
    // keep 3 successful (7, 6, 5 – 5 is full): everything older goes
    expect(zuLoeschen(l, 3).map((x) => x.nummer)).toEqual([4, 3, 2, 1]);
    // keep 4 (7, 6, 5, 4 – 4 builds on full run 1): nothing before 1 goes, failed 3 stays
    expect(zuLoeschen(l, 4).map((x) => x.nummer)).toEqual([]);
    // few runs: only failed ones older than the oldest successful
    expect(
      zuLoeschen([lauf(1, 'voll', 'fehler'), lauf(2, 'voll')], 3).map((x) => x.nummer),
    ).toEqual([1]);
  });

  it('Ordnername, Einstellungen mit Vorgaben, Restore-Test fällig', () => {
    expect(ordnerName(new Date('2026-12-10T02:15:00Z'), 42)).toBe('20261210-031500-42');
    expect(einstellungLesen(undefined)).toEqual(STANDARD);
    expect(
      einstellungLesen({ uhrzeit: '25:00', aufbewahrung: 1, restoreTestAm: '2026-12-01' }),
    ).toEqual({
      ...STANDARD,
      restoreTestAm: '2026-12-01',
    });
    expect(restoreTestFaellig(null)).toBe(true);
    expect(restoreTestFaellig('2026-12-01', new Date('2027-01-15T00:00:00Z'))).toBe(false);
    expect(restoreTestFaellig('2026-08-01', new Date('2027-01-15T00:00:00Z'))).toBe(true);
  });
});
