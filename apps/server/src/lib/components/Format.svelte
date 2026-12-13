<script lang="ts">
  // Screen format (from 0.87.0): icon with a short word. „chip“ in lists and cards, „wort“
  // inline (radios, toggles), „symbol“ only in tight repeating cells: icon with full name for
  // screen readers and as tooltip.
  import Icon from '#lib/components/Icon.svelte';
  import { FORMAT_ICON, FORMAT_NAME, FORMAT_WORT, type FormatArt } from '#lib/bildformat.ts';

  let {
    art,
    variante = 'chip',
    zusatz,
    gedreht = false,
    lang = false,
    text,
  }: {
    art: FormatArt;
    variante?: 'chip' | 'wort' | 'symbol';
    /** Added after the word, e.g. „90°“. */
    zusatz?: string;
    /** Portrait mounted turned (pairing). */
    gedreht?: boolean;
    /** Full name („Querformat“) instead of the short word: for choices in forms. */
    lang?: boolean;
    /** Own text instead of the word (e.g. the mounting in pairing). */
    text?: string;
  } = $props();
  const icon = $derived(gedreht ? 'formatgedreht' : FORMAT_ICON[art]);
  const basis = $derived(text ?? (lang ? FORMAT_NAME[art] : FORMAT_WORT[art]));
  const wort = $derived(zusatz ? `${basis} · ${zusatz}` : basis);
</script>

{#if variante === 'symbol'}
  <span class="format symbol" role="img" aria-label={FORMAT_NAME[art]} data-tip={FORMAT_NAME[art]}>
    <Icon name={icon} />
  </span>
{:else}
  <span class={`format ${variante}`} data-format={art}>
    <Icon name={icon} groesse={variante === 'chip' ? 16 : 18} />{wort}
  </span>
{/if}

<style>
  .format {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    white-space: nowrap;
  }
  .chip {
    padding: 0 var(--space-2) 0 6px;
    border-radius: var(--radius-pill);
    background: var(--surface-subtle);
    color: var(--ink);
    font-size: var(--type-chip-size);
    font-weight: 600;
    line-height: 1.6;
    vertical-align: middle;
  }
  .wort {
    gap: var(--space-2);
  }
  .symbol {
    color: var(--ink-secondary);
  }
</style>
