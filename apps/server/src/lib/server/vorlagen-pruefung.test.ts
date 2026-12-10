import { describe, expect, it } from 'vitest';
import { vorlagenHinweise, type VorlagenZeile } from './vorlagen-pruefung.ts';

const zeile = (teil: Partial<VorlagenZeile> = {}): VorlagenZeile => ({
  playlist_id: 'p1',
  playlist: 'Foyer',
  folie_id: 'f1',
  vorlage: 'fokus',
  leer: 'ueberspringen',
  produktion: 'Produktion X',
  gruppe_id: 'g1',
  gruppe: 'Gruppe A',
  anzeigegruppen: 1,
  termine: 0,
  ...teil,
});

describe('vorlagenHinweise', () => {
  it('Fokus ohne passende Termine: übersprungen', () => {
    expect(vorlagenHinweise([zeile()])).toEqual([
      {
        playlist_id: 'p1',
        folie_id: 'f1',
        gruppe_id: 'g1',
        schwere: 'warnung',
        text: '„Produktion im Fokus: Produktion X“ (in „Foyer“) wird in der Gruppe „Gruppe A“ übersprungen: keine Termine in den nächsten 30 Tagen für ihre Anzeigegruppen. Die IT prüft die Anzeigegruppen unter „Bildschirme → Gruppen“.',
      },
    ]);
  });

  it('Fokus mit „zeigen“: nur Hinweis', () => {
    const [h] = vorlagenHinweise([zeile({ leer: 'zeigen' })]);
    expect(h!.schwere).toBe('info');
    expect(h!.text).toContain('erscheint in der Gruppe „Gruppe A“ ohne Termine');
  });

  it('mit Terminen, fehlender Produktion oder „Heute“: nichts', () => {
    expect(
      vorlagenHinweise([
        zeile({ termine: 2 }),
        zeile({ produktion: null }),
        zeile({ vorlage: 'heute', leer: 'hinweis' }),
      ]),
    ).toEqual([]);
  });

  it('Gruppe ohne Anzeigegruppen: ein Hinweis je Gruppe und Playlist', () => {
    const h = vorlagenHinweise([
      zeile({ anzeigegruppen: 0 }),
      zeile({ anzeigegruppen: 0, folie_id: 'f2', vorlage: 'heute' }),
      zeile({ anzeigegruppen: 0, gruppe_id: 'g2', gruppe: 'Gruppe B' }),
    ]);
    expect(h.map((x) => [x.gruppe_id, x.folie_id, x.schwere])).toEqual([
      ['g1', null, 'warnung'],
      ['g2', null, 'warnung'],
    ]);
    expect(h[0]!.text).toContain('Die Gruppe „Gruppe A“ zeigt keine Anzeigegruppe');
  });
});
