<script lang="ts">
  // „Zabbix-Engpässe“ (spec 8.3, 0.119.0): the five hosts with the highest CPU, memory and disk
  // use, each as bar with value; from 80 % the word „hoch“, from 90 % „kritisch“.
  import type { ZabbixFolie } from '@infobildschirme/manifest';
  import { onMount } from 'svelte';
  import { live, liveBeobachten } from '../../lib/live.svelte.ts';
  import { engpaesseDaten } from '../../lib/zabbix.ts';

  let { folie, hoch, zeitzone }: { folie: ZabbixFolie; hoch: boolean; zeitzone: string } = $props();

  let jetzt = $state(Date.now());
  onMount(() => {
    const stopp = liveBeobachten();
    const t = setInterval(() => (jetzt = Date.now()), 15_000);
    return () => {
      stopp();
      clearInterval(t);
    };
  });
  const d = $derived(engpaesseDaten(folie, live.daten, zeitzone, jetzt));
  const stufe = $derived(d.titel.length <= 30 ? 1 : d.titel.length <= 55 ? 0.8 : 0.64);
</script>

<div class="fw" class:hoch data-testid="zabbix-engpaesse">
  <header class="kopf">
    <h2 class="titel" style:--stufe={stufe}>{d.titel}</h2>
    {#if d.stand}<p class="stand" data-testid="zabbix-stand">Stand {d.stand} Uhr</p>{/if}
  </header>
  {#if d.hinweis}
    <p class="hinweis" data-testid="zabbix-hinweis">{d.hinweis}</p>
  {/if}

  <div class="spalten">
    {#each d.spalten as s (s.titel)}
      <section class="spalte" data-testid="engpass-spalte">
        <h3>{s.titel}</h3>
        {#if s.zeilen.length}
          <ol>
            {#each s.zeilen as z, i (i)}
              <li class={`zeile w--${z.stufe}`}>
                <span class="host">{z.host}</span>
                <span class="balken" aria-hidden="true">
                  <span style:width={`${z.prozent ?? 0}%`}></span>
                </span>
                <span class="zahl">{z.text}</span>
              </li>
            {/each}
          </ol>
        {:else}
          <p class="leer">Keine Werte</p>
        {/if}
      </section>
    {/each}
  </div>
</div>

<style>
  .fw {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    gap: max(1.6cqh, calc(16 * var(--px)));
    padding: 5cqh 5cqw;
    overflow: hidden;
    background: var(--screen-ground);
    color: var(--screen-ink);
    container-type: size;
    font-family: var(--type-screen-body-family);
  }
  h2,
  h3,
  p {
    margin: 0;
  }
  .kopf {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: calc(32 * var(--px));
    border-bottom: calc(6 * var(--px)) solid var(--screen-accent);
    padding-bottom: calc(12 * var(--px));
  }
  .titel {
    font-family: var(--type-screen-title-family);
    font-weight: var(--type-screen-title-weight);
    color: var(--screen-accent);
    line-height: 1.05;
    font-size: max(calc(44 * var(--px)), min(calc(72 * var(--px)), 5.6cqw) * var(--stufe));
    overflow-wrap: break-word;
    min-width: 0;
  }
  .stand,
  .hinweis,
  .zusammenfassung,
  .weitere,
  .angaben,
  .neu {
    font-size: max(calc(30 * var(--px)), min(calc(34 * var(--px)), 2.4cqw));
  }
  .stand {
    flex: none;
    font-variant-numeric: tabular-nums;
  }
  .hinweis {
    padding: calc(12 * var(--px)) calc(24 * var(--px));
    border-left: calc(8 * var(--px)) solid var(--screen-important);
    background: var(--warning-soft);
  }
  ol {
    list-style: none;
    padding: 0;
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: calc(14 * var(--px));
  }
  .spalten {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: calc(48 * var(--px));
    overflow: hidden;
  }
  .hoch .spalten {
    grid-template-columns: 1fr;
    align-content: start;
    gap: calc(32 * var(--px));
  }
  h3 {
    font-size: max(calc(34 * var(--px)), min(calc(40 * var(--px)), 2.8cqw));
    font-weight: 700;
    margin-bottom: calc(14 * var(--px));
  }
  .zeile {
    --balken: var(--screen-accent);
    display: grid;
    grid-template-columns: 1fr auto;
    grid-template-areas: 'host zahl' 'balken balken';
    row-gap: calc(6 * var(--px));
    column-gap: calc(16 * var(--px));
    font-size: max(calc(30 * var(--px)), min(calc(34 * var(--px)), 2.4cqw));
  }
  .hoch .zeile {
    /* fixed value column, so all bars of a list start and end at the same place */
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr) 7.5em;
    grid-template-areas: 'host balken zahl';
    align-items: center;
  }
  .host {
    grid-area: host;
    font-weight: 600;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .zahl {
    grid-area: zahl;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    text-align: right;
  }
  .balken {
    grid-area: balken;
    height: calc(14 * var(--px));
    background: var(--line);
    border-radius: calc(7 * var(--px));
    overflow: hidden;
  }
  .balken span {
    display: block;
    height: 100%;
    background: var(--balken);
    border-radius: inherit;
  }
  .w--hoch {
    --balken: var(--screen-important);
  }
  .w--kritisch {
    --balken: var(--danger);
  }
  .w--hoch .zahl,
  .w--kritisch .zahl {
    color: var(--balken);
    font-weight: 700;
  }
  .leer {
    color: var(--ink-muted);
    font-size: max(calc(30 * var(--px)), min(calc(34 * var(--px)), 2.4cqw));
  }
</style>
