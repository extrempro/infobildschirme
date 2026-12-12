// What the screen shows at a given moment, computed from the local manifest (spec 9.2).
import {
  gaesteMischen,
  mitnutzungAktiv,
  planAus,
  type Manifest,
  type Playlist,
  type Wegweiser,
} from '@infobildschirme/manifest';
import { aufloesen } from '@infobildschirme/schedule';

export type Anzeige =
  | { art: 'notfall'; text: string }
  | { art: 'aus' }
  | { art: 'rueckfall' }
  | { art: 'playlist'; playlist: Playlist }
  | { art: 'wegweiser'; wegweiser: Wegweiser };

/**
 * Shutdown time → off; a scheduled playlist with slides → that playlist; otherwise the
 * fallback (logo, clock, date). Without a manifest: fallback, never a black screen.
 */
export function anzeigeFuer(manifest: Manifest | null, jetzt: Date): Anzeige {
  if (!manifest) return { art: 'rueckfall' };
  const ergebnis = aufloesen(planAus(manifest), jetzt);
  if (ergebnis.art === 'notfall') return { art: 'notfall', text: ergebnis.text };
  if (ergebnis.art === 'aus') return { art: 'aus' };
  // A wayfinding view replaces the playlists all the time (from 0.57.0); emergency and
  // shutdown time keep their precedence.
  if (manifest.wegweiser) return { art: 'wegweiser', wegweiser: manifest.wegweiser };
  if (ergebnis.art === 'playlist') {
    const playlist = manifest.playlists.find((p) => p.id === ergebnis.playlist_id);
    // Slides without a version for this orientation are left out by the server; a
    // playlist can therefore be empty on this screen.
    if (playlist && playlist.folien.length > 0) return { art: 'playlist', playlist };
  }
  return { art: 'rueckfall' };
}

/** Changes when the slides of a playlist change; the playback then starts over. */
/**
 * The playlist with the slides of other areas that share the screen right now (from
 * 0.61.0): every n-th slide in their time window, evaluated on the player (also offline).
 */
export function mitGaesten(
  p: Playlist,
  m: Pick<Manifest, 'mitnutzung' | 'playlists'>,
  jetzt: Date,
  zeitzone: string,
): Playlist {
  let folien = p.folien;
  for (const x of m.mitnutzung ?? []) {
    if (!mitnutzungAktiv(x, jetzt, zeitzone)) continue;
    const gast = m.playlists.find((q) => q.id === x.playlist);
    if (gast && gast.id !== p.id) folien = gaesteMischen(folien, gast.folien, x.haeufigkeit);
  }
  return folien === p.folien ? p : { ...p, folien };
}

export function playlistSchluessel(p: Playlist): string {
  return `${p.id}:${p.folien
    .map((f) =>
      f.art === 'bild' || f.art === 'video'
        ? `${f.id}/${f.datei}/${f.dauer_ms}`
        : JSON.stringify(f),
    )
    .join(',')}`;
}

export function medienUrl(sha256: string): string {
  return `medien/${sha256}`;
}

/** „14:05“ in the time zone of the screen. */
export function uhrzeit(d: Date, zeitzone: string): string {
  return new Intl.DateTimeFormat('de-DE', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: zeitzone,
  }).format(d);
}

/** „Mittwoch, 13. Januar 2027“ */
export function datumLang(d: Date, zeitzone: string): string {
  return new Intl.DateTimeFormat('de-DE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: zeitzone,
  }).format(d);
}

/** Pairing code in two groups: „AB3 K7M“. */
export function codeGruppen(code: string): string {
  return code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
}

/**
 * Where the logo comes from: the one from Verwaltung › Darstellung (manifest, from 0.51.0)
 * first, otherwise the device's own file (`logo`, served by the agent); null without either.
 */
export function logoQuelle(
  m: { darstellung?: { logo?: string } | null } | null | undefined,
  geraet: boolean,
): string | null {
  const sha = m?.darstellung?.logo;
  if (sha) return medienUrl(sha);
  return geraet ? 'logo' : null;
}
