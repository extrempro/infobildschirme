import { describe, expect, it } from 'vitest';
import { einladungsStatus, type EinladungsZeile } from './verwaltung.ts';

const basis: EinladungsZeile = {
  id: 'e',
  benutzer_id: 'b',
  art: 'neu',
  anzeigename: '[Name]',
  email: 'person@example.com',
  erstellt_am: new Date('2026-12-01T10:00:00Z'),
  laeuft_ab: new Date('2026-12-08T10:00:00Z'),
  angenommen_am: null,
  widerrufen_am: null,
};

describe('einladungsStatus', () => {
  const jetzt = new Date('2026-12-05T10:00:00Z');
  it('offen, angenommen, widerrufen, abgelaufen', () => {
    expect(einladungsStatus(basis, jetzt)).toBe('offen');
    expect(einladungsStatus({ ...basis, angenommen_am: jetzt }, jetzt)).toBe('angenommen');
    expect(einladungsStatus({ ...basis, widerrufen_am: jetzt }, jetzt)).toBe('widerrufen');
    expect(einladungsStatus(basis, new Date('2026-12-09T00:00:00Z'))).toBe('abgelaufen');
  });
});
