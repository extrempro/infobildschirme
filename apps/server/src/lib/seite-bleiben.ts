// Navigations that stay on the same page (filters, paging, tabs, a form that redirects back)
// keep the scroll position and the focus instead of jumping to the top.
import { afterNavigate, beforeNavigate } from '$app/navigation';

interface Ziel {
  url: URL;
}

/**
 * True if the navigation only changes the query of the current page: not on leaving, not on
 * browser back/forward (SvelteKit restores those itself), not with an anchor.
 */
export function gleicheSeite(
  from: Ziel | null | undefined,
  to: Ziel | null | undefined,
  type: string,
): boolean {
  if (!from || !to || type === 'popstate' || type === 'leave' || type === 'enter') return false;
  if (to.url.hash) return false;
  return from.url.origin === to.url.origin && from.url.pathname === to.url.pathname;
}

/** Call once in a layout: keeps scroll position and focus on same-page navigations. */
export function seiteBleiben(): void {
  let gemerkt: { pfad: string; y: number; fokus: HTMLElement | null } | null = null;
  beforeNavigate(({ from, to, type }) => {
    gemerkt = gleicheSeite(from, to, type)
      ? {
          pfad: to!.url.pathname,
          y: window.scrollY,
          fokus: document.activeElement instanceof HTMLElement ? document.activeElement : null,
        }
      : null;
  });
  afterNavigate(({ to }) => {
    const g = gemerkt;
    gemerkt = null;
    if (!g || to?.url.pathname !== g.pfad) return;
    window.scrollTo({ top: g.y, behavior: 'instant' });
    if (g.fokus && g.fokus.isConnected && g.fokus !== document.body) {
      g.fokus.focus({ preventScroll: true });
    }
  });
}
