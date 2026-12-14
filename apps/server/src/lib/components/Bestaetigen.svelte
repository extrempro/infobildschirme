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
    art = 'gefahr',
    warnung,
    gesperrt = false,
    fertig,
    children,
  }: {
    knopf: string;
    titel: string;
    text: string;
    bestaetigen: string;
    action: string;
    /** Icon only (repeating row action): full name for screen readers. */
    symbol?: string;
    /**
     * „gefahr“ (default): red confirm button for deleting, restarting …; „normal“ for saving a
     * choice (design rule: red only for what is dangerous).
     */
    art?: 'gefahr' | 'normal';
    /** Warning shown above the buttons, e.g. depending on a choice in the dialog. */
    warnung?: string;
    /** Opening button disabled, e.g. nothing in the selection can be deleted. */
    gesperrt?: boolean;
    /** Called with the result before the page updates, e.g. for a toast. */
    fertig?: (r: { type: string; data?: Record<string, unknown> }) => void;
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
  <button
    type="button"
    class="sg-btn sg-btn--secondary"
    disabled={gesperrt}
    onclick={() => dialog?.showModal()}
  >
    <Icon fuer={knopf} />{knopf}
  </button>
{/if}

<dialog bind:this={dialog} aria-labelledby={`${id}-titel`} aria-describedby={`${id}-text`}>
  <h2 id={`${id}-titel`}>{titel}</h2>
  <p id={`${id}-text`}>{text}</p>
  <!-- A confirmation loses nothing when left: cancelling is a decision, so the dialog's
       form stays out of the leave guard (otherwise hidden fields such as a selection made
       after cancelling would count as unsaved changes). -->
  <form
    method="POST"
    {action}
    data-ohne-schutz
    use:enhance={() =>
      async ({ result, update }) => {
        dialog?.close();
        fertig?.(result);
        await update();
      }}
  >
    <!-- Fields of the dialog stand above the buttons, never in their row. -->
    <div class="felder">{@render children?.()}</div>
    {#if warnung}
      <div class="sg-notice sg-notice--warn warnung" role="status">
        <span><strong>Achtung:</strong> {warnung}</span>
      </div>
    {/if}
    <div class="knoepfe">
      <button type="button" class="sg-btn sg-btn--secondary" onclick={() => dialog?.close()}>
        <Icon fuer="Abbrechen" />Abbrechen
      </button>
      <button class={`sg-btn ${art === 'gefahr' ? 'sg-btn--danger' : 'sg-btn--primary'}`}>
        <Icon fuer={bestaetigen} />{bestaetigen}
      </button>
    </div>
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
  .felder:not(:has(> :not(input[type='hidden']))) {
    display: none;
  }
  .felder {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    margin-bottom: var(--space-4);
  }
  .warnung {
    margin: 0 0 var(--space-4);
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: var(--space-2);
  }
</style>
