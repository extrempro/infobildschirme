// Texts and formats for contents (client and server). Numbers and dates in German.

export type MedienStatus = 'neu' | 'in_arbeit' | 'fertig' | 'fehler';

export const MEDIEN_STATUS: Record<MedienStatus, { text: string; klasse: string }> = {
  neu: { text: 'Wird umgerechnet', klasse: 'sg-chip--idle' },
  in_arbeit: { text: 'Wird umgerechnet', klasse: 'sg-chip--idle' },
  fertig: { text: 'Fertig', klasse: 'sg-chip--ok' },
  fehler: { text: 'Fehler', klasse: 'sg-chip--off' },
};

export const ART_TEXT: Record<'bild' | 'video' | 'vorlage' | 'seite', string> = {
  bild: 'Bild',
  video: 'Video',
  vorlage: 'Vorlage',
  seite: 'Seite',
};
export const ART_KLASSE: Record<'bild' | 'video' | 'vorlage' | 'seite', string> = {
  bild: 'sg-kind--image',
  video: 'sg-kind--video',
  vorlage: 'sg-kind--dynamic',
  seite: 'sg-kind--dynamic',
};

export const AUSRICHTUNG_TEXT: Record<'quer' | 'hoch' | 'beides', string> = {
  beides: 'Quer- und Hochformat',
  quer: 'Querformat',
  hoch: 'Hochformat',
};

/** Duration as „10 s“ or „2:05 min“. */
export function dauerText(ms: number | null | undefined): string {
  if (!ms) return '–';
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min`;
}

export function datumText(iso: string): string {
  return new Intl.DateTimeFormat('de-DE', {
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    timeZone: 'Europe/Berlin',
  }).format(new Date(iso));
}

/** Days of a schedule entry: „täglich“, „Mo–Fr“, „Sa–So“ or a list. */
export function tageText(tage: readonly number[]): string {
  const s = [...tage].sort().join(',');
  if (s === '1,2,3,4,5,6,7') return 'täglich';
  if (s === '1,2,3,4,5') return 'Mo–Fr';
  if (s === '6,7') return 'Sa–So';
  const namen = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  return [...tage]
    .sort()
    .map((t) => namen[t - 1])
    .join(', ');
}

/** „07:00–22:00“; an end of 00:00 is midnight. */
export function zeitText(von: string, bis: string): string {
  return `${von}–${bis === '00:00' ? '24:00' : bis} Uhr`;
}

/** Calendar date „Sa, 23.1.2027“ from YYYY-MM-DD (a day without time zone). */
export function kalenderText(iso: string): string {
  const [j, m, t] = iso.split('-').map(Number) as [number, number, number];
  const tag = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][
    new Date(Date.UTC(j, m - 1, t)).getUTCDay()
  ];
  return `${tag}, ${t}.${m}.${j}`;
}

export const EINTRAG_ART_TEXT: Record<'fest' | 'spielplan' | 'sonder', string> = {
  fest: 'Feste Uhrzeit',
  spielplan: 'Aus dem Spielplan',
  sonder: 'Sonder',
};

export const AUSNAHME_WIRKUNG_TEXT: Record<'wochenplan' | 'rueckfall' | 'aus', string> = {
  aus: 'Displays aus',
  rueckfall: 'Nur Rückfall (Logo, Uhr, Datum)',
  wochenplan: 'Wochenplan gilt',
};

/** One schedule entry in words: „täglich 07:00–22:00 Uhr“, „Sa, 24.12.2027 14:00–24:00 Uhr“. */
export function eintragText(e: {
  art: 'fest' | 'spielplan' | 'sonder';
  tage: readonly number[] | null;
  von: string | null;
  bis: string | null;
  datum: string | null;
}): string {
  if (e.art === 'sonder' && e.datum && e.von && e.bis) {
    return `Sonder ${kalenderText(e.datum)} ${zeitText(e.von, e.bis)}`;
  }
  if (e.art === 'spielplan') return `${tageText(e.tage ?? [])} aus dem Spielplan`;
  return `${tageText(e.tage ?? [])} ${e.von && e.bis ? zeitText(e.von, e.bis) : ''}`.trim();
}

/** File name without extension as the default name of a medium. */
export function nameAusDatei(datei: string): string {
  const ohne = datei
    .replace(/\.[A-Za-z0-9]{1,5}$/, '')
    .replace(/[_]+/g, ' ')
    .trim();
  return (ohne || datei).slice(0, 120);
}
