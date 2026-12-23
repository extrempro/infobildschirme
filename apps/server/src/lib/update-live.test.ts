import { describe, expect, it } from 'vitest';
import {
  fortschrittText,
  groesseText,
  prozent,
  rate,
  restText,
  istAgentPaket,
  schritte,
  versionAusName,
} from './update-live.ts';

describe('Updates live', () => {
  it('Version aus dem Dateinamen', () => {
    expect(versionAusName('infobildschirme-update_0.40.0.tar')).toBe('0.40.0');
    expect(versionAusName('infobildschirme-update_0.41.0-rc1.tar')).toBe('0.41.0-rc1');
    expect(versionAusName('update.tar')).toBeNull();
    expect(versionAusName('infobildschirme-agent_0.136.0.tar')).toBe('0.136.0');
    expect(istAgentPaket('infobildschirme-agent_0.136.0.tar')).toBe(true);
    expect(istAgentPaket('infobildschirme-update_0.136.0.tar')).toBe(false);
  });
  it('Größen, Restzeit, Fortschritt', () => {
    expect(groesseText(850 * 1_048_576)).toBe('850 MB');
    expect(groesseText(1.8 * 1024 * 1_048_576)).toBe('1,8 GB');
    expect(restText(15)).toBe('noch etwa 15 s');
    expect(restText(240)).toBe('noch etwa 4 min');
    expect(restText(4200)).toBe('noch etwa 1 h 10 min');
    const gb = 1024 * 1_048_576;
    expect(fortschrittText(1.2 * gb, 1.8 * gb, 45 * 1_048_576)).toBe(
      '1,2 GB von 1,8 GB · 45 MB/s · noch etwa 14 s',
    );
    expect(fortschrittText(100 * 1_048_576, 200 * 1_048_576, 2.5 * 1_048_576)).toBe(
      '100 MB von 200 MB · 2,5 MB/s · noch etwa 40 s',
    );
    expect(fortschrittText(10, 100, null)).toBe('0 MB von 0 MB');
    expect(prozent(999, 1000)).toBe(99);
    expect(prozent(1000, 1000)).toBe(100);
    expect(prozent(5, 0)).toBe(0);
  });
  it('Geschwindigkeit aus zwei Meldungen', () => {
    expect(rate(undefined, { bytes: 10, zeit: 1000 })).toBeNull();
    expect(rate({ bytes: 0, zeit: 0 }, { bytes: 10_000, zeit: 2000 })).toBe(5000);
    expect(rate({ bytes: 100, zeit: 0 }, { bytes: 50, zeit: 1000 })).toBeNull();
  });
  it('Schritte je Zustand', () => {
    expect(schritte('laedt').map((s) => s.stand)).toEqual([
      'erledigt',
      'aktiv',
      'offen',
      'offen',
      'offen',
    ]);
    expect(schritte('aktuell').every((s) => s.stand === 'erledigt')).toBe(true);
    expect(schritte('zurueckgesetzt')[3]).toEqual({ text: 'Zurückgesetzt', stand: 'fehler' });
    expect(schritte('fehler')[1]).toEqual({ text: 'Fehler', stand: 'fehler' });
    // only the agent restarts
    expect(schritte('einspielen', 'agent')[3]).toEqual({ text: 'Spielt ein', stand: 'aktiv' });
    expect(schritte(null).every((s) => s.stand === 'offen')).toBe(true);
  });
});
