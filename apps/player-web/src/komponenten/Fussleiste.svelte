<script lang="ts">
  // Foot strip of the playlist (from 0.88.0): three places – left, middle, right – that stay
  // while the slides change. No wrapping, no motion.
  import type { FussInhalt, Fussleiste, Manifest } from '@infobildschirme/manifest';
  import { fussVorstellung, type FolienBezug } from '../lib/fussleiste.ts';
  import { onMount } from 'svelte';
  import { jetzt as uhrJetzt } from '../lib/uhr.ts';
  import { uhrzeit } from '../lib/wiedergabe.ts';
  import WebAdresse from './vorlagen/WebAdresse.svelte';
  import Zeichen from './Zeichen.svelte';

  let {
    fuss,
    manifest,
    logo,
    bezug,
    hoch,
  }: {
    fuss: Fussleiste;
    manifest: Manifest;
    logo: string | null;
    bezug: FolienBezug;
    hoch: boolean;
  } = $props();

  const PLATZ = ['links', 'mitte', 'rechts'] as const;
  // own second clock: the slides only follow the clock every 15 s
  let jetzt = $state(uhrJetzt());
  onMount(() => {
    const takt = setInterval(() => (jetzt = uhrJetzt()), 1000);
    return () => clearInterval(takt);
  });
  const tz = $derived(manifest.bildschirm.zeitzone);
  const minute = $derived(Math.floor(jetzt.getTime() / 60_000));
  const vorstellung = $derived(
    fuss.plaetze.includes('vorstellung')
      ? fussVorstellung(manifest, new Date(minute * 60_000), bezug)
      : null,
  );
  const datum = $derived(
    new Intl.DateTimeFormat('de-DE', {
      weekday: 'short',
      day: 'numeric',
      month: 'numeric',
      timeZone: tz,
    }).format(jetzt),
  );
  const web = $derived(manifest.darstellung?.fuss ?? null);
</script>

{#snippet inhalt(art: FussInhalt)}
  {#if art === 'logo' && logo}
    <span class="logo"><Zeichen quelle={logo} /></span>
  {:else if art === 'uhr'}
    <p class="uhr" data-testid="fussleiste-uhr">
      <time datetime={jetzt.toISOString()}>{uhrzeit(jetzt, tz)}</time>
      <span class="datum">{datum}</span>
    </p>
  {:else if art === 'vorstellung' && vorstellung}
    <p class="vorstellung" data-testid="fussleiste-vorstellung">
      <span class="wann">{vorstellung.wann}</span>
      <span class="titel">{vorstellung.titel}</span>
      {#if vorstellung.ort && !hoch}<span class="ort">{vorstellung.ort}</span>{/if}
    </p>
  {:else if art === 'adresse' && web}
    <WebAdresse adresse={web} qr={manifest.darstellung?.qr === true} klein />
  {/if}
{/snippet}

<footer class="fussleiste" class:hoch data-testid="fussleiste">
  {#each fuss.plaetze as art, i (i)}
    <div class={`platz ${PLATZ[i]}`} data-platz={PLATZ[i]} data-inhalt={art}>
      {@render inhalt(art)}
    </div>
  {/each}
</footer>

<style>
  .fussleiste {
    position: absolute;
    inset: 0;
    display: grid;
    /* sides equal, so the middle stays centred; clock and logo never shrink below their width */
    grid-template-columns: minmax(min-content, 1fr) minmax(min-content, auto) minmax(
        min-content,
        1fr
      );
    align-items: center;
    gap: calc(40 * var(--px));
    padding: calc(12 * var(--px)) calc(64 * var(--px));
    overflow: hidden;
    background: var(--screen-ground);
    color: var(--screen-ink);
    border-top: calc(4 * var(--px)) solid var(--screen-accent);
    font-size: calc(32 * var(--px));
    line-height: 1.2;
    container-type: size;
    /* inside the strip the scale stays the screen's (not the strip's short edge) */
    --px: calc(100vmin / 1080);
    --qr-max: calc(100cqh - 24 * var(--px));
  }
  .platz {
    display: flex;
    align-items: center;
    min-width: 0;
    height: 100%;
    overflow: hidden;
    white-space: nowrap;
  }
  .links {
    justify-content: flex-start;
  }
  .mitte {
    justify-content: center;
  }
  .rechts {
    justify-content: flex-end;
  }
  p {
    margin: 0;
  }
  .logo {
    display: flex;
    height: 70%;
  }
  .logo :global(*) {
    height: 100%;
    width: auto;
  }
  .uhr {
    display: flex;
    align-items: baseline;
    gap: calc(16 * var(--px));
    font-family: var(--type-screen-title-family);
    font-weight: var(--type-screen-title-weight);
    font-size: calc(48 * var(--px));
    font-variant-numeric: tabular-nums;
  }
  .datum {
    font-family: var(--type-screen-body-family);
    font-weight: 400;
    font-size: calc(32 * var(--px));
  }
  .vorstellung {
    display: flex;
    align-items: baseline;
    gap: calc(14 * var(--px));
    min-width: 0;
  }
  .wann {
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .titel {
    font-weight: 700;
    color: var(--screen-accent);
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }
  .ort {
    flex: 0 0 auto;
  }
  .ort::before {
    content: '· ';
  }
  .hoch {
    gap: calc(24 * var(--px));
    padding-inline: calc(48 * var(--px));
    font-size: calc(30 * var(--px));
  }
  .hoch .uhr {
    font-size: calc(40 * var(--px));
  }
  .hoch .datum {
    display: none;
  }
</style>
