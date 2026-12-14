<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import { hilfe } from '#lib/hilfe.svelte.ts';

  // „i“ next to a card heading: opens the matching handbook topic in the side panel.
  let { thema, name }: { thema: string; name: string } = $props();
  const offen = $derived(hilfe.thema === thema);
</script>

<button
  type="button"
  class="sg-btn sg-btn--ghost sg-btn--symbol hilfe"
  class:offen
  aria-label={`Hilfe: ${name}`}
  aria-expanded={offen}
  aria-controls="hilfe-panel"
  data-tip="Hilfe"
  data-hilfe={thema}
  onclick={(e) =>
    offen ? hilfe.schliessen() : hilfe.oeffnen(thema, e.currentTarget as HTMLElement)}
>
  <Icon name="info" />
</button>

<style>
  .hilfe {
    color: var(--ink-muted);
    vertical-align: middle;
  }
  .hilfe.offen {
    color: var(--accent-strong);
    background: var(--accent-soft);
  }
</style>
