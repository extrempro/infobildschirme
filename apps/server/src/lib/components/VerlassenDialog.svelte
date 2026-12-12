<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  // The question before leaving a page with unsaved changes or a running upload (0.56.0).
  import { schutz } from '#lib/verlassen.svelte.ts';

  let dialog: HTMLDialogElement | undefined = $state();
  $effect(() => {
    if (schutz.offen && dialog && !dialog.open) dialog.showModal();
    if (!schutz.offen && dialog?.open) dialog.close();
  });
</script>

<dialog
  bind:this={dialog}
  aria-labelledby="verlassen-titel"
  aria-describedby="verlassen-text"
  onclose={() => schutz.bleiben()}
  data-testid="verlassen-dialog"
>
  <h2 id="verlassen-titel">Seite verlassen?</h2>
  <p id="verlassen-text">{schutz.offen?.text}</p>
  <div class="knoepfe">
    <button type="button" class="sg-btn sg-btn--secondary" onclick={() => schutz.verlassen()}>
      <Icon fuer="Verlassen" />Verlassen
    </button>
    <!-- svelte-ignore a11y_autofocus -->
    <button type="button" class="sg-btn sg-btn--primary" autofocus onclick={() => schutz.bleiben()}>
      <Icon fuer="Bleiben" />Bleiben
    </button>
  </div>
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
