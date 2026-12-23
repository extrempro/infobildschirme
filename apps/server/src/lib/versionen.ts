// One version number for the whole repository, but a release rarely changes every part. This
// list says which ones it does, so that an older number on a player is not mistaken for a
// missing update (spec 15.1). Same content as the lines „Betrifft“ in CHANGELOG.md
// (versionen.test.ts compares both).
import { aelter } from './update-live.ts';

export type Teil = 'server' | 'agent' | 'image';

export const TEIL_NAME: Record<Teil, string> = {
  server: 'Server',
  agent: 'Agent',
  image: 'Image',
};

export interface Release {
  version: string;
  teile: readonly Teil[];
}

/**
 * Newest first, from 0.135.0 on: that one changed every part, so nothing older matters.
 * agent = agent and player UI; image = operating system, services, rights, start.
 */
export const RELEASES: readonly Release[] = [
  { version: '0.140.0', teile: ['server', 'agent'] },
  { version: '0.139.0', teile: ['server'] },
  { version: '0.138.0', teile: ['server', 'agent', 'image'] },
  { version: '0.137.0', teile: ['server'] },
  { version: '0.136.0', teile: ['server', 'agent'] },
  { version: '0.135.3', teile: ['image'] },
  { version: '0.135.2', teile: ['image'] },
  { version: '0.135.1', teile: ['agent'] },
  { version: '0.135.0', teile: ['server', 'agent', 'image'] },
];

/** Oldest version of a part that is still current: the last release that changed it. */
export function mindestVersion(teil: Teil, releases: readonly Release[] = RELEASES): string {
  const r = releases.find((x) => x.teile.includes(teil));
  if (!r) throw new Error(`Kein Release für ${teil}`);
  return r.version;
}

/** „Server und Agent“ for a release; null if the list does not know it. */
export function betrifftText(
  version: string,
  releases: readonly Release[] = RELEASES,
): string | null {
  const r = releases.find((x) => x.version === version);
  return r ? new Intl.ListFormat('de-DE').format(r.teile.map((t) => TEIL_NAME[t])) : null;
}

/**
 * What to build for the players: an image if no uploaded one is current, otherwise an agent
 * package if neither an agent package nor an image brings the current agent; null = nothing.
 */
export function bauVorschlag(
  pakete: readonly { art: 'image' | 'agent'; version: string }[],
  mindest: { image: string; agent: string },
): 'image' | 'agent' | null {
  if (!pakete.some((p) => p.art === 'image' && !aelter(p.version, mindest.image))) return 'image';
  return pakete.some((p) => !aelter(p.version, mindest.agent)) ? null : 'agent';
}
