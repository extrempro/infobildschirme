<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import type { Snippet } from 'svelte';

  // Dangerous actions with confirmation (design rule): native modal dialog keeps the focus
  // inside, Esc closes, the focus returns to the opening button.
  let {
    knopf,
    titel,
    text,
    bestaetigen,
    action,
    symbol,
    children,
  }: {
    knopf: string;
    titel: string;
    text: string;
    bestaetigen: string;
    action: string;
    /** Icon only (repeating row action, from 0.64.0): full name for screen readers. */
    symbol?: string;
    children?: Snippet;
  } = $props();

  let dialog: HTMLDialogElement | undefined = $state();
  const id = `dialog-${Math.random().toString(36).slice(2, 9)}`;
</script>

{#if symbol}
  <button
    type="button"
    class="sg-btn sg-btn--ghost sg-btn--symbol"
    aria-label={symbol}
    data-tip={knopf}
    onclick={() => dialog?.showModal()}
  >
    <Icon fuer={knopf} />
  </button>
{:else}
  <button type="button" class="sg-btn sg-btn--secondary" onclick={() => dialog?.showModal()}>
    <Icon fuer={knopf} />{knopf}
  </button>
{/if}

<dialog bind:this={dialog} aria-labelledby={`${id}-titel`} aria-describedby={`${id}-text`}>
  <h2 id={`${id}-titel`}>{titel}</h2>
  <p id={`${id}-text`}>{text}</p>
  <form
    method="POST"
    {action}
    class="knoepfe"
    use:enhance={() =>
      async ({ update }) => {
        dialog?.close();
        await update();
      }}
  >
    {@render children?.()}
    <button type="button" class="sg-btn sg-btn--secondary" onclick={() => dialog?.close()}>
      <Icon fuer="Abbrechen" />Abbrechen
    </button>
    <button class="sg-btn sg-btn--danger"><Icon fuer={bestaetigen} /> {bestaetigen}</button>
  </form>
</dialog>

<style>
  dialog {
    border: 0;
    border-radius: var(--radius-xl);
    padding: var(--space-5);
    max-width: min(480px, calc(100vw - 2 * var(--space-4)));
    box-shadow: var(--shadow-menu);
  }
  dialog::backdrop {
    background: var(--overlay);
  }
  h2 {
    margin: 0 0 var(--space-2);
  }
  p {
    margin: 0 0 var(--space-4);
    color: var(--ink-secondary);
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: var(--space-2);
  }
</style>
