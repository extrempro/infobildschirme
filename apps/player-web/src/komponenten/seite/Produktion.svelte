<script lang="ts">
  // Block „Produktion“: image of the API, section and venue, title, subtitle, next dates
  // (premiere and ticket state at the date). Wide zones: image left and the leading team;
  // narrow zones: image on top. Text never on the image.
  import type { Manifest } from '@infobildschirme/manifest';
  import { messen } from '../../lib/passend.ts';
  import { produktionDaten } from '../../lib/seite.ts';

  let { manifest, produktion, jetzt }: { manifest: Manifest; produktion: string; jetzt: Date } =
    $props();

  const d = $derived(produktionDaten(manifest, produktion, jetzt));
  let liste = $state<HTMLElement>();
  let sichtbar = $state(Number.POSITIVE_INFINITY);
  $effect(() => {
    void d;
    sichtbar = Number.POSITIVE_INFINITY;
    void messen(
      () => liste,
      (n) => (sichtbar = n ?? Number.POSITIVE_INFINITY),
    );
  });
  const termine = $derived(d?.termine.slice(0, sichtbar) ?? []);
  const mehr = $derived((d?.termine.length ?? 0) - termine.length);
</script>

{#if d}
  <div class="produktion" class:mit-bild={!!d.bild} data-testid="baustein-produktion">
    {#if d.bild}<img class="bild" src={d.bild.url} alt={d.bild.alt} />{/if}
    <div class="text">
      {#if d.spielstaette}<p class="ober">{d.spielstaette}</p>{/if}
      <h2 class="titel">{d.titel}</h2>
      {#if d.untertitel}<p class="unter">{d.untertitel}</p>{/if}
      {#if d.leitung.length > 0}
        <p class="leitung">
          {#each d.leitung.slice(0, 2) as l (l.rolle)}<span>{l.rolle} {l.namen}</span>{/each}
        </p>
      {/if}
      {#if d.termine.length === 0}
        <p class="leer">Zurzeit keine Termine.</p>
      {:else}
        <ul bind:this={liste}>
          {#each termine as t (t.id)}
            <li>
              <span class="wann">{t.wochentag} {t.datum} · {t.uhrzeit}</span>
              {#if t.hinweis}<span class="notiz">{t.hinweis}</span>{/if}
            </li>
          {/each}
        </ul>
        {#if mehr > 0}<p class="mehr">+&#8239;{mehr} weitere</p>{/if}
      {/if}
    </div>
  </div>
{/if}

<style>
  .produktion {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template-rows: 100%;
    background: var(--screen-ground);
    color: var(--screen-ink);
    font-size: calc(32 * var(--px));
    line-height: 1.25;
  }
  /* narrow zone: image on top */
  .mit-bild {
    grid-template-rows: 42% 58%;
  }
  .bild {
    width: 100%;
    height: 100%;
    object-fit: cover;
    min-height: 0;
  }
  .text {
    display: flex;
    flex-direction: column;
    gap: calc(10 * var(--px));
    padding: max(4cqh, calc(32 * var(--px))) max(5cqw, calc(40 * var(--px)));
    min-height: 0;
    overflow: hidden;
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
    font-size: max(calc(44 * var(--px)), min(calc(88 * var(--px)), 7cqw));
    line-height: 1.05;
  }
  .unter,
  .leitung,
  .leer,
  .mehr,
  .notiz {
    font-size: calc(30 * var(--px));
  }
  .leitung {
    display: none;
    flex-direction: column;
  }
  ul {
    flex: 1 1 auto;
    min-height: 0;
    list-style: none;
    padding: 0;
    overflow: hidden;
  }
  li {
    display: flex;
    flex-direction: column;
    padding: calc(10 * var(--px)) 0;
    border-top: calc(2 * var(--px)) solid color-mix(in srgb, var(--screen-ink) 15%, transparent);
  }
  .wann {
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .notiz {
    color: var(--screen-accent);
    font-weight: 700;
  }
  /* wide zone: image left, leading team shown */
  @container (orientation: landscape) {
    .mit-bild {
      grid-template-rows: 100%;
      grid-template-columns: 44% 56%;
    }
    .leitung {
      display: flex;
    }
  }
</style>
