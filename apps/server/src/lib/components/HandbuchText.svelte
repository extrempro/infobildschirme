<script lang="ts">
  import type { Block, Inline } from '#lib/handbuch/text.ts';

  // Renders a handbook topic from its blocks (never raw HTML).
  let { bloecke, ebene = 3 }: { bloecke: Block[]; ebene?: 2 | 3 } = $props();
</script>

{#snippet zeile(teile: Inline[])}
  {#each teile as t, i (i)}
    {#if t.art === 'fett'}<strong>{t.text}</strong>
    {:else if t.art === 'code'}<code>{t.text}</code>
    {:else if t.art === 'link'}<a href={t.href}>{t.text}</a>
    {:else}{t.text}{/if}
  {/each}
{/snippet}

<div class="handbuch-text">
  {#each bloecke as b, i (i)}
    {#if b.art === 'titel'}
      {#if ebene === 2}<h2>{@render zeile(b.inhalt)}</h2>{:else}<h3>
          {@render zeile(b.inhalt)}
        </h3>{/if}
    {:else if b.art === 'schritte'}
      <ol>
        {#each b.punkte as p, j (j)}<li>{@render zeile(p)}</li>{/each}
      </ol>
    {:else if b.art === 'liste'}
      <ul>
        {#each b.punkte as p, j (j)}<li>{@render zeile(p)}</li>{/each}
      </ul>
    {:else if b.art === 'gut'}
      <p class="gut">{@render zeile(b.inhalt)}</p>
    {:else}
      <p>{@render zeile(b.inhalt)}</p>
    {/if}
  {/each}
</div>

<style>
  .handbuch-text {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    line-height: 1.6;
    color: var(--ink-secondary);
  }
  .handbuch-text :is(h2, h3) {
    margin: var(--space-2) 0 0;
    color: var(--ink);
    font-size: 1.05rem;
  }
  .handbuch-text :is(p, ol, ul) {
    margin: 0;
  }
  .handbuch-text code {
    font-family: var(--font-mono);
    background: var(--surface-subtle);
    border-radius: var(--radius-sm);
    padding: 0 0.25em;
    overflow-wrap: anywhere;
  }
  .handbuch-text :is(ol, ul) {
    padding-left: 1.4em;
  }
  .gut {
    background: var(--surface-subtle);
    border-radius: var(--radius-md);
    padding: var(--space-3);
  }
</style>
