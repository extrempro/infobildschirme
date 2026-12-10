import { inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { spalte, xlsx, xmlText, zip } from './xlsx.ts';

/** Reads the files of a zip archive via the central directory. */
function entpacken(buf: Buffer): Map<string, string> {
  const ende = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const anzahl = buf.readUInt16LE(ende + 10);
  let p = buf.readUInt32LE(ende + 16);
  const dateien = new Map<string, string>();
  for (let i = 0; i < anzahl; i++) {
    expect(buf.readUInt32LE(p)).toBe(0x02014b50);
    const groesse = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const offset = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    const lokalName = buf.readUInt16LE(offset + 26);
    const start = offset + 30 + lokalName;
    dateien.set(name, inflateRawSync(buf.subarray(start, start + groesse)).toString('utf8'));
    p += 46 + nameLen;
  }
  return dateien;
}

describe('xlsx', () => {
  it('schreibt Kopfzeile fett, Texte als Inline-Text und Zahlen als Zahl', () => {
    const datei = xlsx(
      'Flotte',
      ['Player', 'Temperatur'],
      [
        ['Foyer <A> & B', 48.5],
        ['=HYPERLINK("x")', null],
      ],
    );
    const d = entpacken(datei);
    expect([...d.keys()]).toContain('[Content_Types].xml');
    const blatt = d.get('xl/worksheets/sheet1.xml')!;
    expect(blatt).toContain('<c r="A1" s="1" t="inlineStr"><is><t xml:space="preserve">Player</t>');
    expect(blatt).toContain('Foyer &lt;A&gt; &amp; B');
    expect(blatt).toContain('<c r="B2"><v>48.5</v></c>');
    // Never a formula
    expect(blatt).not.toContain('<f>');
    expect(blatt).toContain('=HYPERLINK(&quot;x&quot;)');
    expect(d.get('xl/workbook.xml')).toContain('name="Flotte"');
  });

  it('kürzt unzulässige Blattnamen', () => {
    const d = entpacken(xlsx('a/b:c'.padEnd(40, 'x'), ['A'], []));
    expect(d.get('xl/workbook.xml')).toMatch(/name="a b cx{26}"/);
  });
});

describe('Hilfen', () => {
  it('Spaltenbuchstaben', () => {
    expect([0, 25, 26, 27, 701, 702].map(spalte)).toEqual(['A', 'Z', 'AA', 'AB', 'ZZ', 'AAA']);
  });
  it('entfernt Steuerzeichen', () => {
    expect(xmlText('a\u0001b\tc')).toBe('ab\tc');
  });
  it('zip mit Umlauten im Namen', () => {
    const d = entpacken(zip([['ä.txt', Buffer.from('hallo')]]));
    expect(d.get('ä.txt')).toBe('hallo');
  });
});
