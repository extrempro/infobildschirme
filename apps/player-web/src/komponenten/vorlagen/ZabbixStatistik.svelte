<script lang="ts">
  // „Zabbix-Statistik“ (spec 8.3, 0.114.0): one field per value – name and host, current value,
  // minimum and maximum as text, the history as a single line (no second axis, no legend: the
  // field names its line). The line is decoration for the eye; the numbers stand as text.
  import type { ZabbixFolie } from '@infobildschirme/manifest';
  import { onMount } from 'svelte';
  import { live, liveBeobachten } from '../../lib/live.svelte.ts';
  import { statistikDaten } from '../../lib/zabbix.ts';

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
  const d = $derived(statistikDaten(folie, live.daten, zeitzone, jetzt));
  const stufe = $derived(d.titel.length <= 30 ? 1 : d.titel.length <= 55 ? 0.8 : 0.64);
</script>

<div
  class="statistik"
  class:hoch
  class:viele={d.felder.length > 2}
  class:eins={d.felder.length === 1}
  data-testid="zabbix-statistik"
>
  <header class="kopf">
    <div class="titelblock">
      <h2 class="titel" style:--stufe={stufe}>{d.titel}</h2>
      <p class="untertitel">{d.untertitel}</p>
    </div>
    {#if d.stand}<p class="stand" data-testid="zabbix-stand">Stand {d.stand} Uhr</p>{/if}
  </header>

  {#if d.hinweis}
    <p class="hinweis" data-testid="zabbix-hinweis">{d.hinweis}</p>
  {/if}

  <ul class="felder">
    {#each d.felder as f (f.itemid)}
      <li class="feld" data-testid="zabbix-feld">
        <div class="feldkopf">
          <h3 class="name">{f.name}</h3>
          {#if f.host}<p class="host">{f.host}</p>{/if}
        </div>
        {#if f.aktuell}
          <p class="aktuell" data-testid="zabbix-aktuell">{f.aktuell}</p>
          <p class="spanne">Min. {f.min} · Max. {f.max}</p>
          <svg
            class="linie"
            viewBox="0 0 1000 300"
            preserveAspectRatio="none"
            aria-hidden="true"
            focusable="false"
          >
            <line class="grund" x1="0" y1="299" x2="1000" y2="299" />
            <polyline points={f.linie} />
          </svg>
          {#if f.zeiten}
            <p class="zeiten" aria-hidden="true">
              <span>{f.zeiten[0]}</span><span>{f.zeiten[1]}</span><span>{f.zeiten[2]}</span>
            </p>
          {/if}
          <p class="vh">{f.beschreibung}</p>
        {:else}
          <p class="leer">{f.beschreibung}</p>
        {/if}
      </li>
    {/each}
  </ul>
</div>

<style>
  .statistik {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    gap: max(2cqh, calc(20 * var(--px)));
    padding: 5cqh 5cqw;
    /* no summary line at the bottom: room for the ring to the next slide (0.133.8) */
    padding-bottom: calc(5cqh + var(--restzeit-platz, 0px));
    overflow: hidden;
    background: var(--screen-ground);
    color: var(--screen-ink);
    container-type: size;
    font-family: var(--type-screen-body-family);
  }
  h2,
  h3,
  p,
  ul {
    margin: 0;
  }
  .kopf {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: calc(32 * var(--px));
    border-bottom: calc(6 * var(--px)) solid var(--screen-accent);
    padding-bottom: calc(16 * var(--px));
  }
  .titelblock {
    min-width: 0;
  }
  .titel {
    font-family: var(--type-screen-title-family);
    font-weight: var(--type-screen-title-weight);
    color: var(--screen-accent);
    line-height: 1.05;
    font-size: max(calc(44 * var(--px)), min(calc(80 * var(--px)), 6.4cqw) * var(--stufe));
    overflow-wrap: break-word;
  }
  .untertitel,
  .stand,
  .hinweis,
  .spanne,
  .zeiten,
  .leer,
  .host {
    font-size: max(calc(30 * var(--px)), min(calc(36 * var(--px)), 2.6cqw));
  }
  .stand {
    flex: none;
    font-variant-numeric: tabular-nums;
  }
  .hinweis {
    padding: calc(16 * var(--px)) calc(24 * var(--px));
    border-left: calc(8 * var(--px)) solid var(--screen-important);
    background: var(--warning-soft);
  }
  .felder {
    list-style: none;
    padding: 0;
    flex: 1;
    min-height: 0;
    display: grid;
    gap: calc(28 * var(--px));
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-auto-rows: minmax(0, 1fr);
  }
  .eins .felder {
    grid-template-columns: minmax(0, 1fr);
  }
  .hoch .felder {
    grid-template-columns: minmax(0, 1fr);
  }
  .feld {
    display: flex;
    flex-direction: column;
    gap: calc(6 * var(--px));
    min-height: 0;
    padding: calc(20 * var(--px)) calc(24 * var(--px));
    background: var(--surface-subtle);
    border-top: calc(6 * var(--px)) solid var(--screen-accent);
  }
  .feldkopf {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: calc(20 * var(--px));
    min-width: 0;
  }
  .name {
    font-weight: 700;
    font-size: max(calc(32 * var(--px)), min(calc(44 * var(--px)), 3cqw));
    overflow-wrap: break-word;
    min-width: 0;
  }
  .host {
    color: var(--ink-muted);
    flex: none;
    max-width: 45%;
    overflow-wrap: anywhere;
    text-align: right;
  }
  .aktuell {
    font-weight: 700;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    font-size: max(calc(48 * var(--px)), min(calc(96 * var(--px)), 5cqw));
  }
  .viele .aktuell {
    font-size: max(calc(44 * var(--px)), min(calc(72 * var(--px)), 4cqw));
  }
  .spanne,
  .zeiten {
    color: var(--ink-muted);
    font-variant-numeric: tabular-nums;
  }
  /* portrait: the container is narrow, so the sizes follow its width more strongly */
  .hoch .aktuell {
    font-size: max(calc(48 * var(--px)), min(calc(96 * var(--px)), 8cqw));
  }
  .hoch .name {
    font-size: max(calc(32 * var(--px)), min(calc(48 * var(--px)), 4.4cqw));
  }
  .hoch .untertitel,
  .hoch .stand,
  .hoch .hinweis,
  .hoch .spanne,
  .hoch .zeiten,
  .hoch .leer,
  .hoch .host {
    font-size: max(calc(30 * var(--px)), min(calc(40 * var(--px)), 3.6cqw));
  }
  .linie {
    flex: 1;
    min-height: calc(60 * var(--px));
    width: 100%;
  }
  .linie polyline {
    fill: none;
    stroke: var(--screen-accent);
    stroke-width: 3;
    stroke-linejoin: round;
    stroke-linecap: round;
    vector-effect: non-scaling-stroke;
  }
  .linie .grund {
    stroke: var(--line-soft);
    stroke-width: 1;
    vector-effect: non-scaling-stroke;
  }
  .zeiten {
    display: flex;
    justify-content: space-between;
  }
  .vh {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
