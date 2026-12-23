import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { APP_VERSION } from './server/version.ts';
import {
  bauVorschlag,
  betrifftText,
  mindestVersion,
  RELEASES,
  TEIL_NAME,
  type Release,
} from './versionen.ts';

const changelog = readFileSync(new URL('../../../../CHANGELOG.md', import.meta.url), 'utf8');

/** Releases of the changelog down to 0.135.0 with their line „Betrifft“. */
function ausChangelog() {
  const liste: { version: string; betrifft: string | null }[] = [];
  for (const abschnitt of changelog.split(/^## \[/m).slice(1)) {
    const version = abschnitt.slice(0, abschnitt.indexOf(']'));
    if (!/^\d/.test(version)) continue;
    liste.push({ version, betrifft: /^\*\*Betrifft:\*\* (.+)$/m.exec(abschnitt)?.[1] ?? null });
    if (version === '0.135.0') break;
  }
  return liste;
}

describe('Versionen je Teil', () => {
  it('die Liste stimmt mit CHANGELOG.md überein und beginnt mit der laufenden Version', () => {
    expect(ausChangelog()).toEqual(
      RELEASES.map((r) => ({
        version: r.version,
        betrifft: r.teile.map((t) => TEIL_NAME[t]).join(', '),
      })),
    );
    expect(RELEASES[0]!.version).toBe(APP_VERSION);
  });

  const releases: Release[] = [
    { version: '1.3.0', teile: ['server'] },
    { version: '1.2.0', teile: ['server', 'agent'] },
    { version: '1.1.0', teile: ['image'] },
    { version: '1.0.0', teile: ['server', 'agent', 'image'] },
  ];

  it('nötig ist das letzte Release, das den Teil ändert', () => {
    expect(mindestVersion('server', releases)).toBe('1.3.0');
    expect(mindestVersion('agent', releases)).toBe('1.2.0');
    expect(mindestVersion('image', releases)).toBe('1.1.0');
    expect(() => mindestVersion('image', [])).toThrow();
  });

  it('nennt die Teile eines Releases in Worten', () => {
    expect(betrifftText('1.0.0', releases)).toBe('Server, Agent und Image');
    expect(betrifftText('1.3.0', releases)).toBe('Server');
    expect(betrifftText('0.9.0', releases)).toBeNull();
  });

  it('schlägt nur vor, was den Playern fehlt', () => {
    const mindest = { image: '1.1.0', agent: '1.2.0' };
    const image = (version: string) => ({ art: 'image' as const, version });
    const agent = (version: string) => ({ art: 'agent' as const, version });
    expect(bauVorschlag([], mindest)).toBe('image');
    expect(bauVorschlag([image('1.0.0'), agent('1.2.0')], mindest)).toBe('image');
    expect(bauVorschlag([image('1.1.0')], mindest)).toBe('agent');
    expect(bauVorschlag([image('1.1.0'), agent('1.2.0')], mindest)).toBeNull();
    // a newer image brings the agent
    expect(bauVorschlag([image('1.10.0')], mindest)).toBeNull();
  });
});
