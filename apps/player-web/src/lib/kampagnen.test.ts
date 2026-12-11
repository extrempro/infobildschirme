import type { Manifest, ManifestKampagne } from '@infobildschirme/manifest';
import { describe, expect, it } from 'vitest';
import { kampagnenDaten, leisteFuer } from './kampagnen.ts';

const K = '00000000-0000-4000-8000-000000000501';
const um = (uhrzeit: string, tag = '2027-01-13') => new Date(`${tag}T${uhrzeit}:00+01:00`);
const kampagne = (k: Partial<ManifestKampagne> = {}): ManifestKampagne => ({
  id: K,
  ab: um('00:00').toISOString(),
  von: '2027-01-13',
  bis: null,
  tageszeit: 'ganztags',
  inhalt: { art: 'video', datei: 'a'.repeat(64) },
  einblendung: { art: 'termine', kartenstatus: false },
  termine: [
    { beginn: um('19:00').toISOString(), terminart: null, kartenstatus: 'Ausverkauft' },
    { beginn: um('19:00', '2027-01-23').toISOString(), terminart: 'Premiere', kartenstatus: null },
  ],
  ...k,
});
const folie = {
  id: '00000000-0000-4000-8000-000000000502',
  art: 'kampagne' as const,
  kampagne: K,
  dauer_ms: 10_000,
};
const manifest = (k: ManifestKampagne) =>
  ({ bildschirm: { zeitzone: 'Europe/Berlin' }, kampagnen: [k] }) as unknown as Manifest;

describe('leisteFuer', () => {
  it('aus den kommenden Terminen', () => {
    expect(leisteFuer(kampagne(), um('10:00'))).toBe('Heute · 19:00');
    expect(leisteFuer(kampagne(), um('19:30'))).toBe('Premiere Sa 23.1. · 19:00');
    expect(
      leisteFuer(kampagne({ einblendung: { art: 'termine', kartenstatus: true } }), um('10:00')),
    ).toBe('Heute · 19:00 · Ausverkauft');
  });
  it('eigener Text oder keine', () => {
    expect(
      leisteFuer(kampagne({ einblendung: { art: 'text', text: 'Tickets' } }), um('10:00')),
    ).toBe('Tickets');
    expect(leisteFuer(kampagne({ einblendung: null }), um('10:00'))).toBeNull();
    expect(leisteFuer(kampagne({ termine: [] }), um('10:00'))).toBeNull();
  });
});

describe('kampagnenDaten', () => {
  it('Datei und Leiste, solange die Kampagne läuft', () => {
    expect(kampagnenDaten(manifest(kampagne()), folie, um('10:00'))).toEqual({
      art: 'video',
      url: `medien/${'a'.repeat(64)}`,
      leiste: 'Heute · 19:00',
    });
    expect(
      kampagnenDaten(manifest(kampagne({ tageszeit: 'ab16' })), folie, um('10:00')),
    ).toBeNull();
    expect(
      kampagnenDaten(manifest(kampagne({ bis: '2027-01-12' })), folie, um('10:00')),
    ).toBeNull();
  });
  it('unbekannte Kampagne: nichts', () => {
    expect(
      kampagnenDaten(manifest(kampagne()), { ...folie, kampagne: folie.id }, um('10:00')),
    ).toBeNull();
  });
});
