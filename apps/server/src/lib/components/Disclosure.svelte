<script lang="ts">
  import { afterNavigate } from '$app/navigation';
  import type { Snippet } from 'svelte';

  // Disclosure pattern (button + panel): aria-expanded/aria-controls, Esc closes and returns
  // focus, a click outside or a navigation closes. Used for the area switcher, account menu and narrow nav.
  let {
    id,
    button,
    children,
    buttonClass = 'sg-pill',
    align = 'end',
    buttonLabel,
  }: {
    id: string;
    button: Snippet;
    children: Snippet;
    buttonClass?: string;
    align?: 'start' | 'end';
    buttonLabel?: string;
  } = $props();

  let open = $state(false);
  let root: HTMLElement | undefined = $state();
  let trigger: HTMLButtonElement | undefined = $state();

  function close(returnFocus = false) {
    open = false;
    if (returnFocus) trigger?.focus();
  }

  // A link in the panel leads to another page: the panel closes (it would cover the page).
  afterNavigate(() => close());

  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape' && open) {
      e.stopPropagation();
      close(true);
    }
  }

  function onDocClick(e: MouseEvent) {
    if (open && root && !root.contains(e.target as Node)) close();
  }

  function onFocusOut(e: FocusEvent) {
    if (open && root && !root.contains(e.relatedTarget as Node | null) && e.relatedTarget) close();
  }
</script>

<svelte:document onclick={onDocClick} />

<div
  class="disclosure"
  bind:this={root}
  onkeydown={onKeydown}
  onfocusout={onFocusOut}
  role="presentation"
>
  <button
    bind:this={trigger}
    type="button"
    class={buttonClass}
    aria-expanded={open}
    aria-controls={id}
    aria-label={buttonLabel}
    onclick={() => (open = !open)}
  >
    {@render button()}
    <svg
      class="chevron"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2.2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  </button>
  <div {id} class="panel" class:panel--start={align === 'start'} hidden={!open}>
    {@render children()}
  </div>
</div>

<style>
  .disclosure {
    position: relative;
  }
  .chevron {
    flex: none;
  }
  .panel {
    position: absolute;
    right: 0;
    top: calc(100% + var(--space-2));
    z-index: 40;
    min-width: 240px;
    max-width: calc(100vw - 2 * var(--space-4));
    padding: var(--space-2);
    background: var(--surface-card);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-menu);
  }
  .panel--start {
    left: 0;
    right: auto;
  }
  .panel[hidden] {
    display: none;
  }
</style>
