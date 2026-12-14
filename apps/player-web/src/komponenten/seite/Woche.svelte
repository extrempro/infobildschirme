<script lang="ts">
  // Block „Woche“: this week (today to Sunday) or the next one, a line per day; days without
  // a performance say „spielfrei“. As many days as fit, then „+ N weitere“.
  import type { BausteinZone, Manifest } from '@infobildschirme/manifest';
  import { messen } from '../../lib/passend.ts';
  import { wocheTage } from '../../lib/seite.ts';

  let {
    manifest,
    zone,
    jetzt,
  }: {
    manifest: Manifest;
    zone: Extract<BausteinZone, { baustein: 'woche' }>;
    jetzt: Date;
  } = $props();

  const tage = $derived(wocheTage(manifest, zone, jetzt));
  const zeilen = $derived(
    tage.flatMap((t) =>
      t.termine.length === 0
        ? [{ id: t.tag, tag: t.tag, uhrzeit: '', titel: 'spielfrei', frei: true, hinweis: null }]
        : t.termine.map((x, i) => ({
            id: x.id,
            tag: i === 0 ? t.tag : '',
            uhrzeit: x.uhrzeit,
            titel: x.titel ?? '',
            frei: false,
            hinweis: x.marke ? x.hinweis : null,
          })),
    ),
  );
  let liste = $state<HTMLElement>();
  let sichtbar = $state(Number.POSITIVE_INFINITY);
  $effect(() => {
    void zeilen;
    sichtbar = Number.POSITIVE_INFINITY;
    void messen(
      () => liste,
      (n) => (sichtbar = n ?? Number.POSITIVE_INFINITY),
    );
  });
  const gezeigt = $derived(zeilen.slice(0, sichtbar));
  const mehr = $derived(
    zeilen.filter((z) => !z.frei).length - gezeigt.filter((z) => !z.frei).length,
  );
</script>

<div class="woche" data-testid="baustein-woche">
  <p class="ober">{zone.woche === 'diese' ? 'Diese Woche' : 'Nächste Woche'}</p>
  <ul bind:this={liste}>
    {#each gezeigt as z (z.id)}
      <li class:frei={z.frei}>
        <span class="tag">{z.tag}</span>
        <span class="zeit">{z.uhrzeit}</span>
        <span class="name">
          {z.titel}{#if z.hinweis}<span class="notiz">
              <span class="punkt">&#32;·&nbsp;</span>{z.hinweis}
            </span>{/if}
        </span>
      </li>
    {/each}
  </ul>
  {#if mehr > 0}<p class="mehr">+&#8239;{mehr} weitere</p>{/if}
</div>

<style>
  .woche {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    gap: calc(12 * var(--px));
    padding: max(5cqh, calc(40 * var(--px))) max(5cqw, calc(40 * var(--px)));
    background: var(--screen-ground);
    color: var(--screen-ink);
    font-size: calc(32 * var(--px));
    line-height: 1.25;
    overflow: hidden;
    container: woche / inline-size;
  }
  p,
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
  ul {
    flex: 1 1 auto;
    min-height: 0;
    list-style: none;
    padding: 0;
    overflow: hidden;
  }
  li {
    display: grid;
    grid-template-columns: calc(150 * var(--px)) minmax(2.8em, auto) minmax(0, 1fr);
    column-gap: calc(18 * var(--px));
    padding: calc(8 * var(--px)) 0;
  }
  .tag {
    font-weight: 700;
    white-space: nowrap;
  }
  .zeit {
    font-variant-numeric: tabular-nums;
  }
  .name {
    min-width: 0;
    overflow-wrap: break-word;
    text-wrap: pretty;
  }
  .frei .name {
    opacity: 0.7;
  }
  .notiz {
    white-space: nowrap;
    color: var(--screen-accent);
    font-weight: 700;
  }
  .mehr {
    font-size: calc(30 * var(--px));
  }
  /* Narrow zone (side column; up to about 900 screen px): the day becomes a heading line
     above its performances, the note („Ausverkauft“) a small line under the title. The
     condition is in em of the zone's type (32 px), so it holds in the preview too. */
  @container woche (max-width: 28em) {
    li {
      grid-template-columns: minmax(2.8em, auto) minmax(0, 1fr);
      row-gap: calc(4 * var(--px));
    }
    .tag {
      grid-column: 1 / -1;
      padding-bottom: calc(4 * var(--px));
      border-bottom: calc(2 * var(--px)) solid color-mix(in srgb, currentColor 20%, transparent);
    }
    .tag:empty {
      display: none;
    }
    li:has(.tag:not(:empty)):not(:first-child) {
      padding-top: calc(16 * var(--px));
    }
    .notiz {
      display: block;
      font-size: calc(26 * var(--px));
    }
    .punkt {
      display: none;
    }
  }
</style>
