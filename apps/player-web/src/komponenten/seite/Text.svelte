<script lang="ts">
  // Text zone (a note by hand): line above, title, text, closing line. Long titles step
  // down in size instead of being cut (design rules); never on top of an image.
  import type { Zone } from '@infobildschirme/manifest';

  let { zone }: { zone: Extract<Zone, { art: 'text' }> } = $props();
  const stufe = $derived(zone.titel.length <= 28 ? 1 : zone.titel.length <= 60 ? 0.78 : 0.62);
</script>

<div class="text" data-testid="zone-text">
  {#if zone.oberzeile}<p class="ober">{zone.oberzeile}</p>{/if}
  <h2 class="titel" style:--stufe={stufe}>{zone.titel}</h2>
  {#if zone.text}<p class="fliess">{zone.text}</p>{/if}
  {#if zone.hinweis}<p class="hinweis">{zone.hinweis}</p>{/if}
</div>

<style>
  .text {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: calc(24 * var(--px));
    padding: max(5cqh, calc(40 * var(--px))) max(6cqw, calc(48 * var(--px)));
    overflow: hidden;
    background: var(--screen-ground);
    color: var(--screen-ink);
  }
  p,
  h2 {
    margin: 0;
  }
  .ober {
    color: var(--screen-accent);
    font-weight: 700;
    font-size: calc(32 * var(--px));
    letter-spacing: 0.06em;
    text-transform: uppercase;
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
    font-size: max(calc(30 * var(--px)), min(calc(44 * var(--px)), 4.2cqw));
    line-height: 1.35;
    max-width: 36em;
  }
  .hinweis {
    font-weight: 700;
    font-size: max(calc(30 * var(--px)), min(calc(40 * var(--px)), 3.8cqw));
    border-left: calc(6 * var(--px)) solid var(--screen-accent);
    padding-left: calc(18 * var(--px));
  }
</style>
