import { describe, expect, it } from 'vitest';
import { aktionText, bedingung, detailsText, filterAus } from './protokoll.ts';

describe('Protokoll', () => {
  it('liest den Filter, Ungültiges fällt weg', () => {
    expect(
      filterAus(
        new URLSearchParams(
          'von=2026-12-01&bis=kaputt&bereich=ohne&modul=Bild schirme&ergebnis=fehler&suche=%20x%20',
        ),
      ),
    ).toEqual({
      von: '2026-12-01',
      bis: null,
      bereich: 'ohne',
      modul: null,
      ergebnis: 'fehler',
      suche: 'x',
    });
  });

  it('baut parametrisierte Bedingungen; Platzhalter in der Suche sind Text', () => {
    const b = bedingung({
      von: '2026-12-01',
      bis: '2026-12-10',
      bereich: null,
      modul: 'bildschirme',
      ergebnis: null,
      suche: '50%_',
    });
    expect(b.werte).toEqual(['2026-12-01', '2026-12-10', 'bildschirme', '%50\\%\\_%']);
    expect(b.sql).toContain("($2::date + 1)::timestamp AT TIME ZONE 'Europe/Berlin'");
    expect(b.sql).not.toContain('50%');
    expect(
      bedingung({ von: null, bis: null, bereich: 'ohne', modul: null, ergebnis: null, suche: null })
        .sql,
    ).toBe('WHERE a.bereich_id IS NULL');
  });

  it('Aktion und Details lesbar', () => {
    expect(aktionText('bildschirme', 'befehl_gesendet')).toBe('bildschirme · befehl gesendet');
    expect(detailsText({ art: 'neu_laden', anzahl: 3, liste: [1] })).toEqual([
      'art: neu_laden',
      'anzahl: 3',
      'liste: [1]',
    ]);
    expect(detailsText(null)).toEqual([]);
  });
});
