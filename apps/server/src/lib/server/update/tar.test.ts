import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PaketFehler } from './paket.ts';
import { tarAuspacken } from './tar.ts';

const ordner: string[] = [];
const neu = () => {
  const o = mkdtempSync(join(tmpdir(), 'tar-'));
  ordner.push(o);
  return o;
};
afterEach(() => {
  for (const o of ordner.splice(0)) rmSync(o, { recursive: true, force: true });
});

const ERLAUBT = new Map([
  ['inhalt.json', 100],
  ['system.raw.zst', 2000],
  ['kernel.efi', 100],
]);

/** tar like build.sh --update (GNU tar, plain names). */
function packen(dateien: Record<string, string>, extra: (quelle: string) => string[] = () => []) {
  const quelle = neu();
  for (const [n, inhalt] of Object.entries(dateien)) writeFileSync(join(quelle, n), inhalt);
  const tar = join(neu(), 'paket.tar');
  execFileSync('tar', ['-C', quelle, '-cf', tar, ...Object.keys(dateien), ...extra(quelle)]);
  return tar;
}

const gut = { 'inhalt.json': '{"a":1}', 'system.raw.zst': 'x'.repeat(1500), 'kernel.efi': '' };

describe('tar-Paket', () => {
  it('packt genau die drei Dateien aus', async () => {
    const ziel = neu();
    await tarAuspacken(packen(gut), ziel, ERLAUBT);
    expect(readFileSync(join(ziel, 'system.raw.zst'), 'utf8')).toBe(gut['system.raw.zst']);
    expect(readFileSync(join(ziel, 'kernel.efi'), 'utf8')).toBe('');
    expect(readFileSync(join(ziel, 'inhalt.json'), 'utf8')).toBe('{"a":1}');
  });

  const falsch: [string, () => string, RegExp][] = [
    [
      'zusätzliche Datei',
      () => packen({ ...gut, 'boese.sh': 'x' }),
      /unerwartete Datei „boese.sh“/,
    ],
    [
      'Datei fehlt',
      () => packen({ 'inhalt.json': '{}', 'kernel.efi': 'k' }),
      /system.raw.zst“ fehlt/,
    ],
    ['zu groß', () => packen({ ...gut, 'kernel.efi': 'k'.repeat(101) }), /zu groß/],
    [
      'Verweis',
      () =>
        packen({ 'inhalt.json': '{}', 'system.raw.zst': 's' }, (q) => {
          symlinkSync('/etc/passwd', join(q, 'kernel.efi'));
          return ['kernel.efi'];
        }),
      /keine Datei/,
    ],
    [
      'kein tar',
      () => {
        const d = join(neu(), 'x.tar');
        writeFileSync(d, Buffer.alloc(2048, 7));
        return d;
      },
      /kein gültiges tar/,
    ],
    [
      'abgeschnitten',
      () => {
        const d = join(neu(), 'x.tar');
        writeFileSync(d, Buffer.alloc(100));
        return d;
      },
      /unvollständig/,
    ],
  ];
  for (const [name, bauen, meldung] of falsch) {
    it(`lehnt ab: ${name}`, async () => {
      const f = await tarAuspacken(bauen(), neu(), ERLAUBT).catch((e: unknown) => e);
      expect(f).toBeInstanceOf(PaketFehler);
      expect((f as Error).message).toMatch(meldung);
    });
  }
});

describe('tar-Paket mit optionaler Datei (0.126.0)', () => {
  const mit = new Map([...ERLAUBT, ['secure-boot.pem', 100]]);
  const optional = new Set(['secure-boot.pem']);
  it('optionale Datei darf fehlen, wird sonst ausgepackt', async () => {
    await tarAuspacken(packen(gut), neu(), mit, optional);
    const ziel = neu();
    await tarAuspacken(packen({ ...gut, 'secure-boot.pem': 'pem' }), ziel, mit, optional);
    expect(readFileSync(join(ziel, 'secure-boot.pem'), 'utf8')).toBe('pem');
    await expect(tarAuspacken(packen(gut), neu(), mit)).rejects.toThrow(/secure-boot.pem“ fehlt/);
    await expect(
      tarAuspacken(packen({ ...gut, 'secure-boot.pem': 'p'.repeat(101) }), neu(), mit, optional),
    ).rejects.toThrow(/zu groß/);
  });
});
