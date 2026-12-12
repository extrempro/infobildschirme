<script lang="ts">
  // Wayfinding view (from 0.57.0): levels from top to bottom, symbols left, centre and
  // right of the level title. Shown all the time, without slide change; only the state of
  // the symbols changes (by hand, by rules, per screen).
  import type { Seite, Wegweiser } from '@infobildschirme/manifest';
  import { symbolAn } from '../../lib/wegweiser.ts';
  import Piktogramm from './Piktogramm.svelte';

  let { wegweiser, jetzt, zeitzone }: { wegweiser: Wegweiser; jetzt: Date; zeitzone: string } =
    $props();

  // evaluated once a minute: rules are exact to the minute
  const minute = $derived(new Date(Math.floor(jetzt.getTime() / 60_000) * 60_000));
  const ebenen = $derived(
    wegweiser.ebenen.map((e) => ({
      ...e,
      seiten: Object.fromEntries(
        (['links', 'mitte', 'rechts'] as const).map((s) => [
          s,
          e.symbole
            .filter((x) => x.seite === s)
            .map((x) => ({ ...x, an: symbolAn(x, minute, zeitzone) })),
        ]),
      ) as Record<Seite, (Wegweiser['ebenen'][number]['symbole'][number] & { an: boolean })[]>,
    })),
  );
</script>

<main class="wegweiser" data-testid="wegweiser">
  {#if wegweiser.kopf_links || wegweiser.kopf_rechts}
    <header class="kopf">
      <span>{wegweiser.kopf_links ?? ''}</span>
      <span>{wegweiser.kopf_rechts ?? ''}</span>
    </header>
  {/if}
  <ol class="ebenen" style:--ebenen={ebenen.length}>
    {#each ebenen as e (e.id)}
      <li class="ebene" data-testid="wegweiser-ebene">
        <div class="seite links">
          {#if e.seiten.links.length > 0}
            <svg class="pfeil" viewBox="0 0 100 100" aria-label="links" role="img">
              <path d="M88 50 H18 M46 20 L14 50 L46 80" />
            </svg>
            <span class="gruppe">
              {#each e.seiten.links as s (s.id)}<Piktogramm art={s.art} an={s.an} />{/each}
            </span>
          {/if}
        </div>
        <div class="mitte">
          <h2 class="titel">{e.titel}</h2>
          {#if e.titel_en}<p class="titel-en" lang="en">{e.titel_en}</p>{/if}
          {#if e.seiten.mitte.length > 0}
            <div class="symbole">
              {#each e.seiten.mitte as s (s.id)}<Piktogramm art={s.art} an={s.an} />{/each}
            </div>
          {/if}
        </div>
        <div class="seite rechts">
          {#if e.seiten.rechts.length > 0}
            <span class="gruppe">
              {#each e.seiten.rechts as s (s.id)}<Piktogramm art={s.art} an={s.an} />{/each}
            </span>
            <svg class="pfeil" viewBox="0 0 100 100" aria-label="rechts" role="img">
              <path d="M12 50 H82 M54 20 L86 50 L54 80" />
            </svg>
          {/if}
        </div>
      </li>
    {/each}
  </ol>
</main>

<style>
  .wegweiser {
    position: absolute;
    inset: 0;
    padding: var(--size-safe);
    display: flex;
    flex-direction: column;
    gap: calc(24 * var(--px));
    background: var(--screen-ground);
    color: var(--screen-ink);
  }
  .kopf {
    display: flex;
    justify-content: space-between;
    padding-bottom: calc(16 * var(--px));
    border-bottom: calc(4 * var(--px)) solid var(--screen-accent);
    font-family: var(--type-screen-subtitle-family);
    font-weight: var(--type-screen-subtitle-weight);
    font-size: calc(40 * var(--px));
  }
  .ebenen {
    /* height of one level, from the screen (the levels are not containers, so --px stays
       relative to the whole screen) */
    --zeile: calc((100cqh - 2 * var(--size-safe) - 120 * var(--px)) / var(--ebenen));
    flex: 1;
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .ebene {
    flex: 1 1 0;
    min-height: 0;
    display: grid;
    grid-template-columns: 1fr minmax(0, 1.4fr) 1fr;
    align-items: center;
    gap: calc(24 * var(--px));
    border-bottom: calc(2 * var(--px)) solid var(--screen-ink);
    --symbol-groesse: min(calc(150 * var(--px)), calc(var(--zeile) * 0.42));
  }
  .ebene:last-child {
    border-bottom: none;
  }
  .seite {
    display: flex;
    align-items: center;
    gap: calc(12 * var(--px));
    min-width: 0;
  }
  .gruppe {
    display: flex;
    flex-wrap: wrap;
    gap: calc(12 * var(--px));
    min-width: 0;
  }
  .rechts,
  .rechts .gruppe {
    justify-content: flex-end;
  }
  .pfeil {
    width: calc(var(--symbol-groesse) * 0.6);
    height: calc(var(--symbol-groesse) * 0.6);
    flex: none;
  }
  .pfeil path {
    fill: none;
    stroke: var(--screen-ink);
    stroke-width: 10;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .mitte {
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: calc(8 * var(--px));
  }
  .titel {
    margin: 0;
    font-family: var(--type-screen-title-family);
    font-weight: var(--type-screen-title-weight);
    font-size: min(calc(72 * var(--px)), calc(var(--zeile) * 0.24));
    line-height: 1.05;
    overflow-wrap: anywhere;
  }
  .titel-en {
    margin: 0;
    font-family: var(--type-screen-subtitle-family);
    font-size: min(calc(40 * var(--px)), calc(var(--zeile) * 0.13));
    line-height: 1.1;
  }
  .symbole {
    display: flex;
    gap: calc(12 * var(--px));
    justify-content: center;
  }
</style>
