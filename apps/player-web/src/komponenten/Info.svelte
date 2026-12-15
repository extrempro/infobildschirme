<script lang="ts">
  // Info panel for the IT on site (spec 3.3): Strg+Alt+I shows the check chain from cable
  // to gateway above any screen; the first failed step says what to do. T tests again.
  // Closes with the same keys, Esc or after a minute without keys.
  import { onMount } from 'svelte';
  import { diagnoseHolen, diagnosePruefen, type Diagnose } from '../lib/api.ts';
  import { istInfoTaste, uhrText, uhrzeitKurz, ZUSTAND } from '../lib/info.ts';

  const ABFRAGE_MS = 5000;
  const PRUEFEN_MS = 30_000;
  const SCHLIESSEN_MS = 60_000;
  const VERLAUF = 5;

  let offen = $state(false);
  let daten = $state<Diagnose | null>(null);
  let fehlt = $state(false);
  let prueft = $state(false);

  let abfrage: ReturnType<typeof setInterval> | undefined;
  let pruefTakt: ReturnType<typeof setInterval> | undefined;
  let zu: ReturnType<typeof setTimeout> | undefined;

  async function laden(aktiv = false) {
    if (aktiv) {
      if (prueft) return;
      prueft = true;
    }
    try {
      daten = aktiv ? await diagnosePruefen() : await diagnoseHolen();
      fehlt = false;
    } catch {
      fehlt = true; // agent does not answer: say so instead of showing old data as new
    } finally {
      if (aktiv) prueft = false;
    }
  }

  function schliessen() {
    offen = false;
    clearInterval(abfrage);
    clearInterval(pruefTakt);
    clearTimeout(zu);
  }

  function zuSpaeter() {
    clearTimeout(zu);
    zu = setTimeout(schliessen, SCHLIESSEN_MS);
  }

  function oeffnen() {
    offen = true;
    void laden(true);
    clearInterval(abfrage);
    clearInterval(pruefTakt);
    abfrage = setInterval(() => void laden(), ABFRAGE_MS);
    pruefTakt = setInterval(() => void laden(true), PRUEFEN_MS);
    zuSpaeter();
  }

  function taste(e: KeyboardEvent) {
    if (istInfoTaste(e)) {
      e.preventDefault();
      if (offen) schliessen();
      else oeffnen();
      return;
    }
    if (!offen) return;
    if (e.key === 'Escape') {
      schliessen();
      return;
    }
    if (!e.ctrlKey && !e.altKey && e.key.toLowerCase() === 't') void laden(true);
    zuSpaeter();
  }

  onMount(() => schliessen);
</script>

<svelte:window onkeydown={taste} />

