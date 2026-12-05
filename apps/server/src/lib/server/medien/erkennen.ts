// Recognises uploads by their content (magic numbers), never by name or extension.
// The worker checks again by decoding the file (sharp, ffprobe).

export interface Erkannt {
  art: 'bild' | 'video';
  mime: string;
}

/** Bytes needed from the start of a file to recognise it. */
export const KOPF_BYTES = 16;

// ISO base media brands of plain videos (MP4, QuickTime). HEIF/AVIF images are not accepted.
const VIDEO_MARKEN = new Set([
  'isom',
  'iso2',
  'iso4',
  'iso5',
  'iso6',
  'mp41',
  'mp42',
  'avc1',
  'M4V ',
  'M4VP',
  'qt  ',
  'dash',
  'MSNV',
  'NDAS',
  'XAVC',
]);

function gleich(kopf: Uint8Array, start: number, bytes: readonly number[]): boolean {
  return bytes.every((b, i) => kopf[start + i] === b);
}

function ascii(kopf: Uint8Array, start: number, laenge: number): string {
  return String.fromCharCode(...kopf.subarray(start, start + laenge));
}

export function erkennen(kopf: Uint8Array): Erkannt | null {
  if (kopf.length < 12) return null;
  if (gleich(kopf, 0, [0xff, 0xd8, 0xff])) return { art: 'bild', mime: 'image/jpeg' };
  if (gleich(kopf, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { art: 'bild', mime: 'image/png' };
  }
  if (ascii(kopf, 0, 4) === 'RIFF' && ascii(kopf, 8, 4) === 'WEBP') {
    return { art: 'bild', mime: 'image/webp' };
  }
  if (ascii(kopf, 4, 4) === 'ftyp') {
    const marke = ascii(kopf, 8, 4);
    if (marke === 'qt  ') return { art: 'video', mime: 'video/quicktime' };
    if (VIDEO_MARKEN.has(marke)) return { art: 'video', mime: 'video/mp4' };
    return null;
  }
  if (gleich(kopf, 0, [0x1a, 0x45, 0xdf, 0xa3])) return { art: 'video', mime: 'video/webm' };
  return null;
}
