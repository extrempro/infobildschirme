<script lang="ts">
  // Block „Termine“ or a compact „Heute“: one row per performance, as many as fit in the
  // zone, then „+ N weitere“ (measured; never scrolling, never cut in the middle of a row).
  import type { BausteinZone, Manifest } from '@infobildschirme/manifest';
  import { heuteBaustein, termineListe, type ListenTermin } from '../../lib/seite.ts';
  import { messen } from '../../lib/passend.ts';
  import { teile } from '../../lib/vorlagen.ts';

  let {
    manifest,
    zone,
    jetzt,
  }: {
    manifest: Manifest;
    zone: Extract<BausteinZone, { baustein: 'termine' | 'heute' }>;
    jetzt: Date;
  } = $props();

  const zeilen = $derived.by((): ListenTermin[] => {
    if (zone.baustein === 'termine') return termineListe(manifest, zone, jetzt);
    return heuteBaustein(manifest, zone, jetzt).zeilen.map((z) => ({
      id: z.id,
      tag: '',
      uhrzeit: z.uhrzeit,
      titel: z.titel,
      ort: z.spielstaette,
      hinweis: z.hinweis,
      marke: z.hinweis && /premiere/i.test(z.hinweis) ? 'premiere' : null,
    }));
  });
  const kopf = $derived.by(() => {
    if (zone.baustein === 'heute') {
      return { ober: 'Heute', titel: teile(jetzt, manifest.bildschirm.zeitzone).datum };
    }
    const p = zone.produktion
      ? manifest.spielplan?.produktionen.find((x) => x.id === zone.produktion)
      : null;
    return {
      ober: 'Kommende Termine',
      titel: p?.titel ?? zone.spielstaette ?? zone.sparte ?? null,
    };
  });

  let rahmen = $state<HTMLElement>();
  let sichtbar = $state(Number.POSITIVE_INFINITY);
  $effect(() => {
    void zeilen;
    sichtbar = Number.POSITIVE_INFINITY;
    void messen(
      () => rahmen,
      (n) => (sichtbar = n ?? Number.POSITIVE_INFINITY),
    );
  });
  const gezeigt = $derived(zeilen.slice(0, sichtbar));
  const mehr = $derived(zeilen.length - gezeigt.length);
</script>

<div class="liste" data-testid={`baustein-${zone.baustein}`}>
  <p class="ober">{kopf.ober}</p>
  {#if kopf.titel}<h2 class="titel">{kopf.titel}</h2>{/if}
  {#if zeilen.length === 0}
    <p class="leer">
      {zone.baustein === 'heute' ? 'Heute keine weiteren Vorstellungen.' : 'Keine Termine.'}
    </p>
  {:else}
    <ul bind:this={rahmen}>
      {#each gezeigt as z (z.id)}
        <li>
          <span class="wann">
            {#if z.tag}<span class="tag">{z.tag}</span>{/if}{z.uhrzeit}
          </span>
          <span class="was">
            {#if z.titel}<span class="name">{z.titel}</span>{/if}
            {#if z.marke}<span class={`marke ${z.marke}`}>{z.hinweis}</span>
            {:else if z.hinweis}<span class="notiz">{z.hinweis}</span>{/if}
            {#if z.ort && !(zone.baustein === 'termine' && zone.spielstaette)}<span class="ort">
                {z.ort}
              </span>{/if}
          </span>
        </li>
      {/each}
    </ul>
    {#if mehr > 0}<p class="mehr" data-testid="liste-mehr">+&#8239;{mehr} weitere</p>{/if}
  {/if}
</div>

<style>
  .liste {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    gap: calc(12 * var(--px));
    padding: max(5cqh, calc(40 * var(--px))) max(5cqw, calc(40 * var(--px)));
    overflow: hidden;
    background: var(--screen-ground);
    color: var(--screen-ink);
    font-size: calc(32 * var(--px));
    line-height: 1.25;
  }
  p,
  h2,
  ul {
    margin: 0;
  }
  .ober {
    color: var(--screen-accent);
    font-weight: 700;
    font-size: calc(30 * var(--px));
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .titel {
    font-family: var(--type-screen-title-family);
    font-weight: var(--type-screen-title-weight);
    font-size: calc(48 * var(--px));
    line-height: 1.1;
  }
  ul {
    flex: 1 1 auto;
    min-height: 0;
    list-style: none;
    padding: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  li {
    display: grid;
    grid-template-columns: auto 1fr;
    column-gap: calc(22 * var(--px));
    padding: calc(12 * var(--px)) 0;
    border-top: calc(2 * var(--px)) solid color-mix(in srgb, var(--screen-ink) 15%, transparent);
  }
  .wann {
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .tag {
    display: block;
    font-weight: 400;
  }
  .was {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .name {
    font-weight: 700;
  }
  .ort,
  .notiz {
    font-size: calc(30 * var(--px));
    opacity: 0.8;
  }
  .marke {
    align-self: flex-start;
    font-size: calc(30 * var(--px));
    font-weight: 700;
  }
  .marke.premiere {
    color: var(--screen-accent);
  }
  .leer,
  .mehr {
    font-size: calc(30 * var(--px));
  }
</style>
