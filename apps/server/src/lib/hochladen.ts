// Checks of the upload queue in the browser (spec 7.1). The server checks the content again;
// these only save a pointless upload and tell early what the screens will make of a file.

export const ANNAHME = 'image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm';

/** Screen size of both formats (as the worker cuts them). */
const ZIEL = { quer: { b: 1920, h: 1080 }, hoch: { b: 1080, h: 1920 } } as const;

export interface Grenzen {
  bildMb: number;
  videoMb: number;
}

/** Error that stops the upload of this file; null = may be uploaded. */
export function dateiFehler(d: { type: string; size: number }, g: Grenzen): string | null {
  const video = d.type.startsWith('video/');
  if (d.type && !video && !d.type.startsWith('image/')) {
    return 'Nur Bilder (JPEG, PNG, WebP) und Videos (MP4, MOV, WebM) sind möglich.';
  }
  if (d.size === 0) return 'Die Datei ist leer.';
  const grenzeMb = video ? g.videoMb : g.bildMb;
  if (d.size > grenzeMb * 1024 * 1024) {
    return `Die Datei ist größer als ${grenzeMb.toLocaleString('de-DE')} MB.`;
  }
  return null;
}

/** Hints for an image of this size: blurred when enlarged, a narrow cut for the other format. */
export function bildHinweise(breite: number, hoehe: number): string[] {
  const h: string[] = [];
  const klein = (['quer', 'hoch'] as const).filter(
    (f) => Math.max(ZIEL[f].b / breite, ZIEL[f].h / hoehe) > 1.05,
  );
  if (klein.length === 2) {
    h.push('Kleiner als ein Bildschirm: wirkt in beiden Formaten unscharf.');
  } else if (klein.length === 1) {
    const wort = klein[0] === 'quer' ? 'Querformat' : 'Hochformat';
    h.push(`Für das ${wort} zu klein: wirkt dort unscharf.`);
  }
  const verhaeltnis = breite / hoehe;
  if (verhaeltnis > 1.2) {
    h.push(
      'Querbild: Für das Hochformat bleibt ein schmaler Ausschnitt. Prüfe danach den Fokuspunkt.',
    );
  } else if (verhaeltnis < 1 / 1.2) {
    h.push(
      'Hochbild: Für das Querformat bleibt ein flacher Ausschnitt. Prüfe danach den Fokuspunkt.',
    );
  }
  return h;
}

export const VIDEO_HINWEIS =
  'Videos laufen nur in ihrem eigenen Format (quer oder hoch), auf den anderen Bildschirmen werden sie übersprungen.';

/** Hint for a video of this size: it only plays on screens of its own format. */
export function videoHinweis(breite: number, hoehe: number): string {
  if (breite >= hoehe) {
    return 'Querformat-Video: läuft nur auf Bildschirmen im Querformat, im Hochformat wird es übersprungen.';
  }
  return 'Hochformat-Video: läuft nur auf Bildschirmen im Hochformat, im Querformat wird es übersprungen.';
}

/** Files up to this size are hashed in the browser to find duplicates before the upload. */
export const PRUEFSUMME_MAX = 100 * 1024 * 1024;

/** SHA-256 of the bytes as hex. */
export async function pruefsumme(daten: ArrayBuffer): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', daten));
  return [...h].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** „2,4 MB“, „830 KB“ */
export function groesseText(bytes: number): string {
  if (bytes < 1024 * 1024)
    return `${Math.max(1, Math.round(bytes / 1024)).toLocaleString('de-DE')} KB`;
  return `${(bytes / 1024 / 1024).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB`;
}
