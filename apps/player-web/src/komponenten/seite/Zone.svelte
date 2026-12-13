<script lang="ts">
  // One zone of a page: medium, text, live block or the foot strip.
  import type { Manifest, Zone } from '@infobildschirme/manifest';
  import { heuteBaustein } from '../../lib/seite.ts';
  import { medienUrl } from '../../lib/wiedergabe.ts';
  import Heute from '../vorlagen/Heute.svelte';
  import Fuss from './Fuss.svelte';
  import Liste from './Liste.svelte';
  import Premiere from './Premiere.svelte';
  import Produktion from './Produktion.svelte';
  import Text from './Text.svelte';
  import Woche from './Woche.svelte';

  let {
    zone,
    manifest,
    logo,
    jetzt,
    dauer_ms,
    gross = false,
    ohne = [],
  }: {
    zone: Zone;
    manifest: Manifest;
    logo: string | null;
    jetzt: Date;
    dauer_ms: number;
    /** The zone fills the screen (grid „Vollbild“). */
    gross?: boolean;
    /** Productions of the other zones (the foot leaves out their performance, from 0.86.0). */
    ohne?: readonly string[];
  } = $props();

  // Lists follow the minute, not the second.
  const minute = $derived(new Date(Math.floor(jetzt.getTime() / 60_000) * 60_000));
</script>

{#if zone.art === 'medium'}
  {#if zone.medium === 'video'}
    <video class="medium" src={medienUrl(zone.datei)} autoplay muted playsinline loop></video>
  {:else}
    <img class="medium" src={medienUrl(zone.datei)} alt="" />
  {/if}
{:else if zone.art === 'text'}
  <Text {zone} />
{:else if zone.art === 'fuss'}
  <Fuss {manifest} {zone} {jetzt} {logo} {ohne} />
{:else if zone.baustein === 'produktion'}
  <Produktion {manifest} produktion={zone.produktion} jetzt={minute} />
{:else if zone.baustein === 'termine'}
  <Liste {manifest} {zone} jetzt={minute} />
{:else if zone.baustein === 'premiere'}
  <Premiere {manifest} {zone} jetzt={minute} />
{:else if zone.baustein === 'heute'}
  {#if gross}
    <!-- full screen: as the former template „Heute im Spielplan“ -->
    <Heute
      daten={heuteBaustein(manifest, zone, minute)}
      hoch={manifest.bildschirm.ausrichtung === 'hoch'}
      zeitzone={manifest.bildschirm.zeitzone}
      {dauer_ms}
    />
  {:else}
    <Liste {manifest} {zone} jetzt={minute} />
  {/if}
{:else}
  <Woche {manifest} {zone} jetzt={minute} />
{/if}

<style>
  .medium {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
</style>
