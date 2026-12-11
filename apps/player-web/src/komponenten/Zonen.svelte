<script lang="ts">
  // Layout of the screen (spec 7.3): main zone with the playlist, side and foot zone. Each
  // zone is a size container, so templates measure in the zone (--px follows 100cqmin).
  import type { FussZone, Layout, Manifest, SeiteZone } from '@infobildschirme/manifest';
  import { setContext, type Snippet } from 'svelte';
  import { WEB_IM_FUSS } from '../lib/zonen.ts';
  import Fuss from './zonen/Fuss.svelte';
  import Seite from './zonen/Seite.svelte';

  let {
    manifest,
    layout,
    jetzt,
    logo,
    children,
  }: {
    manifest: Manifest;
    layout: Layout;
    jetzt: Date;
    logo: string | null;
    children: Snippet;
  } = $props();

  const hoch = $derived(manifest.bildschirm.ausrichtung === 'hoch');
  const zonen = $derived(layout.zonen as readonly { id: string }[]);
  const seite = $derived((zonen.find((z) => z.id === 'seite') as SeiteZone | undefined) ?? null);
  const fuss = $derived((zonen.find((z) => z.id === 'fuss') as FussZone | undefined) ?? null);
  // The address stands once: in the foot, not again at the foot of a template.
  setContext(WEB_IM_FUSS, () => fuss?.web === true);
</script>

<div class={`zonen zonen--${layout.art}`} class:hoch data-testid="zonen" data-layout={layout.art}>
  <div class="zone haupt" data-testid="zone-haupt">{@render children()}</div>
  {#if seite}
    <div class="zone seite"><Seite {manifest} inhalt={seite.inhalt} {jetzt} /></div>
  {/if}
  {#if fuss}
    <div class="zone fuss"><Fuss {manifest} zone={fuss} {jetzt} {logo} /></div>
  {/if}
</div>

<style>
  .zonen {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template-areas: 'haupt';
    grid-template-columns: 100%;
    grid-template-rows: 100%;
    background: var(--screen-ground);
  }
  .zone {
    position: relative;
    container-type: size;
    overflow: hidden;
    min-width: 0;
    min-height: 0;
  }
  .haupt {
    grid-area: haupt;
  }
  .seite {
    grid-area: seite;
  }
  .fuss {
    grid-area: fuss;
  }
  /* Side and foot keep the screen's scale (the main zone scales with its own size). */
  .seite,
  .fuss {
    --px: calc(100vmin / 1080);
  }
  /* Landscape */
  .zonen--vollbild_fuss {
    grid-template-areas: 'haupt' 'fuss';
    grid-template-rows: 1fr 12%;
  }
  .zonen--seitenleiste {
    grid-template-areas: 'haupt seite' 'fuss fuss';
    grid-template-columns: 1fr 32%;
    grid-template-rows: 1fr 12%;
  }
  .zonen--geteilt {
    grid-template-areas: 'haupt seite' 'fuss fuss';
    grid-template-columns: 1fr 1fr;
    grid-template-rows: 1fr 12%;
  }
  /* Portrait: zones stacked */
  .hoch.zonen--vollbild_fuss {
    grid-template-rows: 1fr 9%;
  }
  .hoch.zonen--seitenleiste,
  .hoch.zonen--geteilt {
    grid-template-areas: 'haupt' 'seite' 'fuss';
    grid-template-columns: 100%;
  }
  .hoch.zonen--seitenleiste {
    grid-template-rows: 1fr 30% 9%;
  }
  .hoch.zonen--geteilt {
    grid-template-rows: 1fr 1fr 9%;
  }
  .hoch .seite :global(.seite) {
    border-left: 0;
    border-top: calc(4 * var(--px)) solid var(--screen-accent);
  }
</style>
