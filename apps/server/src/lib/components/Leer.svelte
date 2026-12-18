<script lang="ts">
  // An empty list: one sentence what is missing, and – where the person may – the action that
  // fills it (usability 12/2026). The same action also stands in the title row.
  import type { Snippet } from 'svelte';

  let { text, children }: { text: string; children?: Snippet } = $props();
</script>

<div class="sg-notice sg-notice--info leer" data-testid="leer">
  <span>{text}</span>
  {@render children?.()}
</div>

<style>
  /* Same distance to what follows as a card (12/2026). */
  .leer {
    margin-bottom: var(--space-4);
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
  }
</style>
