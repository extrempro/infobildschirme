<script lang="ts">
  // Band with the notes running now (spec 7.4), above the foot strip over every slide:
  // symbol, title and text on the screen's ground with an accent line. Several notes take
  // turns (a cut, no movement); „1 / 2“ says there are more.
  import type { Hinweis } from '@infobildschirme/manifest';
  import { onMount } from 'svelte';
  import Piktogramm from './wegweiser/Piktogramm.svelte';

  let { hinweise, hoch }: { hinweise: Hinweis[]; hoch: boolean } = $props();

  /** Time per note when several take turns. */
  const WECHSEL_MS = 8000;
  let schritt = $state(0);
  const index = $derived(hinweise.length > 0 ? schritt % hinweise.length : 0);
  const h = $derived(hinweise[index]);
  const stufe = $derived(!h ? 1 : h.titel.length <= 40 ? 1 : h.titel.length <= 60 ? 0.85 : 0.72);

  onMount(() => {
    const t = setInterval(() => (schritt += 1), WECHSEL_MS);
    return () => clearInterval(t);
  });
</script>

{#if h}
  <div class="band" class:hoch data-testid="hinweis-band" data-hinweis={h.id}>
    {#if h.symbol}
      <div class="symbol"><Piktogramm art={h.symbol} an={true} /></div>
    {/if}
    <div class="text">
      <p class="titel" style:--stufe={stufe}>{h.titel}</p>
      {#if h.text}<p class="fliess">{h.text}</p>{/if}
    </div>
    {#if hinweise.length > 1}
      <p class="zaehler" data-testid="band-zaehler">{index + 1} / {hinweise.length}</p>
    {/if}
  </div>
{/if}

<style>
  .band {
    display: flex;
    align-items: center;
    gap: calc(32 * var(--px));
    padding: calc(22 * var(--px)) max(5vw, calc(54 * var(--px)));
    background: var(--screen-ground);
    color: var(--screen-ink);
    border-top: calc(10 * var(--px)) solid var(--screen-accent);
  }
  .band.hoch {
    align-items: flex-start;
    gap: calc(24 * var(--px));
    padding: calc(26 * var(--px)) max(7vw, calc(40 * var(--px)));
  }
  .symbol {
    --symbol-groesse: calc(84 * var(--px));
    flex: none;
  }
  .hoch .symbol {
    --symbol-groesse: calc(72 * var(--px));
  }
  .text {
    display: flex;
    flex-direction: column;
    gap: calc(6 * var(--px));
    min-width: 0;
    flex: 1;
  }
  p {
    margin: 0;
  }
  .titel {
    font-family: var(--type-screen-title-family);
    font-weight: var(--type-screen-title-weight);
    font-size: calc(52 * var(--px) * var(--stufe));
    line-height: 1.1;
    overflow-wrap: break-word;
    hyphens: auto;
  }
  .fliess {
    font-size: calc(34 * var(--px));
    line-height: 1.3;
  }
  .hoch .titel {
    font-size: calc(46 * var(--px) * var(--stufe));
  }
  .hoch .fliess {
    font-size: calc(30 * var(--px));
  }
  .zaehler {
    flex: none;
    font-size: calc(28 * var(--px));
    font-variant-numeric: tabular-nums;
    opacity: 0.75;
  }
</style>
