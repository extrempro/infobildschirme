<script lang="ts">
  // Legend of the day bars (spec 9.1); the dashed entry only while adding or changing.
  let { ebenen, entwurf = false }: { ebenen: Record<string, string>; entwurf?: boolean } = $props();
  const REIHE = ['fest', 'spielplan', 'sonder', 'ausnahme', 'abschaltzeit', 'rueckfall'];
</script>

<ul class="legende" aria-label="Legende">
  {#each REIHE as e (e)}
    <li><span class={`farbe ebene-${e}`} aria-hidden="true"></span>{ebenen[e]}</li>
  {/each}
  {#if entwurf}
    <li><span class="farbe entwurf" aria-hidden="true"></span>Neu oder geändert</li>
  {/if}
</ul>

<style>
  .legende {
    list-style: none;
    padding: 0;
    margin: 0 0 var(--space-3);
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-4);
    font-size: var(--type-meta-size);
    line-height: var(--type-meta-line);
    color: var(--ink-secondary);
  }
  .legende li {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .farbe {
    display: inline-block;
    width: 14px;
    height: 14px;
    border-radius: var(--radius-sm);
  }
  .entwurf {
    outline: 2px dashed var(--accent);
    outline-offset: -2px;
    background: var(--accent-soft);
  }
  .ebene-fest {
    background: var(--accent-soft);
  }
  .ebene-spielplan {
    background: var(--success-soft);
  }
  .ebene-sonder {
    background: var(--kind-image-soft);
  }
  .ebene-ausnahme {
    background: var(--warning-soft);
  }
  .ebene-abschaltzeit {
    background: repeating-linear-gradient(
      135deg,
      var(--line-control) 0 3px,
      var(--surface-subtle) 3px 6px
    );
  }
  .ebene-rueckfall {
    background: var(--surface-card);
    box-shadow: inset 0 0 0 1px var(--line-field);
  }
</style>
