<script lang="ts">
  // Template „Produktion im Fokus“ (spec 7.4, design rules „Bildschirm“ / ScreenFocus):
  // landscape image left (38 %), portrait image on top (40 %), text beside or below. Never
  // text on the image; the title steps down (112 → 92 → 72 px) instead of being cut.
  import { tick } from 'svelte';
  import { titelStufe, type FokusDaten } from '../../lib/vorlagen.ts';

  let { daten, hoch, logo }: { daten: FokusDaten; hoch: boolean; logo: boolean } = $props();

  let titelEl = $state<HTMLElement>();
  let titelPx = $state(112);
  let logoDefekt = $state(false);

  // Measure after every change of the title: lines = height / line height.
  const titel = $derived(daten.titel);
  $effect(() => {
    void titel;
    const el = titelEl;
    if (!el) return;
    void (async () => {
      const zeilen = (px: number) => {
        el.style.fontSize = `calc(${px} * var(--px))`;
        const zeile = parseFloat(getComputedStyle(el).lineHeight) || 1;
        return Math.round(el.getBoundingClientRect().height / zeile);
      };
      await tick();
      titelPx = titelStufe(zeilen);
      // Leave the chosen size in place (the style directive does not set it again when the
      // step stays the same).
      el.style.fontSize = `calc(${titelPx} * var(--px))`;
    })();
  });
</script>

<div
  class="fokus"
  class:hoch
  class:ohne-bild={!daten.bild}
  data-testid="vorlage-fokus"
  data-titel-px={titelPx}
>
  {#if daten.bild}
    <div class="bildbereich">
      <img class="bild" src={daten.bild.url} alt={daten.bild.alt} decoding="async" />
      {#if daten.bild.nachweis}
        <p class="nachweis" data-testid="nachweis">{daten.bild.nachweis}</p>
      {/if}
    </div>
  {/if}
  <div class="text">
    {#if daten.spielstaette}
      <p class="ort">{daten.spielstaette}</p>
    {/if}
    <h1 class="titel" bind:this={titelEl} style:font-size="calc({titelPx} * var(--px))">
      {daten.titel}
    </h1>
    {#if daten.untertitel}
      <p class="untertitel">{daten.untertitel}</p>
    {/if}
    {#if daten.leitung}
      <p class="leitung">{daten.leitung}</p>
    {/if}
    {#if daten.termine.length > 0}
      <table class="termine">
        <caption class="unsichtbar">Termine</caption>
        <tbody>
          {#each daten.termine as t (t.id)}
            <tr>
              <td class="tag">{t.wochentag}</td>
              <td class="datum">{t.datum}</td>
              <td class="zeit">{t.uhrzeit}</td>
              <td class="hinweis">{t.hinweis ?? ''}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
    {#if logo && !logoDefekt}
      <div class="fuss">
        <img class="logo" src="/logo" alt="" onerror={() => (logoDefekt = true)} />
      </div>
    {/if}
  </div>
</div>

<style>
  .fokus {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template-columns: 38% 1fr;
    background: var(--screen-ground);
    color: var(--screen-ink);
  }
  .fokus.hoch {
    grid-template-columns: 1fr;
    grid-template-rows: 40% 1fr;
  }
  .fokus.ohne-bild {
    grid-template-columns: 1fr;
    grid-template-rows: 1fr;
  }
  p,
  h1 {
    margin: 0;
  }
  .bildbereich {
    position: relative;
    display: flex;
    min-width: 0;
    min-height: 0;
  }
  .bild {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  /* Credit beside the image, never on it: vertical in landscape, below in portrait. */
  .nachweis {
    position: absolute;
    left: 100%;
    bottom: 5vh;
    padding-left: calc(8 * var(--px));
    writing-mode: vertical-rl;
    transform: rotate(180deg);
    font-family: var(--type-screen-note-family);
    font-size: calc(22 * var(--px));
    line-height: 1.2;
    color: var(--ink-muted);
    white-space: nowrap;
  }
  .hoch .nachweis {
    left: auto;
    right: 5vw;
    bottom: auto;
    top: 100%;
    padding: calc(6 * var(--px)) 0 0;
    writing-mode: horizontal-tb;
    transform: none;
  }
  .text {
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding: 5vh 5vw 5vh calc(72 * var(--px));
    gap: calc(16 * var(--px));
  }
  .hoch .text {
    padding: calc(64 * var(--px)) 5vw 5vh;
  }
  .ohne-bild .text {
    padding: 5vh 5vw;
  }
  .ort {
    font-family: var(--type-screen-dates-family);
    font-size: calc(30 * var(--px));
    line-height: var(--type-screen-note-line);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .titel {
    font-family: var(--type-screen-title-family);
    font-weight: var(--type-screen-title-weight);
    line-height: var(--type-screen-title-line);
    text-transform: uppercase;
    color: var(--screen-accent);
    overflow-wrap: break-word;
    hyphens: auto;
  }
  .untertitel {
    font-family: var(--type-screen-subtitle-family);
    font-weight: var(--type-screen-subtitle-weight);
    font-size: calc(44 * var(--px));
    line-height: var(--type-screen-subtitle-line);
    text-transform: uppercase;
    color: var(--screen-accent);
  }
  .leitung {
    font-family: var(--type-screen-body-family);
    font-size: calc(34 * var(--px));
    line-height: var(--type-screen-body-line);
    color: var(--screen-accent);
  }
  .termine {
    margin-top: auto;
    border-collapse: collapse;
    font-family: var(--type-screen-dates-family);
    font-size: calc(40 * var(--px));
    line-height: var(--type-screen-dates-line);
    font-variant-numeric: tabular-nums;
  }
  .termine td {
    padding: calc(10 * var(--px)) calc(24 * var(--px)) calc(10 * var(--px)) 0;
    border-top: calc(2 * var(--px)) solid var(--screen-ink);
    vertical-align: baseline;
    white-space: nowrap;
  }
  .termine tr:last-child td {
    border-bottom: calc(2 * var(--px)) solid var(--screen-ink);
  }
  .termine .hinweis {
    width: 100%;
    padding-right: 0;
    white-space: normal;
    font-size: calc(30 * var(--px));
    color: var(--screen-accent);
  }
  .fuss {
    display: flex;
    justify-content: center;
    margin-top: auto;
    padding-top: calc(24 * var(--px));
  }
  .termine + .fuss {
    margin-top: 0;
  }
  .logo {
    height: calc(80 * var(--px));
    max-width: 40%;
    object-fit: contain;
  }
  .unsichtbar {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
