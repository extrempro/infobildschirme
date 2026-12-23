import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterAll, describe, expect, it } from 'vitest';
import { agentPaketPruefen, paketLesen, updateName } from './agent-paket.ts';
import { PaketFehler } from './paket.ts';

const ordner: string[] = [];
const tmp = () => {
  const o = mkdtempSync(join(tmpdir(), 'agent-'));
  ordner.push(o);
  return o;
};
afterAll(() => ordner.forEach((o) => rmSync(o, { recursive: true, force: true })));

const GUT = { 'infobildschirme-agent': 'programm', 'player/index.html': '<!doctype html>' };

function tar(dateien: Record<string, string>, danach?: (o: string) => void): Buffer {
  const o = tmp();
  for (const [name, text] of Object.entries(dateien)) {
    mkdirSync(dirname(join(o, name)), { recursive: true });
    writeFileSync(join(o, name), text);
  }
  danach?.(o);
  return execFileSync('sh', ['-c', 'tar --format=ustar -C "$1" -cf - $(ls "$1")', 'sh', o]);
}

function paket(archiv = gzipSync(tar(GUT)), over: Record<string, unknown> = {}): string {
  const o = tmp();
  writeFileSync(join(o, 'agent.tar.gz'), archiv);
  writeFileSync(
    join(o, 'inhalt.json'),
    JSON.stringify({
      art: 'infobildschirme-agent-update',
      version: '0.136.0',
      basis: 1,
      paket: {
        datei: 'agent.tar.gz',
        sha256: createHash('sha256').update(archiv).digest('hex'),
        groesse: archiv.length,
      },
      ...over,
    }),
  );
  return o;
}

describe('Agent-Paket', () => {
  it('prüft Prüfsumme und Archiv und liefert den Text zum Signieren', async () => {
    const p = await paketLesen(paket());
    expect(p).toMatchObject({ art: 'agent', version: '0.136.0', secureBoot: null });
    expect(p.dateien.map((d) => d.name)).toEqual(['agent.tar.gz']);
    // field order as the agent expects it, nothing added
    expect(Object.keys(JSON.parse(p.text))).toEqual(['art', 'version', 'basis', 'paket']);
    expect(updateName('agent', '1.2.3')).toBe('Agent-Update 1.2.3');
    expect(updateName('image', '1.2.3')).toBe('Update 1.2.3');
  });

  const falsch: [string, () => string, RegExp][] = [
    ['Version „..“', () => paket(undefined, { version: '..' }), /Version \S+ geht nicht/],
    ['ohne Basis', () => paket(undefined, { basis: 0 }), /basis ist ungültig/],
    ['zusätzliches Feld', () => paket(undefined, { befehl: 'x' }), /ungültig/],
    [
      'Archiv verändert',
      () => {
        const o = paket();
        writeFileSync(join(o, 'agent.tar.gz'), gzipSync(tar({ ...GUT, 'player/x': 'y' })));
        return o;
      },
      /Prüfsumme|Bytes|größer/,
    ],
    ['kein gzip', () => paket(Buffer.from('kein gzip')), /entpacken/],
    ['abgeschnitten', () => paket(gzipSync(tar(GUT).subarray(0, 1024))), /unvollständig/],
    [
      'ohne Startseite',
      () => paket(gzipSync(tar({ 'infobildschirme-agent': 'x', 'player/a.js': '' }))),
      /player\/index\.html.*fehlt/,
    ],
    [
      'fremde Datei',
      () => paket(gzipSync(tar({ ...GUT, 'etc/passwd': 'x' }))),
      /unerwarteter Eintrag „etc\/passwd“/,
    ],
    [
      'Verweis',
      () =>
        paket(gzipSync(tar(GUT, (o) => symlinkSync('/etc/shadow', join(o, 'player', 'verweis'))))),
      /unerwarteter Eintrag „player\/verweis“/,
    ],
    [
      'Pfad nach oben',
      () => {
        const roh = tar({ ...GUT, 'player/ab/x': '1' });
        // „player/ab/x“ → „player/../x“ with a new header checksum
        const pos = roh.indexOf('player/ab/x');
        roh.write('player/../x', pos);
        roh.write('        ', pos + 148);
        const summe = roh.subarray(pos, pos + 512).reduce((s, b) => s + b, 0);
        roh.write(`${summe.toString(8).padStart(6, '0')}\0 `, pos + 148);
        return paket(gzipSync(roh));
      },
      /unerwarteter Eintrag „player\/\.\.\/x“/,
    ],
    [
      'Datei eines Images',
      () => {
        const o = paket();
        writeFileSync(join(o, 'kernel.efi'), 'x');
        return o;
      },
      /kernel\.efi.*gehört nicht in dieses Paket/,
    ],
  ];
  for (const [name, bauen, meldung] of falsch) {
    it(`lehnt ab: ${name}`, async () => {
      const f = await paketLesen(bauen()).catch((e: unknown) => e);
      expect(f).toBeInstanceOf(PaketFehler);
      expect((f as Error).message).toMatch(meldung);
    });
  }

  it('lehnt ein Archiv ab, das entpackt viel zu groß wird', async () => {
    // header of a 600 MB file; the content is not needed to see that
    const roh = tar(GUT);
    const pos = roh.indexOf('player/index.html');
    roh.write((600 * 1024 ** 2).toString(8).padStart(11, '0'), pos + 124);
    roh.write('        ', pos + 148);
    const summe = roh.subarray(pos, pos + 512).reduce((s, b) => s + b, 0);
    roh.write(`${summe.toString(8).padStart(6, '0')}\0 `, pos + 148);
    await expect(agentPaketPruefen(paket(gzipSync(roh)))).rejects.toThrow(/entpackt zu groß/);
  });
});
