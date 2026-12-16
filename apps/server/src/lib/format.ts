// German date and time formats (CLAUDE.md: „23.1.“, „19:00“), always Europe/Berlin.

const datumZeitFmt = new Intl.DateTimeFormat('de-DE', {
  day: 'numeric',
  month: 'numeric',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Berlin',
});

const datumFmt = new Intl.DateTimeFormat('de-DE', {
  day: 'numeric',
  month: 'numeric',
  year: 'numeric',
  timeZone: 'Europe/Berlin',
});

export function datumZeit(d: Date | string | null | undefined): string {
  if (!d) return '–';
  return datumZeitFmt.format(new Date(d));
}

export function datum(d: Date | string | null | undefined): string {
  if (!d) return '–';
  return datumFmt.format(new Date(d));
}

const tagFmt = new Intl.DateTimeFormat('de-DE', {
  day: 'numeric',
  month: 'numeric',
  year: 'numeric',
  timeZone: 'Europe/Berlin',
});
const uhrFmt = new Intl.DateTimeFormat('de-DE', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Berlin',
});

/** Short time of a report for narrow cells: „heute, 17:53“, „15.12., 17:53“, other year with it. */
export function meldungText(d: Date | string, jetzt = new Date()): string {
  const t = new Date(d);
  const tag = tagFmt.format(t);
  const uhr = uhrFmt.format(t);
  if (tag === tagFmt.format(jetzt)) return `heute, ${uhr}`;
  if (
    tag.endsWith(
      `.${jetzt.toLocaleString('de-DE', { year: 'numeric', timeZone: 'Europe/Berlin' })}`,
    )
  ) {
    return `${tag.slice(0, tag.lastIndexOf('.') + 1)}, ${uhr}`;
  }
  return `${tag}, ${uhr}`;
}
