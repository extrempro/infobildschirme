import { describe, expect, it } from 'vitest';
import { einblendungAusTerminen, endeGrund, letzterTag, ortsTag } from './kampagnen-text.ts';

const t = (
  beginn: string,
  terminart: string | null = null,
  kartenstatus: 'Ausverkauft' | 'Restkarten' | null = null,
) => ({
  beginn,
  terminart,
  kartenstatus,
});
const jetzt = new Date('2027-01-13T10:00:00+01:00');

describe('einblendungAusTerminen', () => {
  it('nennt die nächste Vorstellung mit Wochentag, Datum und Uhrzeit', () => {
    expect(
      einblendungAusTerminen(
        [t('2027-01-16T19:30:00+01:00'), t('2027-01-20T19:00:00+01:00')],
        jetzt,
        false,
      ),
    ).toBe('Nächste Vorstellung Sa 16.1. · 19:30');
  });
  it('nennt besondere Terminarten und den Kartenstatus', () => {
    expect(
      einblendungAusTerminen(
        [t('2027-01-23T18:00:00+01:00', 'Premiere', 'Restkarten'), t('2027-01-30T18:00:00+01:00')],
        jetzt,
        true,
      ),
    ).toBe('Premiere Sa 23.1. · 18:00 · Restkarten');
    expect(
      einblendungAusTerminen(
        [t('2027-01-23T18:00:00+01:00', 'Vorstellung', 'Restkarten')],
        jetzt,
        false,
      ),
    ).toBe('Nächste Vorstellung Sa 23.1. · 18:00');
  });
  it('„Heute“ und „Heute zum letzten Mal“', () => {
    expect(
      einblendungAusTerminen(
        [t('2027-01-13T19:00:00+01:00'), t('2027-01-14T19:00:00+01:00')],
        jetzt,
        false,
      ),
    ).toBe('Heute · 19:00');
    expect(
      einblendungAusTerminen([t('2027-01-13T19:00:00+01:00', null, 'Ausverkauft')], jetzt, true),
    ).toBe('Heute zum letzten Mal · 19:00 · Ausverkauft');
  });
  it('ohne Termine nichts, zu lang gekürzt', () => {
    expect(einblendungAusTerminen([], jetzt, true)).toBeNull();
    const lang = einblendungAusTerminen(
      [t('2027-01-23T18:00:00+01:00', `Wiederaufnahme ${'x'.repeat(60)}`)],
      jetzt,
      false,
    )!;
    expect(lang.length).toBe(60);
    expect(lang.endsWith('…')).toBe(true);
  });
  it('rechnet in Ortszeit (Sommerzeit)', () => {
    expect(einblendungAusTerminen([t('2027-07-01T21:30:00Z')], jetzt, false)).toBe(
      'Nächste Vorstellung Do 1.7. · 23:30',
    );
    expect(ortsTag(new Date('2027-07-01T22:30:00Z'))).toBe('2027-07-02');
  });
});

describe('letzterTag und endeGrund', () => {
  it('nimmt den frühesten Tag', () => {
    expect(letzterTag(null, '2027-03-01', '2027-02-01')).toBe('2027-02-01');
    expect(endeGrund(null, '2027-03-01', '2027-02-01')).toBe('rechte');
    expect(letzterTag(null, '2027-03-01', '2027-04-01')).toBe('2027-03-01');
    expect(endeGrund(null, '2027-03-01', '2027-04-01')).toBe('vorstellung');
    expect(letzterTag('2027-02-15', '2027-03-01', '2027-04-01')).toBe('2027-02-15');
    expect(endeGrund('2027-02-15', '2027-03-01', '2027-04-01')).toBe('ende');
  });
  it('eigenes Ende nach der letzten Vorstellung endet trotzdem mit ihr', () => {
    expect(letzterTag('2027-05-01', '2027-03-01', null)).toBe('2027-03-01');
    expect(endeGrund('2027-05-01', '2027-03-01', null)).toBe('vorstellung');
  });
  it('offen ohne Angaben, bei Gleichstand das eigene Ende', () => {
    expect(letzterTag(null, null, null)).toBeNull();
    expect(endeGrund(null, null, null)).toBeNull();
    expect(endeGrund('2027-03-01', '2027-03-01', '2027-03-01')).toBe('ende');
  });
});
