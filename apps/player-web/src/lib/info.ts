// Info panel (spec 3.3): key combination and the texts that do not depend on the agent.

/** Strg+Alt+I toggles the panel. AltGr on German keyboards also sends Ctrl+Alt. */
export function istInfoTaste(e: Pick<KeyboardEvent, 'ctrlKey' | 'altKey' | 'key' | 'code'>) {
  return e.ctrlKey && e.altKey && (e.code === 'KeyI' || e.key.toLowerCase() === 'i');
}

/** How long a problem lasts, e.g. „seit 19:04 (3 Min.)“, in Europe/Berlin. */
export function seitText(iso: string | undefined, jetzt: Date, zeitzone = 'Europe/Berlin') {
  if (!iso) return '';
  const seit = new Date(iso);
  if (Number.isNaN(seit.getTime())) return '';
  const uhr = new Intl.DateTimeFormat('de-DE', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: zeitzone,
  }).format(seit);
  const minuten = Math.max(0, Math.floor((jetzt.getTime() - seit.getTime()) / 60_000));
  const dauer =
    minuten < 1
      ? 'gerade eben'
      : minuten < 60
        ? `${minuten} Min.`
        : `${Math.floor(minuten / 60)} Std. ${minuten % 60} Min.`;
  return `seit ${uhr} (${dauer})`;
}

/** Plain state line without relying on colour. */
export function verbindungText(d: { gekoppelt: boolean; verbunden: boolean; fehler?: string }) {
  if (d.verbunden) return 'Verbunden mit dem Server';
  if (!d.gekoppelt) return d.fehler ? 'Server nicht erreicht' : 'Wartet auf Kopplung';
  return 'Nicht verbunden';
}

/** System time of the player, e.g. „08.12.2026 18:05 · synchronisiert“, in Europe/Berlin. */
export function uhrText(
  iso: string | undefined,
  synchronisiert: boolean,
  zeitzone = 'Europe/Berlin',
) {
  if (!iso) return 'unbekannt';
  const zeit = new Date(iso);
  if (Number.isNaN(zeit.getTime())) return 'unbekannt';
  const text = new Intl.DateTimeFormat('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: zeitzone,
  })
    .format(zeit)
    .replace(',', '');
  return `${text} · ${synchronisiert ? 'synchronisiert' : 'nicht synchronisiert'}`;
}

/** A wrong clock makes every certificate look invalid: say so next to such an error. */
export function uhrHinweis(d: { synchronisiert: boolean; fehler?: string }) {
  return !d.synchronisiert && !!d.fehler?.includes('Zertifikat')
    ? 'Uhrzeit prüfen (NTP, UDP 123)'
    : '';
}
