import { describe, expect, it } from 'vitest';
import { bloecke, HandbuchFehler, suchen, thema, zeile } from './text.ts';

describe('zeile', () => {
  it('fett, eigene Seiten und Themen als Links', () => {
    expect(zeile('Wähle **Speichern** unter [Medien](/inhalte/medien).')).toEqual([
      { art: 'text', text: 'Wähle ' },
      { art: 'fett', text: 'Speichern' },
      { art: 'text', text: ' unter ' },
      { art: 'link', text: 'Medien', href: '/inhalte/medien' },
      { art: 'text', text: '.' },
    ]);
    expect(zeile('[Sonder](thema:zeitplan.eintraege)')).toEqual([
      { art: 'link', text: 'Sonder', href: '/handbuch/zeitplan.eintraege' },
    ]);
  });
  it('lehnt fremde Adressen ab', () => {
    for (const href of ['https://example.com', '//example.com', 'javascript:alert(1)', 'thema:x'])
      expect(() => zeile(`[x](${href})`)).toThrow(HandbuchFehler);
  });
  it('lässt HTML als Text stehen', () => {
    expect(zeile('a <b>c</b>')).toEqual([{ art: 'text', text: 'a <b>c</b>' }]);
  });
});

describe('bloecke', () => {
  it('Titel, Schritte, Liste, Gut zu wissen, Absätze', () => {
    const b = bloecke(
      'Erster\nSatz.\n\n## So geht’s\n1. Eins\n2. Zwei\n- A\n- B\n> Achtung\n\nEnde',
    );
    expect(b.map((x) => x.art)).toEqual(['absatz', 'titel', 'schritte', 'liste', 'gut', 'absatz']);
    expect(b[0]).toEqual({ art: 'absatz', inhalt: [{ art: 'text', text: 'Erster Satz.' }] });
    expect(b[2]).toMatchObject({ punkte: [[{ text: 'Eins' }], [{ text: 'Zwei' }]] });
  });
  it('kein HTML-Block und keine anderen Überschriften', () => {
    expect(() => bloecke('<script>x</script>')).toThrow(HandbuchFehler);
    expect(() => bloecke('# Titel')).toThrow(HandbuchFehler);
  });
});

describe('thema', () => {
  const datei = `---
id: zeitplan.test
titel: Test
kurz: Ein Satz.
gruppe: Zeitpläne
seite: /zeitplaene | Zeitpläne öffnen
---
Text **fett**.`;
  it('liest Kopf und Text', () => {
    const t = thema(datei, 'redaktion');
    expect(t).toMatchObject({
      id: 'zeitplan.test',
      titel: 'Test',
      gruppe: 'Zeitpläne',
      rolle: 'redaktion',
      seite: { href: '/zeitplaene', text: 'Zeitpläne öffnen' },
    });
    expect(t.volltext).toContain('fett');
  });
  it('prüft Kopf, Kennung und Seite', () => {
    expect(() => thema('Text', 'redaktion')).toThrow(/Kopf/);
    expect(() => thema(datei.replace('zeitplan.test', 'X'), 'redaktion')).toThrow(/Kennung/);
    expect(() => thema(datei.replace('/zeitplaene |', 'https://x |'), 'redaktion')).toThrow(
      /Seite/,
    );
  });
});

describe('suchen', () => {
  it('alle Wörter, ohne Groß/klein', () => {
    const l = [{ volltext: 'Abschaltzeit Bildschirme aus' }, { volltext: 'Medien hochladen' }];
    expect(suchen(l, 'bildschirme AUS')).toEqual([l[0]]);
    expect(suchen(l, '  ')).toEqual([]);
  });
});

describe('Code und Tabellen (0.109.0)', () => {
  it('`…` wird Code, auch neben Fett und Link', () => {
    expect(zeile('Taste `Strg+Alt+F9`, dann **root**')).toEqual([
      { art: 'text', text: 'Taste ' },
      { art: 'code', text: 'Strg+Alt+F9' },
      { art: 'text', text: ', dann ' },
      { art: 'fett', text: 'root' },
    ]);
  });
  it('Tabellen sind nicht erlaubt', () => {
    expect(() => bloecke('| a | b |\n|---|---|')).toThrow(HandbuchFehler);
  });
});
