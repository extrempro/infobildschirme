// Protection against leaving (from 0.56.0): forms with unsaved changes and running uploads
// ask before the page is left. Inside the app an own dialog („Bleiben“ / „Verlassen“); on
// reload or closing the tab the browser asks (its text cannot be changed).
import { afterNavigate, beforeNavigate, goto } from '$app/navigation';

/** Returns the reason to stay (shown in the dialog), or null. */
export type Grund = () => string | null;

export const AENDERUNGEN = 'Deine Änderungen gehen verloren.';

class Schutz {
  /** Open dialog: what is lost, and where the navigation was going. */
  offen = $state<{ text: string; ziel: URL } | null>(null);
  private readonly gruende = new Set<Grund>();
  /** After a form was sent, its redirect may leave without asking. */
  private freiBis = 0;
  private weiter = false;

  hinzufuegen(g: Grund): () => void {
    this.gruende.add(g);
    return () => this.gruende.delete(g);
  }

  grund(): string | null {
    for (const g of this.gruende) {
      const t = g();
      if (t) return t;
    }
    return null;
  }

  /** Last form sent and its fields then; counts as saved unless the save failed. */
  gesendet: { form: HTMLFormElement; stand: string } | null = null;
  fehlgeschlagen = false;

  freigeben(ms = 10_000): void {
    this.freiBis = Date.now() + ms;
  }

  /** The user moved on by link: the release after sending ends (fix 0.64.0 – before, the
   * next page could be left without asking for up to 10 s). */
  angekommen(): void {
    this.freiBis = 0;
  }

  /** The save failed: the changes are not saved, leaving asks again. */
  sperren(): void {
    this.freiBis = 0;
    this.fehlgeschlagen = true;
  }

  /** In the dialog: „Verlassen“. */
  verlassen(): void {
    const z = this.offen?.ziel;
    this.offen = null;
    if (!z) return;
    this.weiter = true;
    void goto(z.pathname + z.search + z.hash).finally(() => (this.weiter = false));
  }

  /** In the dialog: „Bleiben“. */
  bleiben(): void {
    this.offen = null;
  }

  /** Decides on a navigation: true = cancel it (and ask). */
  pruefen(type: string, ziel: URL | null | undefined): boolean {
    if (this.weiter || Date.now() < this.freiBis) return false;
    const text = this.grund();
    if (!text) return false;
    if (type !== 'leave' && ziel) this.offen = { text, ziel };
    return true;
  }
}

export const schutz = new Schutz();

/**
 * Every POST form in the main area is protected on its own: its fields are noted when the
 * focus first enters it, and it counts as changed when they differ. Sending it clears that.
 * Forms with `data-ohne-schutz` (e.g. instant switches) are left out.
 * Links with `data-verwerfen` („Abbrechen“, „Verwerfen“) leave without asking.
 */
function formulareBeobachten(): () => void {
  const anfang = new WeakMap<HTMLFormElement, string>();
  const formular = (e: Event) => {
    const f = (e.target as Element | null)?.closest?.('form');
    return f instanceof HTMLFormElement &&
      f.method.toLowerCase() === 'post' &&
      !f.hasAttribute('data-ohne-schutz') &&
      f.closest('main')
      ? f
      : null;
  };
  const fokus = (e: Event) => {
    const f = formular(e);
    if (f && !anfang.has(f)) anfang.set(f, stand(f));
  };
  const senden = (e: Event) => {
    const f = formular(e);
    if (f) {
      if (!anfang.has(f)) anfang.set(f, '');
      schutz.gesendet = { form: f, stand: stand(f) };
    }
    schutz.fehlgeschlagen = false;
    schutz.freigeben();
  };
  // „Abbrechen“ / „Verwerfen“ (links with data-verwerfen) leave without asking
  const klick = (e: Event) => {
    if ((e.target as Element | null)?.closest?.('a[data-verwerfen]')) schutz.freigeben(3_000);
  };
  document.addEventListener('click', klick, true);
  document.addEventListener('focusin', fokus, true);
  document.addEventListener('submit', senden, true);
  const weg = schutz.hinzufuegen(() => {
    for (const f of document.querySelectorAll<HTMLFormElement>('main form')) {
      const a = anfang.get(f);
      if (a === undefined) continue;
      const jetzt = stand(f);
      const g = schutz.gesendet;
      const gespeichert = g?.form === f && g.stand === jetzt && !schutz.fehlgeschlagen;
      if (jetzt !== a && !gespeichert) return AENDERUNGEN;
    }
    return null;
  });
  return () => {
    document.removeEventListener('click', klick, true);
    document.removeEventListener('focusin', fokus, true);
    document.removeEventListener('submit', senden, true);
    weg();
  };
}

/** Call once in the app layout. */
export function verlassenSchuetzen(): void {
  $effect(() => formulareBeobachten());
  // a link or back/forward the user chose ends the release after sending (redirects and
  // reloads after saving do not)
  afterNavigate((nav) => {
    if (nav.type === 'link' || nav.type === 'popstate') schutz.angekommen();
  });
  beforeNavigate((nav) => {
    // same page with other filters is no leaving
    if (nav.to && nav.from && nav.to.url.pathname === nav.from.url.pathname && nav.type !== 'leave')
      return;
    if (nav.type === 'form') return;
    if (schutz.pruefen(nav.type, nav.to?.url)) nav.cancel();
  });
}

function stand(form: HTMLFormElement): string {
  const teile: string[] = [];
  for (const [k, v] of new FormData(form)) {
    if (k === 'entwurf') continue;
    teile.push(`${k}=${typeof v === 'string' ? v : `${v.name}:${v.size}`}`);
  }
  return teile.join('&');
}