{#if offen}
  <section class="info" data-testid="info" aria-labelledby="info-titel">
    <div class="kopf">
      <h2 id="info-titel">
        Geräte-Info{#if daten}&nbsp;· {daten.rechnername}{/if}
      </h2>
      {#if daten}<span data-testid="info-uhr">
          {uhrText(daten.uhrzeit, daten.synchronisiert)}
        </span>{/if}
    </div>
    {#if fehlt}
      <p class="hinweis" role="alert">Der Agent antwortet nicht.</p>
    {/if}
    <p class="still" role="status">{prueft ? 'Prüfe …' : ''}</p>
    {#if daten}
      <ol class="kette" data-testid="info-kette">
        {#each daten.pruefung.schritte as s (s.id)}
          <li class="schritt {s.zustand}" data-testid="schritt-{s.id}" data-zustand={s.zustand}>
            <span class="zeichen" aria-hidden="true">{ZUSTAND[s.zustand].zeichen}</span>
            <span class="name">{s.name}<span class="sr">, {ZUSTAND[s.zustand].name}:</span></span>
            <span class="text">
              {s.text}
              {#if s.detail}<span class="neben">{s.detail}</span>{/if}
              {#if s.tun}<span class="tun" data-testid="tun-{s.id}">Was tun: {s.tun}</span>{/if}
            </span>
          </li>
        {/each}
      </ol>
      {#if daten.verlauf.length}
        <h3>Verlauf</h3>
        <ul class="verlauf" data-testid="info-verlauf">
          {#each daten.verlauf.slice(0, VERLAUF) as e, i (i)}
            <li><span class="zeit">{uhrzeitKurz(e.zeit)}</span> {e.text}</li>
          {/each}
        </ul>
      {/if}
      {#if daten.geraet || daten.display}
        <p class="geraet" data-testid="info-geraet">
          {[daten.geraet && `Gerät ${daten.geraet}`, daten.display && `Display ${daten.display}`]
            .filter(Boolean)
            .join(' · ')}
        </p>
      {/if}
      <p class="fuss">
        {daten.agent} · {daten.image}{#if daten.drehung}&nbsp;· Drehung {daten.drehung}°{/if}{#if daten.manifest}&nbsp;·
          Inhalt {daten.manifest.slice(0, 8)}{/if}
        {#if daten.pruefung.geprueft_um}&nbsp;· geprüft {uhrzeitKurz(
            daten.pruefung.geprueft_um,
          )}{/if}
      </p>
    {/if}
    <p class="fuss">T: neu prüfen · Strg + Alt + I oder Esc: schließen</p>
  </section>
{/if}

<style>
  .info {
    position: absolute;
    inset: var(--size-safe) var(--size-safe) auto auto;
    z-index: 20;
    width: min(calc(1400 * var(--px)), calc(100% - 2 * var(--size-safe)));
    max-height: calc(100% - 2 * var(--size-safe));
    overflow: hidden;
    padding: calc(36 * var(--px));
    background: var(--screen-ground);
    color: var(--screen-ink);
    border: calc(4 * var(--px)) solid var(--screen-accent);
    font-size: calc(26 * var(--px));
    line-height: 1.3;
  }
  h2,
  h3,
  p,
  ol,
  ul {
    margin: 0;
    padding: 0;
  }
  .kopf {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: baseline;
    gap: calc(24 * var(--px));
    margin-bottom: calc(16 * var(--px));
  }
  h2 {
    font-family: var(--type-screen-subtitle-family);
    font-weight: var(--type-screen-subtitle-weight);
    font-size: calc(40 * var(--px));
    white-space: nowrap;
  }
  h3 {
    font-family: var(--type-screen-subtitle-family);
    font-weight: var(--type-screen-subtitle-weight);
    font-size: calc(28 * var(--px));
    margin-top: calc(20 * var(--px));
  }
  .geraet {
    margin-top: calc(20 * var(--px));
  }
  .kette {
    list-style: none;
    display: grid;
    gap: calc(6 * var(--px));
  }
  .schritt {
    display: grid;
    grid-template-columns: calc(36 * var(--px)) calc(260 * var(--px)) minmax(0, 1fr);
    column-gap: calc(12 * var(--px));
    align-items: baseline;
  }
  .zeichen {
    font-weight: var(--type-screen-subtitle-weight);
    text-align: center;
  }
  .fehler .zeichen,
  .fehler .name,
  .fehler .text {
    font-weight: var(--type-screen-subtitle-weight);
  }
  .fehler {
    outline: calc(3 * var(--px)) solid var(--screen-emergency);
    outline-offset: calc(6 * var(--px));
  }
  .offen {
    color: color-mix(in srgb, var(--screen-ink) 60%, var(--screen-ground));
  }
  .text {
    font-family: var(--font-mono);
    overflow-wrap: anywhere;
  }
  .neben,
  .tun {
    display: block;
    font-family: var(--type-screen-body-family);
    font-weight: normal;
  }
  .tun {
    font-weight: var(--type-screen-subtitle-weight);
  }
  .verlauf {
    list-style: none;
    font-size: calc(22 * var(--px));
  }
  .zeit {
    font-family: var(--font-mono);
  }
  .hinweis {
    margin-top: calc(12 * var(--px));
  }
  .still {
    min-height: 0;
    font-size: calc(22 * var(--px));
  }
  .fuss {
    margin-top: calc(16 * var(--px));
    font-size: calc(20 * var(--px));
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }
</style>
