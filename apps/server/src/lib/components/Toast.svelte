<script lang="ts">
  import { TOAST_MS, toast } from '#lib/toast.svelte.ts';

  // Design system „Toast“: 6 s, stops on hover or focus, closable (WCAG 2.2.1), role="status",
  // no focus change when it appears.
  let paused = $state(false);
  let remaining = TOAST_MS;
  let started = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function start() {
    clearTimeout(timer);
    started = Date.now();
    timer = setTimeout(() => toast.close(), remaining);
  }

  $effect(() => {
    // New message: restart the timer.
    void toast.id;
    if (!toast.text) return;
    remaining = TOAST_MS;
    if (!paused) start();
    return () => clearTimeout(timer);
  });

  function pause() {
    if (paused) return;
    paused = true;
    clearTimeout(timer);
    remaining = Math.max(1_000, remaining - (Date.now() - started));
  }

  function resume(event: FocusEvent | MouseEvent) {
    const root = event.currentTarget as HTMLElement;
    if (event instanceof FocusEvent && root.contains(event.relatedTarget as Node | null)) return;
    paused = false;
    if (toast.text) start();
  }
</script>

<div class="toast-region" role="status" aria-live="polite">
  {#if toast.text}
    <!-- Pausing on hover is a convenience; keyboard users pause via focus on the close button. -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="sg-toast"
      onmouseenter={pause}
      onmouseleave={resume}
      onfocusin={pause}
      onfocusout={resume}
    >
      <span>{toast.text}</span>
      <button
        type="button"
        class="sg-toast__close"
        aria-label="Meldung schließen"
        onclick={() => toast.close()}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2.2"
          stroke-linecap="round"
          aria-hidden="true"
        >
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>
  {/if}
</div>

<style>
  .toast-region {
    position: fixed;
    left: 50%;
    bottom: var(--space-5);
    transform: translateX(-50%);
    z-index: 50;
    max-width: calc(100vw - 2 * var(--space-4));
  }
</style>
