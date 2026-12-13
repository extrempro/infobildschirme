<script lang="ts">
  // „Hinweis“ (from 0.76.0): a short note of the staff – symbol, title, text – in the house
  // design. Long titles step down in size instead of being cut (design rules); no images.
  import type { HinweisFolie } from '@infobildschirme/manifest';
  import Piktogramm from '../wegweiser/Piktogramm.svelte';

  let { folie, hoch }: { folie: HinweisFolie; hoch: boolean } = $props();
  const stufe = $derived(folie.titel.length <= 28 ? 1 : folie.titel.length <= 52 ? 0.78 : 0.62);
</script>

<div
  class={`hinweis quer-${folie.ausrichtung ?? 'links'} senkrecht-${folie.senkrecht ?? 'mitte'}`}
  class:hoch
  data-testid="hinweis"
  data-ausrichtung={folie.ausrichtung ?? 'links'}
  data-senkrecht={folie.senkrecht ?? 'mitte'}
>
  {#if folie.symbol}
    <div class="symbol-feld"><Piktogramm art={folie.symbol} an={true} /></div>
  {/if}
  <div class="text">
    <h2 class="titel" style:--stufe={stufe}>{folie.titel}</h2>
    {#if folie.text}<p class="fliess">{folie.text}</p>{/if}
  </div>
</div>

<style>
  .hinweis {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    gap: max(4cqw, calc(48 * var(--px)));
    padding: max(5cqh, calc(40 * var(--px))) max(6cqw, calc(64 * var(--px)));
    overflow: hidden;
    background: var(--screen-ground);
    color: var(--screen-ink);
    container-type: size;
  }
  .hinweis.hoch {
    flex-direction: column;
    justify-content: center;
    align-items: flex-start;
  }
  .symbol-feld {
    --symbol-groesse: min(28cqh, calc(320 * var(--px)));
    flex: none;
    border-right: calc(6 * var(--px)) solid var(--screen-accent);
    padding-right: max(4cqw, calc(48 * var(--px)));
  }
  .hoch .symbol-feld {
    --symbol-groesse: min(22cqw, calc(280 * var(--px)));
    border-right: 0;
    border-bottom: calc(6 * var(--px)) solid var(--screen-accent);
    padding: 0 0 calc(32 * var(--px));
  }
  .text {
    display: flex;
    flex-direction: column;
    gap: calc(24 * var(--px));
    min-width: 0;
  }
  h2,
  p {
    margin: 0;
  }
  .titel {
    font-family: var(--type-screen-title-family);
    font-weight: var(--type-screen-title-weight);
    line-height: 1.05;
    font-size: max(calc(48 * var(--px)), min(calc(112 * var(--px)), 11cqw) * var(--stufe));
    overflow-wrap: break-word;
    hyphens: auto;
  }
  .fliess {
    font-size: max(calc(30 * var(--px)), min(calc(48 * var(--px)), 4.4cqw));
    line-height: 1.35;
    max-width: 32em;
  }
  /* Alignment (from 0.86.0); missing = left, middle. Landscape: symbol and text side by side,
     the group moves; portrait: one under the other. */
  .quer-mitte {
    justify-content: center;
    text-align: center;
  }
  .quer-rechts {
    justify-content: flex-end;
    text-align: right;
  }
  .senkrecht-oben {
    align-items: flex-start;
  }
  .senkrecht-unten {
    align-items: flex-end;
  }
  .hinweis.hoch.quer-links {
    align-items: flex-start;
  }
  .hinweis.hoch.quer-mitte {
    align-items: center;
  }
  .hinweis.hoch.quer-rechts {
    align-items: flex-end;
  }
  .hinweis.hoch.senkrecht-oben {
    justify-content: flex-start;
  }
  .hinweis.hoch.senkrecht-mitte {
    justify-content: center;
  }
  .hinweis.hoch.senkrecht-unten {
    justify-content: flex-end;
  }
  .quer-mitte .fliess {
    margin-inline: auto;
  }
  .quer-rechts .fliess {
    margin-left: auto;
  }
</style>
