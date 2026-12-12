// Failed form submissions (from 0.56.0): besides the message at the field a toast says that
// nothing was saved, and the focus moves to the first marked field.
import { page } from '$app/state';
import { tick, untrack } from 'svelte';
import { toast } from './toast.svelte.ts';
import { schutz } from './verlassen.svelte.ts';

export const NICHT_GESPEICHERT = 'Nicht gespeichert – prüfe die markierten Felder.';

/** Call once in the app layout. */
export function fehlerMelden(): void {
  $effect(() => {
    const f = page.form as { fehler?: unknown } | null;
    if (!f || typeof f.fehler !== 'string' || !f.fehler) return;
    const text = f.fehler;
    untrack(() => {
      schutz.sperren();
      // after the page has drawn the marks: a marked field gets the focus, and the toast
      // says so; without a field the toast repeats the message
      void tick().then(() =>
        requestAnimationFrame(() => {
          const feld = document.querySelector<HTMLElement>('main [aria-invalid="true"]');
          if (feld) {
            toast.show(NICHT_GESPEICHERT);
            feld.focus();
            return;
          }
          toast.show(text);
          const meldung = document.querySelector<HTMLElement>('main [role="alert"]');
          if (meldung) {
            if (!meldung.hasAttribute('tabindex')) meldung.setAttribute('tabindex', '-1');
            meldung.focus();
          }
        }),
      );
    });
  });
}
