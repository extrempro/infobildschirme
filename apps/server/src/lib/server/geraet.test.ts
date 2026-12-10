import { describe, expect, it } from 'vitest';
import { erneuerungsText, frisch, zertifikatStand } from './geraet.ts';

const TAG = 86_400_000;
const jetzt = new Date('2027-06-01T10:00:00Z');
const in_ = (tage: number) => new Date(jetzt.getTime() + tage * TAG);

describe('Gerät', () => {
  it('Stand des Zertifikats: Erneuerung ab 30, Warnung ab 14 Tagen, abgelaufen', () => {
    expect(zertifikatStand(null, jetzt)).toBeNull();
    expect(zertifikatStand(in_(40), jetzt)).toBe('ok');
    expect(zertifikatStand(in_(30), jetzt)).toBe('erneuerung');
    expect(zertifikatStand(in_(14), jetzt)).toBe('knapp');
    expect(zertifikatStand(in_(-1), jetzt)).toBe('abgelaufen');
  });

  it('frische Anmeldung: höchstens 15 Minuten', () => {
    expect(frisch(new Date(jetzt.getTime() - 14 * 60_000), jetzt)).toBe(true);
    expect(frisch(new Date(jetzt.getTime() - 16 * 60_000), jetzt)).toBe(false);
  });

  it('der signierte Text nennt Zweck, Zeit und Anfrage (wie im Agent)', () => {
    expect(erneuerungsText('2027-06-01T10:00:00Z', 'CSR')).toBe(
      'infobildschirme-erneuerung\n2027-06-01T10:00:00Z\nCSR',
    );
  });
});
