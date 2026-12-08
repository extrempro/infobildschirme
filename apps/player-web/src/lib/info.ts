// Info panel (spec 3.3): key combination and the texts that do not depend on the agent.

/** Strg+Alt+I toggles the panel. AltGr on German keyboards also sends Ctrl+Alt. */
export function istInfoTaste(e: Pick<KeyboardEvent, 'ctrlKey' | 'altKey' | 'key' | 'code'>) {
  return e.ctrlKey && e.altKey && (e.code === 'KeyI' || e.key.toLowerCase() === 'i');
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

/** Clock time only, e.g. „18:05“, in Europe/Berlin. */
export function uhrzeitKurz(iso: string | undefined, zeitzone = 'Europe/Berlin') {
  if (!iso) return '';
  const zeit = new Date(iso);
  if (Number.isNaN(zeit.getTime())) return '';
  return new Intl.DateTimeFormat('de-DE', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: zeitzone,
  }).format(zeit);
}

/** Symbol and spoken name of a step state; the symbol is never the only cue. */
export const ZUSTAND: Record<
  'ok' | 'warnung' | 'fehler' | 'offen',
  { zeichen: string; name: string }
> = {
  ok: { zeichen: '✓', name: 'in Ordnung' },
  warnung: { zeichen: '!', name: 'Warnung' },
  fehler: { zeichen: '✗', name: 'Fehler' },
  offen: { zeichen: '–', name: 'nicht geprüft' },
};
