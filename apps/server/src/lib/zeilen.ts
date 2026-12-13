// Whole table rows clickable (from 0.56.0): a click anywhere in a row opens the link of its
// row heading (`th scope="row"`). The link stays the real target for keyboard, screen readers
// and „open in new tab“; buttons, fields and other links in the row stay their own targets,
// and selecting text does not open anything.

const EIGENES_ZIEL = 'a, button, input, select, textarea, label, summary, [role="button"]';

/** The link of a row, if it has one. */
export function zeilenZiel(tr: Element): HTMLAnchorElement | null {
  return tr.querySelector<HTMLAnchorElement>(':scope > th[scope="row"] a[href]');
}

/** What a click at `ziel` in a row does: nothing, open the link, or open it in a new tab. */
export function zeilenKlick(
  ziel: Element,
  e: { button: number; ctrlKey: boolean; metaKey: boolean; defaultPrevented: boolean },
  markiert: string,
): { art: 'nichts' } | { art: 'oeffnen' | 'neuer-tab'; link: HTMLAnchorElement } {
  if (e.defaultPrevented || (e.button !== 0 && e.button !== 1)) return { art: 'nichts' };
  if (ziel.closest(EIGENES_ZIEL)) return { art: 'nichts' };
  const tr = ziel.closest('tbody tr');
  const link = tr ? zeilenZiel(tr) : null;
  if (!link || markiert.trim() !== '') return { art: 'nichts' };
  return e.button === 1 || e.ctrlKey || e.metaKey
    ? { art: 'neuer-tab', link }
    : { art: 'oeffnen', link };
}

/** Svelte action for a `<table>`: `use:zeilenLinks`. */
export function zeilenLinks(table: HTMLTableElement) {
  table.classList.add('zeilen-klick');
  const behandeln = (e: MouseEvent) => {
    const w = zeilenKlick(e.target as Element, e, window.getSelection()?.toString() ?? '');
    if (w.art === 'neuer-tab') {
      e.preventDefault();
      window.open(w.link.href, '_blank', 'noopener');
    } else if (w.art === 'oeffnen') {
      w.link.click();
    }
  };
  const mitte = (e: MouseEvent) => {
    if (e.button === 1) behandeln(e);
  };
  table.addEventListener('click', behandeln);
  table.addEventListener('auxclick', mitte);
  return {
    destroy() {
      table.removeEventListener('click', behandeln);
      table.removeEventListener('auxclick', mitte);
    },
  };
}

// Whole cards clickable (from 0.74.1): like rows, for lists of cards (`li[data-karte]`). The
// link marked `data-karten-link` (the name) is the target; buttons and other links in the card,
// such as the large view on the image, stay their own targets.

/** What a click at `ziel` in a card does (same rules as zeilenKlick). */
export function kartenKlick(
  ziel: Element,
  e: { button: number; ctrlKey: boolean; metaKey: boolean; defaultPrevented: boolean },
  markiert: string,
): { art: 'nichts' } | { art: 'oeffnen' | 'neuer-tab'; link: HTMLAnchorElement } {
  if (e.defaultPrevented || (e.button !== 0 && e.button !== 1)) return { art: 'nichts' };
  if (ziel.closest(EIGENES_ZIEL)) return { art: 'nichts' };
  const karte = ziel.closest('[data-karte]');
  const link = karte?.querySelector<HTMLAnchorElement>('a[data-karten-link][href]') ?? null;
  if (!link || markiert.trim() !== '') return { art: 'nichts' };
  return e.button === 1 || e.ctrlKey || e.metaKey
    ? { art: 'neuer-tab', link }
    : { art: 'oeffnen', link };
}

/** Svelte action for a list of cards: `use:kartenLinks`. */
export function kartenLinks(liste: HTMLElement) {
  liste.classList.add('karten-klick');
  const behandeln = (e: MouseEvent) => {
    const w = kartenKlick(e.target as Element, e, window.getSelection()?.toString() ?? '');
    if (w.art === 'neuer-tab') {
      e.preventDefault();
      window.open(w.link.href, '_blank', 'noopener');
    } else if (w.art === 'oeffnen') {
      w.link.click();
    }
  };
  const mitte = (e: MouseEvent) => {
    if (e.button === 1) behandeln(e);
  };
  liste.addEventListener('click', behandeln);
  liste.addEventListener('auxclick', mitte);
  return {
    destroy() {
      liste.removeEventListener('click', behandeln);
      liste.removeEventListener('auxclick', mitte);
    },
  };
}
