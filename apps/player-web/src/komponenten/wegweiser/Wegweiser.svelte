<script lang="ts">
  // Wayfinding view (from 0.57.0; from 0.58.0 in the structure of the house signs): head line
  // with text left, logo, text right; below one framed box per level from top to bottom with
  // „L“ and „R“ in the corners, the title (German · English) in the middle and the symbols
  // under L, in the middle and under R. Shown all the time, without slide change.
  import type { Seite, Wegweiser } from '@infobildschirme/manifest';
  import { symbolAn } from '../../lib/wegweiser.ts';
  import Piktogramm from './Piktogramm.svelte';

  let {
    wegweiser,
    jetzt,
    zeitzone,
    logo = null,
  }: { wegweiser: Wegweiser; jetzt: Date; zeitzone: string; logo?: string | null } = $props();

  let logoDefekt = $state(false);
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
  const mitKopf = $derived(
    !!(wegweiser.kopf_links || wegweiser.kopf_rechts || (logo && !logoDefekt)),
  );
</script>

<main class="wegweiser" data-testid="wegweiser" style:--ebenen={ebenen.length}>
  {#if mitKopf}
    <header class="kopf">
      <span class="kopf-text links">{wegweiser.kopf_links ?? ''}</span>
      {#if logo && !logoDefekt}
        <img class="logo" src={logo} alt="" onerror={() => (logoDefekt = true)} />
      {/if}
      <span class="kopf-text rechts">{wegweiser.kopf_rechts ?? ''}</span>
    </header>
  {/if}
  <ol class="ebenen">
    {#each ebenen as e (e.id)}
      <li class="ebene" data-testid="wegweiser-ebene">
        <span class="lr l" aria-label="links">L</span>
        <h2 class="titel">
          {e.titel}{#if e.titel_en}<span class="trenner" aria-hidden="true">&nbsp;·&#32;</span><span
              lang="en"
            >
              {e.titel_en}
            </span>{/if}
        </h2>
        <span class="lr r" aria-label="rechts">R</span>
        <div class="symbole s-links">
          {#each e.seiten.links as s (s.id)}<Piktogramm art={s.art} an={s.an} />{/each}
        </div>
        <div class="symbole s-mitte">
          {#each e.seiten.mitte as s (s.id)}<Piktogramm art={s.art} an={s.an} />{/each}
        </div>
        <div class="symbole s-rechts">
          {#each e.seiten.rechts as s (s.id)}<Piktogramm art={s.art} an={s.an} />{/each}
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
    gap: calc(40 * var(--px));
    background: var(--screen-ground);
    color: var(--screen-ink);
    /* height of one level box, from the whole screen */
    --zeile: calc(
      (100cqh - 2 * var(--size-safe) - 180 * var(--px) - (var(--ebenen) - 1) * 24 * var(--px)) /
        var(--ebenen)
    );
    --symbol-groesse: min(calc(150 * var(--px)), calc(var(--zeile) * 0.5));
  }
  .kopf {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: calc(32 * var(--px));
    min-height: calc(110 * var(--px));
    font-family: var(--type-screen-subtitle-family);
    font-weight: var(--type-screen-subtitle-weight);
    font-size: calc(34 * var(--px));
    text-transform: uppercase;
    letter-spacing: 0.02em;
  }
  .kopf-text {
    flex: 1 1 0;
    min-width: 0;
  }
  .kopf-text.rechts {
    text-align: right;
  }
  .logo {
    height: calc(110 * var(--px));
    max-width: 30%;
    object-fit: contain;
    flex: none;
  }
  .ebenen {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: calc(24 * var(--px));
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .ebene {
    flex: 1 1 0;
    min-height: 0;
    display: grid;
    grid-template-columns:
      minmax(var(--symbol-groesse), 1fr) minmax(0, 5fr)
      minmax(var(--symbol-groesse), 1fr);
    grid-template-rows: auto 1fr;
    align-items: start;
    column-gap: calc(24 * var(--px));
    padding: calc(24 * var(--px)) calc(40 * var(--px));
    border: calc(2 * var(--px)) solid
      color-mix(in srgb, var(--screen-ink) 30%, var(--screen-ground));
  }
  .lr,
  .titel {
    font-family: var(--type-screen-title-family);
    font-weight: var(--type-screen-title-weight);
    font-size: min(calc(48 * var(--px)), calc(var(--zeile) * 0.16));
    line-height: 1.15;
  }
  /* L and R stand over the middle of the first symbol on their side */
  .lr.l,
  .lr.r {
    width: var(--symbol-groesse);
    text-align: center;
  }
  .lr.r {
    justify-self: end;
  }
  .titel {
    margin: 0;
    text-align: center;
    overflow-wrap: anywhere;
  }
  .symbole {
    align-self: center;
    display: flex;
    flex-wrap: wrap;
    gap: calc(40 * var(--px));
    min-width: 0;
  }
  .s-links {
    justify-content: flex-start;
  }
  .s-mitte {
    justify-content: center;
  }
  .s-links,
  .s-rechts {
    flex-wrap: nowrap;
  }
  .s-rechts {
    justify-content: flex-end;
  }
</style>
