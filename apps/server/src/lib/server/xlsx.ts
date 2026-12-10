// Minimal Excel writer (spec 13: exports as Excel). One sheet, a bold header row, text and
// number cells. Text is written as inline strings, so a value starting with „=“ stays text
// and never becomes a formula. Zip by hand with node:zlib (no dependency, see
// docs/entscheidungen.md).
import { crc32, deflateRawSync } from 'node:zlib';

export type Zelle = string | number | null | undefined;

const XML_KOPF = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

/** Escapes text for XML and drops characters XML 1.0 does not allow. */
export function xmlText(s: string): string {
  return (
    s
      // eslint-disable-next-line no-control-regex -- removing exactly these characters
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
  );
}

/** Column letters: 0 → A, 25 → Z, 26 → AA. */
export function spalte(i: number): string {
  let n = i + 1;
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function zelle(wert: Zelle, ref: string, stil: number): string {
  const s = stil ? ` s="${stil}"` : '';
  if (wert === null || wert === undefined || wert === '') return '';
  if (typeof wert === 'number' && Number.isFinite(wert)) {
    return `<c r="${ref}"${s}><v>${wert}</v></c>`;
  }
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${xmlText(String(wert))}</t></is></c>`;
}

function blatt(kopf: readonly string[], zeilen: readonly (readonly Zelle[])[]): string {
  const alle = [kopf, ...zeilen];
  const rows = alle
    .map((z, r) => {
      const zellen = z.map((w, i) => zelle(w, `${spalte(i)}${r + 1}`, r === 0 ? 1 : 0)).join('');
      return `<row r="${r + 1}">${zellen}</row>`;
    })
    .join('');
  const breiten = kopf
    .map((k, i) => {
      const laengste = Math.max(k.length, ...zeilen.map((z) => String(z[i] ?? '').length));
      return `<col min="${i + 1}" max="${i + 1}" width="${Math.min(Math.max(laengste + 2, 8), 60)}" customWidth="1"/>`;
    })
    .join('');
  return (
    XML_KOPF +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    (breiten ? `<cols>${breiten}</cols>` : '') +
    `<sheetData>${rows}</sheetData></worksheet>`
  );
}

/** Builds an .xlsx file with one sheet. */
export function xlsx(
  blattName: string,
  kopf: readonly string[],
  zeilen: readonly (readonly Zelle[])[],
): Buffer {
  // Sheet names: at most 31 characters, none of []:*?/\
  const name = xmlText(blattName.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31) || 'Tabelle1');
  const dateien: [string, string][] = [
    [
      '[Content_Types].xml',
      XML_KOPF +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        '</Types>',
    ],
    [
      '_rels/.rels',
      XML_KOPF +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>',
    ],
    [
      'xl/workbook.xml',
      XML_KOPF +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        `<sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ],
    [
      'xl/_rels/workbook.xml.rels',
      XML_KOPF +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
        '</Relationships>',
    ],
    [
      'xl/styles.xml',
      XML_KOPF +
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
        '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
        '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
        '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>' +
        '</styleSheet>',
    ],
    ['xl/worksheets/sheet1.xml', blatt(kopf, zeilen)],
  ];
  return zip(dateien.map(([n, t]) => [n, Buffer.from(t, 'utf8')]));
}

/** Zip archive (deflate) of the given files; fixed time stamp 1.1.1980. */
export function zip(dateien: readonly [string, Buffer][]): Buffer {
  const teile: Buffer[] = [];
  const verzeichnis: Buffer[] = [];
  let offset = 0;
  for (const [name, daten] of dateien) {
    const n = Buffer.from(name, 'utf8');
    const gepackt = deflateRawSync(daten);
    const pruef = crc32(daten);
    const lokal = Buffer.alloc(30);
    lokal.writeUInt32LE(0x04034b50, 0);
    lokal.writeUInt16LE(20, 4);
    lokal.writeUInt16LE(0x0800, 6); // UTF-8 names
    lokal.writeUInt16LE(8, 8); // deflate
    lokal.writeUInt16LE(0, 10);
    lokal.writeUInt16LE(0x21, 12); // 1.1.1980
    lokal.writeUInt32LE(pruef, 14);
    lokal.writeUInt32LE(gepackt.length, 18);
    lokal.writeUInt32LE(daten.length, 22);
    lokal.writeUInt16LE(n.length, 26);
    lokal.writeUInt16LE(0, 28);
    teile.push(lokal, n, gepackt);

    const z = Buffer.alloc(46);
    z.writeUInt32LE(0x02014b50, 0);
    z.writeUInt16LE(20, 4);
    z.writeUInt16LE(20, 6);
    z.writeUInt16LE(0x0800, 8);
    z.writeUInt16LE(8, 10);
    z.writeUInt16LE(0, 12);
    z.writeUInt16LE(0x21, 14);
    z.writeUInt32LE(pruef, 16);
    z.writeUInt32LE(gepackt.length, 20);
    z.writeUInt32LE(daten.length, 24);
    z.writeUInt16LE(n.length, 28);
    z.writeUInt32LE(offset, 42);
    verzeichnis.push(z, n);
    offset += 30 + n.length + gepackt.length;
  }
  const vz = Buffer.concat(verzeichnis);
  const ende = Buffer.alloc(22);
  ende.writeUInt32LE(0x06054b50, 0);
  ende.writeUInt16LE(dateien.length, 8);
  ende.writeUInt16LE(dateien.length, 10);
  ende.writeUInt32LE(vz.length, 12);
  ende.writeUInt32LE(offset, 16);
  return Buffer.concat([...teile, vz, ende]);
}
