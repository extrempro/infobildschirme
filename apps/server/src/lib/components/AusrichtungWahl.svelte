<script lang="ts">
  // Choice of an alignment (from 0.86.0): native radio buttons as a segmented row, each with
  // icon and word. Works with `bind:wert` (page editor) and as plain form field (notes).
  import Icon from '#lib/components/Icon.svelte';
  import type { IconName } from '#lib/icons.ts';

  let {
    name,
    legende,
    optionen,
    wert = $bindable(),
    hinweis,
  }: {
    name: string;
    legende: string;
    optionen: readonly { wert: string; text: string; icon: IconName }[];
    wert: string;
    /** Short help under the choice. */
    hinweis?: string;
  } = $props();
  const hilfe = $derived(`${name}-hilfe`);
</script>

<fieldset class="wahl" aria-describedby={hinweis ? hilfe : undefined}>
  <legend class="sg-field__label">{legende}</legend>
  <div class="reihe">
    {#each optionen as o (o.wert)}
      <label class="option">
        <input type="radio" {name} value={o.wert} bind:group={wert} />
        <span class="inhalt"><Icon name={o.icon} />{o.text}</span>
      </label>
    {/each}
  </div>
  {#if hinweis}<span class="sg-meta" id={hilfe}>{hinweis}</span>{/if}
</fieldset>

<style>
  .wahl {
    border: 0;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    min-width: 0;
  }
  .wahl legend {
    margin-bottom: var(--space-1);
  }
  .reihe {
    display: inline-flex;
    flex-wrap: wrap;
    gap: var(--space-1);
    padding: var(--space-1);
    border-radius: var(--radius-pill);
    background: var(--surface-subtle);
    width: fit-content;
    max-width: 100%;
  }
  .option {
    position: relative;
    display: inline-flex;
  }
  .option input {
    position: absolute;
    inset: 0;
    opacity: 0;
    margin: 0;
    cursor: pointer;
  }
  .inhalt {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--size-touch);
    padding: 0 var(--space-3);
    border-radius: var(--radius-pill);
    color: var(--ink-secondary);
    font-weight: 500;
    white-space: nowrap;
  }
  .option input:checked + .inhalt {
    background: var(--surface-card);
    color: var(--ink);
    font-weight: 600;
    box-shadow: var(--shadow-float);
  }
  .option input:focus-visible + .inhalt {
    outline: 3px solid var(--accent);
    outline-offset: 2px;
  }
  @media (forced-colors: active) {
    .option input:checked + .inhalt {
      outline: 2px solid CanvasText;
    }
  }
</style>
