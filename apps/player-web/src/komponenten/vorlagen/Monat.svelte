<script lang="ts">
  // Template „Monatsspielplan“ (spec 7.4, after the printed monthly programme): head with logo
  // and brand line, then the performances in columns (landscape 3, portrait 2) – month heading,
  // day, time and section, line above the title, title, subtitle, venue and introduction,
  // price. Rows never split; what does not fit goes to the next page (never scrolling). The
  // slide's display time counts per page; `onseiten` tells the playback how many there are.
  import { getContext, tick, untrack } from 'svelte';
  import { monatSeiten, type MonatDaten, type MonatSpalte } from '../../lib/vorlagen.ts';
  import WebAdresse from './WebAdresse.svelte';
  import { WEB_IM_FUSS } from '../../lib/zonen.ts';
  const webImFuss = getContext<(() => boolean) | undefined>(WEB_IM_FUSS);

  let {
    daten,
    hoch,
    logo,
    dauer_ms,
    onseiten,
  }: {
    daten: MonatDaten;
    hoch: boolean;
    logo: boolean;
    dauer_ms: number;
    onseiten?: (n: number) => void;
  } = $props();

  const spaltenZahl = $derived(hoch ? 2 : 3);
  let flaecheEl = $state<HTMLElement>();
  let messungEl = $state<HTMLElement>();
  let seiten = $state<MonatSpalte[][] | null>(null);
  let seite = $state(0);
  let logoDefekt = $state(false);

  const teile = (text: string) =>
    text
      .split('|')
      .map((x) => x.trim())
      .filter(Boolean);

  // The data is computed anew every few seconds; measure again only when the rows change.
  const schluessel = $derived(
    daten.zeilen.map((z) => [z.id, z.oberzeile, z.titel, z.ort, z.preis].join('/')).join('|'),
  );

  // Measure every row in a column of the real width, then fill the columns.
  $effect(() => {
    void schluessel;
    void spaltenZahl;
    untrack(() => messen());
  });

  function messen() {
    void (async () => {
      await tick();
      if (document.fonts) await document.fonts.ready;
      const flaeche = flaecheEl;
      const messung = messungEl;
      if (!flaeche || !messung) return;
      const zeilen = [...messung.querySelectorAll<HTMLElement>('[data-mess-zeile]')];
      const kopf = messung.querySelector<HTMLElement>('[data-mess-monat]');
      const abstand = parseFloat(getComputedStyle(messung).rowGap) || 0;
      const ergebnis = monatSeiten(
        untrack(() => daten.zeilen),
        spaltenZahl,
        flaeche.clientHeight,
        (i) => (zeilen[i]?.offsetHeight ?? 0) + abstand,
        (kopf?.offsetHeight ?? 0) + abstand,
        untrack(() => daten.bis),
      );
      seiten = ergebnis;
      seite = 0;
      onseiten?.(ergebnis.length);
    })();
  }

  // Pages change within the slide's time per page.
  $effect(() => {
    const n = seiten?.length ?? 0;
    if (n < 2) return;
    const takt = setInterval(() => (seite = (seite + 1) % n), dauer_ms);
    return () => clearInterval(takt);
  });

  const aktuell = $derived(seiten?.[Math.min(seite, (seiten?.length ?? 1) - 1)] ?? []);
</script>

