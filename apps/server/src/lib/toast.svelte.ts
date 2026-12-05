// Toast state (client and server render). One message at a time, bottom centre.
import { untrack } from 'svelte';

export const TOAST_MS = 6_000;

class ToastState {
  text = $state<string | null>(null);
  /** Increments with every message so that the same text shows again. */
  id = $state(0);

  show(text: string): void {
    this.text = text;
    // untrack: show() is called from effects; reading id there must not re-run them.
    this.id = untrack(() => this.id) + 1;
  }

  close(): void {
    this.text = null;
  }
}

export const toast = new ToastState();
