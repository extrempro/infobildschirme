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