{#snippet zeile(z: MonatDaten['zeilen'][number], mitTag: boolean)}
  <div class="tag" class:wochenende={z.wochenende}>{mitTag ? z.tagText : ''}</div>
  <div class="eintrag">
    <p class="meta">
      <span class="zeit">{z.uhrzeit}</span>
      {#if z.sparte}<span class="sparte">{z.sparte}</span>{/if}
      {#if z.preis}<span class="preis">{z.preis}</span>{/if}
    </p>
    {#if z.oberzeile}<p class="oberzeile">{z.oberzeile}</p>{/if}
    <p class="titel">{z.titel}</p>
    {#if z.untertitel}<p class="untertitel">{z.untertitel}</p>{/if}
    {#if z.ort}<p class="ort">{z.ort}</p>{/if}
  </div>
{/snippet}

<div class="monat" class:hoch data-testid="vorlage-monat" data-seiten={seiten?.length ?? 0}>
  {#if (logo && !logoDefekt) || daten.kopf}
    <div class="kopf" data-testid="kopf">
      {#if daten.kopf}
        <span class="wort links">
          {#each teile(daten.kopf.links) as w, i (i)}<span>{w}</span>{/each}
        </span>
      {/if}
      {#if logo && !logoDefekt}
        <img class="logo" src="logo" alt="" onerror={() => (logoDefekt = true)} />
      {/if}
      {#if daten.kopf}
        <span class="wort rechts">
          {#each teile(daten.kopf.rechts) as w, i (i)}<span>{w}</span>{/each}
        </span>
      {/if}
    </div>
  {/if}

  <div class="flaeche" bind:this={flaecheEl}>
    {#if daten.zeilen.length === 0}
      <p class="leer" data-testid="monat-leer">Keine Vorstellungen in diesem Zeitraum.</p>
    {:else}
      <!-- Invisible: every row at the width of one column, for the measurement -->
      <div class="spalten messen" aria-hidden="true" style:--spalten={spaltenZahl}>
        <div class="spalte" bind:this={messungEl}>
          <h2 class="monatskopf" data-mess-monat>{daten.zeilen[0]!.monatName}</h2>
          {#each daten.zeilen as z (z.id)}
            <div class="zeile" data-mess-zeile>{@render zeile(z, true)}</div>
          {/each}
        </div>
      </div>
      {#if seiten}
        <div class="spalten" style:--spalten={spaltenZahl} data-testid="monat-seite">
          {#each aktuell as s, i (i)}
            <div class="spalte" data-testid="monat-spalte">
              {#each s.teile as t, j (j)}
                {#if t.art === 'monat'}
                  <h2 class="monatskopf">{t.text}</h2>
                {:else}
                  <div class="zeile" data-termin={t.zeile.id}>
                    {@render zeile(t.zeile, t.mitTag)}
                  </div>
                {/if}
              {/each}
            </div>
          {/each}
        </div>
      {/if}
    {/if}
  </div>

  <div class="unten">
    {#if (seiten?.length ?? 0) > 1}
      <p class="seite" data-testid="monat-seitenzahl">
        <!-- Fills once per page (decision 12/2026: the only motion besides the change) -->
        {#key seite}
          <svg class="uhr" viewBox="0 0 40 40" aria-hidden="true" data-testid="monat-uhr">
            <circle class="spur" cx="20" cy="20" r="16" />
            <circle
              class="lauf"
              cx="20"
              cy="20"
              r="16"
              pathLength="100"
              style:animation-duration={`${dauer_ms}ms`}
            />
          </svg>
        {/key}
        Seite {seite + 1} von {seiten!.length}
      </p>
    {/if}
    {#if daten.fuss && !webImFuss?.()}<WebAdresse adresse={daten.fuss} qr={daten.qr} />{/if}
  </div>
</div>

<style>
  .monat {
    --schrift-titel: var(--fokus-schrift-titel, var(--type-screen-title-family));
    --schrift-text: var(--fokus-schrift-text, var(--type-screen-body-family));
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    gap: calc(32 * var(--px));
    padding: calc(54 * var(--px)) calc(96 * var(--px));
    background: var(--screen-ground);
    color: var(--screen-ink);
    font-family: var(--schrift-text);
    font-size: calc(30 * var(--px));
    line-height: var(--type-screen-note-line);
  }
  .monat.hoch {
    padding: calc(96 * var(--px)) calc(54 * var(--px));
  }
  p,
  h2 {
    margin: 0;
  }
  .kopf {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: calc(40 * var(--px));
    min-height: calc(68 * var(--px));
    text-transform: uppercase;
  }
  .wort {
    flex: 1;
    display: flex;
    flex-wrap: wrap;
    gap: 0 calc(44 * var(--px));
  }
  .links {
    justify-content: flex-end;
    text-align: right;
  }
  .logo {
    height: calc(68 * var(--px));
    max-width: 30%;
    object-fit: contain;
  }
  .flaeche {
    position: relative;
    flex: 1;
    min-height: 0;
  }
  .spalten {
    position: absolute;
    /* the first column's line space lies outside */
    inset: 0 0 0 calc(-29 * var(--px));
    display: grid;
    grid-template-columns: repeat(var(--spalten), minmax(0, 1fr));
    gap: 0 calc(27 * var(--px));
  }
  .messen {
    visibility: hidden;
    overflow: hidden;
  }
  .messen .spalte {
    grid-column: 1;
  }
  /* Every column has the same inner width (the measurement uses the first one); a line
     separates the columns. */
  .spalte {
    display: grid;
    align-content: start;
    row-gap: calc(14 * var(--px));
    min-width: 0;
    padding-left: calc(27 * var(--px));
    border-left: calc(2 * var(--px)) solid transparent;
  }
  .spalte + .spalte {
    border-left-color: var(--screen-ink);
  }
  .monatskopf {
    font-family: var(--schrift-text);
    font-size: calc(30 * var(--px));
    font-weight: 700;
    text-transform: uppercase;
    padding: calc(6 * var(--px)) 0;
    border-top: calc(2 * var(--px)) solid var(--screen-ink);
    border-bottom: calc(2 * var(--px)) solid var(--screen-ink);
  }
  .zeile {
    display: grid;
    grid-template-columns: calc(104 * var(--px)) minmax(0, 1fr);
    column-gap: calc(16 * var(--px));
    padding-bottom: calc(14 * var(--px));
    border-bottom: calc(1 * var(--px)) solid var(--screen-ink);
    break-inside: avoid;
  }
  .tag {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .wochenende {
    font-weight: 700;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0 calc(20 * var(--px));
    font-variant-numeric: tabular-nums;
  }
  .preis {
    margin-left: auto;
  }
  .oberzeile {
    font-weight: 700;
  }
  .titel {
    font-family: var(--schrift-titel);
    font-size: calc(36 * var(--px));
    line-height: 1.15;
    text-transform: uppercase;
    overflow-wrap: break-word;
  }
  .untertitel {
    text-transform: uppercase;
  }
  .leer {
    font-size: calc(40 * var(--px));
  }
  .unten {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: calc(40 * var(--px));
    min-height: calc(36 * var(--px));
  }
  .seite {
    display: flex;
    align-items: center;
    gap: calc(16 * var(--px));
  }
  .uhr {
    width: calc(40 * var(--px));
    height: calc(40 * var(--px));
    transform: rotate(-90deg);
  }
  .uhr circle {
    fill: none;
    stroke-width: 6;
  }
  .spur {
    stroke: var(--surface-subtle);
  }
  .lauf {
    stroke: var(--screen-accent);
    stroke-dasharray: 100;
    stroke-dashoffset: 100;
    animation-name: fuellen;
    animation-timing-function: linear;
    animation-fill-mode: forwards;
  }
  @keyframes fuellen {
    to {
      stroke-dashoffset: 0;
    }
  }
</style>
