<script lang="ts">
  // Slide „Seite“ (from 0.54.0): a fixed grid of zones. On portrait screens the zones stand
  // one under the other. Every zone is a size container; blocks adapt to it (narrow: list,
  // wide: with image). Text keeps the screen's scale (minimum size after reading distance).
  import type { Manifest, SeiteFolie } from '@infobildschirme/manifest';
  import { RASTER_ZONEN } from '@infobildschirme/manifest';
  import { seitenProduktionen } from '../../lib/seite.ts';
  import Zone from './Zone.svelte';

  let {
    folie,
    manifest,
    hoch,
    logo,
    jetzt,
    dauer_ms,
  }: {
    folie: SeiteFolie;
    manifest: Manifest;
    hoch: boolean;
    logo: string | null;
    jetzt: Date;
    dauer_ms: number;
  } = $props();

  const ids = $derived(RASTER_ZONEN[folie.raster]);
  const ohne = $derived(seitenProduktionen(folie.zonen));
</script>

<div
  class={`folie-seite raster-${folie.raster}`}
  class:hoch
  data-testid="folie-seite"
  data-raster={folie.raster}
>
  {#each folie.zonen as zone, i (i)}
    <div class={`zone ${ids[i]}`} data-testid={`zone-${ids[i]}`} data-art={zone.art}>
      <Zone
        {zone}
        {manifest}
        {logo}
        {jetzt}
        {dauer_ms}
        {ohne}
        gross={folie.raster === 'vollbild'}
      />
    </div>
  {/each}
</div>

<style>
  .folie-seite {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template-areas: 'haupt';
    grid-template-columns: 100%;
    grid-template-rows: 100%;
    background: var(--screen-ground);
    color: var(--screen-ink);
  }
  .zone {
    position: relative;
    container-type: size;
    overflow: hidden;
    min-width: 0;
    min-height: 0;
    --px: calc(100vmin / 1080);
  }
  .haupt {
    grid-area: haupt;
  }
  .zone.seite {
    grid-area: seite;
  }
  .links {
    grid-area: links;
  }
  .rechts {
    grid-area: rechts;
  }
  .fuss {
    grid-area: fuss;
  }
  /* landscape */
  .raster-fuss {
    grid-template-areas: 'haupt' 'fuss';
    grid-template-rows: 88% 12%;
  }
  .raster-seite {
    grid-template-areas: 'haupt seite';
    grid-template-columns: 68% 32%;
  }
  .raster-halb {
    grid-template-areas: 'links rechts';
    grid-template-columns: 50% 50%;
  }
  .raster-seite_fuss {
    grid-template-areas: 'haupt seite' 'fuss fuss';
    grid-template-columns: 68% 32%;
    grid-template-rows: 88% 12%;
  }
  /* portrait: stacked */
  .hoch.raster-fuss {
    grid-template-rows: 91% 9%;
  }
  .hoch.raster-seite {
    grid-template-areas: 'haupt' 'seite';
    grid-template-columns: 100%;
    grid-template-rows: 60% 40%;
  }
  .hoch.raster-halb {
    grid-template-areas: 'links' 'rechts';
    grid-template-columns: 100%;
    grid-template-rows: 50% 50%;
  }
  .hoch.raster-seite_fuss {
    grid-template-areas: 'haupt' 'seite' 'fuss';
    grid-template-columns: 100%;
    grid-template-rows: 55% 36% 9%;
  }
</style>
