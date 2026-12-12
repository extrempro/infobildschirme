<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  // A checksum, shortened (from 0.56.0): start and end visible, the whole value for screen
  // readers and on „Kopieren“.
  import { toast } from '#lib/toast.svelte.ts';

  let { wert }: { wert: string } = $props();
  const kurz = $derived(wert.length > 12 ? `${wert.slice(0, 4)}…${wert.slice(-4)}` : wert);

  async function kopieren() {
    try {
      await navigator.clipboard.writeText(wert);
      toast.show('Prüfsumme kopiert.');
    } catch {
      toast.show('Kopieren ging nicht. Die ganze Prüfsumme steht auf der Detailseite.');
    }
  }
</script>

<span class="pruefsumme">
  <code aria-hidden="true" title={wert}>{kurz}</code><span class="vh">{wert}</span>
  <button
    type="button"
    class="kopieren"
    onclick={kopieren}
    aria-label={`Kopieren: Prüfsumme ${kurz}`}
  >
    <Icon name="copy" groesse={16} />Kopieren
  </button>
</span>

<style>
  .pruefsumme {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }
  .kopieren {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    min-height: var(--size-touch);
    padding: 0 var(--space-3);
    border: 1px solid var(--line-control);
    border-radius: var(--radius-md);
    background: var(--surface-card);
    color: var(--ink);
    font: inherit;
    font-size: var(--type-meta-size);
    cursor: pointer;
  }
  .kopieren:focus-visible {
    outline: 3px solid var(--accent);
    outline-offset: 2px;
  }
</style>
