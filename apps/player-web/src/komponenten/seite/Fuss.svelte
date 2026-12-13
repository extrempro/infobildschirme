<script lang="ts">
  // Foot strip of a page: next performance today, clock and date, web address with QR code,
  // logo – standing still (no ticker).
  import type { FussZone, Manifest } from '@infobildschirme/manifest';
  import { naechsteHeute } from '../../lib/seite.ts';
  import { uhrzeit } from '../../lib/wiedergabe.ts';
  import WebAdresse from '../vorlagen/WebAdresse.svelte';
  import Zeichen from '../Zeichen.svelte';

  let {
    manifest,
    zone,
    jetzt,
    logo,
    ohne = [],
  }: {
    manifest: Manifest;
    zone: FussZone;
    jetzt: Date;
    logo: string | null;
    ohne?: readonly string[];
  } = $props();

  const tz = $derived(manifest.bildschirm.zeitzone);
  const minute = $derived(Math.floor(jetzt.getTime() / 60_000));
  const naechste = $derived.by(() =>
    zone.vorstellung
      ? (void minute, naechsteHeute(manifest, new Date(minute * 60_000), ohne))
      : null,
  );
  const datumKurz = $derived(
    new Intl.DateTimeFormat('de-DE', {
      weekday: 'short',
      day: 'numeric',
      month: 'numeric',
      timeZone: tz,
    }).format(jetzt),
  );
  const hoch = $derived(manifest.bildschirm.ausrichtung === 'hoch');
  const web = $derived(zone.adresse ? (manifest.darstellung?.fuss ?? null) : null);
</script>

<footer
  class={`fuss verteilung-${zone.verteilung ?? 'links'}`}
  class:hoch
  data-testid="seite-fuss"
  data-verteilung={zone.verteilung ?? 'links'}
>
  {#if zone.logo && logo}<span class="logo"><Zeichen quelle={logo} /></span>{/if}
  {#if zone.uhr}
    <p class="uhr" data-testid="fuss-uhr">
      <time datetime={jetzt.toISOString()}>{uhrzeit(jetzt, tz)}</time>
      {#if !hoch}<span class="datum">{datumKurz}</span>{/if}
    </p>
  {/if}
  {#if naechste}
    <p class="naechste" data-testid="fuss-vorstellung">
      <span class="label">Heute {naechste.uhrzeit}</span>
      <span class="name">{naechste.titel}</span>{#if naechste.ort && !hoch}<span class="ort">
          · {naechste.ort}
        </span>{/if}
    </p>
  {/if}
  {#if web}<WebAdresse adresse={web} qr={manifest.darstellung?.qr === true} klein />{/if}
</footer>

<style>
  .fuss {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    gap: calc(48 * var(--px));
    padding: calc(12 * var(--px)) calc(64 * var(--px));
    overflow: hidden;
    background: var(--screen-ground);
    color: var(--screen-ink);
    border-top: calc(4 * var(--px)) solid var(--screen-accent);
    font-size: calc(32 * var(--px));
    line-height: 1.2;
    --qr-max: calc(100cqh - 24 * var(--px));
  }
  p {
    margin: 0;
  }
  .logo {
    display: flex;
    height: 70cqh;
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
    white-space: nowrap;
  }
  .datum {
    font-family: var(--type-screen-body-family);
    font-weight: 400;
    font-size: calc(32 * var(--px));
  }
  .naechste {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    column-gap: calc(14 * var(--px));
    min-width: 0;
    flex: 1 1 0;
  }
  /* Arrangement (from 0.86.0): „links“ as before; otherwise the next performance takes only
     its own width, so the parts can sit in the middle, on the right or spread out. */
  .verteilung-mitte {
    justify-content: center;
  }
  .verteilung-rechts {
    justify-content: flex-end;
  }
  .verteilung-verteilt {
    justify-content: space-between;
  }
  .verteilung-mitte .naechste,
  .verteilung-rechts .naechste,
  .verteilung-verteilt .naechste {
    flex: 0 1 auto;
  }
  .verteilung-mitte .naechste {
    justify-content: center;
    text-align: center;
  }
  /* a single part spread out stands in the middle */
  .verteilung-verteilt:has(> :only-child) {
    justify-content: center;
  }
  .label {
    font-weight: 700;
  }
  .name {
    font-weight: 700;
    color: var(--screen-accent);
  }
  .hoch {
    gap: calc(32 * var(--px));
    padding-inline: calc(48 * var(--px));
    font-size: calc(30 * var(--px));
  }
  .hoch .uhr {
    font-size: calc(40 * var(--px));
  }
</style>
