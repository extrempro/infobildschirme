<script lang="ts">
  // „Zabbix-Übersicht“ (spec 8.3): open problems per severity, monitored hosts and the worst
  // problems with host and duration. Severity always as word and number, colour only adds to
  // it (design rules). The figures come live; old or missing ones are said in words.
  import type { ZabbixFolie } from '@infobildschirme/manifest';
  import { onMount } from 'svelte';
  import { live, liveBeobachten } from '../../lib/live.svelte.ts';
  import { zabbixDaten } from '../../lib/zabbix.ts';

  let { folie, hoch, zeitzone }: { folie: ZabbixFolie; hoch: boolean; zeitzone: string } = $props();

  // real clock: the age of the figures does not follow the time travel of the preview
  let jetzt = $state(Date.now());
  onMount(() => {
    const stopp = liveBeobachten();
    const t = setInterval(() => (jetzt = Date.now()), 15_000);
    return () => {
      stopp();
      clearInterval(t);
    };
  });
  const d = $derived(zabbixDaten(folie, live.daten, hoch, zeitzone, jetzt));
  const stufe = $derived(d.titel.length <= 30 ? 1 : d.titel.length <= 55 ? 0.8 : 0.64);
  const anzahl = (n: number) => n.toLocaleString('de-DE');
</script>

<div class="zabbix" class:hoch data-testid="zabbix">
  <header class="kopf">
    <h2 class="titel" style:--stufe={stufe}>{d.titel}</h2>
    {#if d.stand}<p class="stand" data-testid="zabbix-stand">Stand {d.stand} Uhr</p>{/if}
  </header>

  {#if d.hinweis}
    <p class="hinweis" data-testid="zabbix-hinweis">{d.hinweis}</p>
  {/if}

  {#if d.kacheln}
    <ul class="kacheln" aria-label="Offene Probleme nach Schweregrad">
      {#each d.kacheln as k (k.grad)}
        <li class={`kachel grad-${k.grad}`} class:null={k.n === 0} data-testid="zabbix-kachel">
          <span class="zahl">{anzahl(k.n)}</span>
          <span class="wort">{k.name}</span>
        </li>
      {/each}
    </ul>

    <div class="unten">
      <p class="hosts" data-testid="zabbix-hosts">
        <span class="zahl-klein">{anzahl(d.hosts ?? 0)}</span> Hosts überwacht
      </p>
      {#if d.probleme.length === 0}
        <p class="ruhig" data-testid="zabbix-ruhig">Keine offenen Probleme.</p>
      {:else}
        <ol class="probleme">
          {#each d.probleme as p, i (i)}
            <li class={`problem grad-${p.schweregrad}`} data-testid="zabbix-problem">
              <span class="grad">{p.grad}</span>
              <span class="was">
                <span class="name">{p.name}</span>
                {#if p.host}<span class="host">{p.host}</span>{/if}
              </span>
              <span class="dauer">{p.dauer}</span>
            </li>
          {/each}
        </ol>
        {#if d.weitere > 0}
          <p class="weitere" data-testid="zabbix-weitere">
            und {anzahl(d.weitere)} weitere {d.weitere === 1 ? 'Problem' : 'Probleme'}
          </p>
        {/if}
      {/if}
    </div>
  {/if}
</div>

<style>
  .zabbix {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    gap: max(2.4cqh, calc(24 * var(--px)));
    /* safety margin 5 % (design rules) */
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
  p,
  ul,
  ol {
    margin: 0;
  }
  .kopf {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: calc(32 * var(--px));
    border-bottom: calc(6 * var(--px)) solid var(--screen-accent);
    padding-bottom: calc(16 * var(--px));
  }
  .titel {
    font-family: var(--type-screen-title-family);
    font-weight: var(--type-screen-title-weight);
    color: var(--screen-accent);
    line-height: 1.05;
    font-size: max(calc(44 * var(--px)), min(calc(88 * var(--px)), 7cqw) * var(--stufe));
    overflow-wrap: break-word;
    min-width: 0;
  }
  .stand,
  .hosts,
  .weitere,
  .ruhig {
    font-size: max(calc(30 * var(--px)), min(calc(40 * var(--px)), 3cqw));
  }
  .stand {
    flex: none;
    font-variant-numeric: tabular-nums;
  }
  .hinweis {
    padding: calc(16 * var(--px)) calc(24 * var(--px));
    border-left: calc(8 * var(--px)) solid var(--screen-important);
    background: var(--warning-soft);
    font-size: max(calc(30 * var(--px)), min(calc(40 * var(--px)), 3cqw));
  }
  .kacheln {
    list-style: none;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: calc(20 * var(--px));
  }
  .hoch .kacheln {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .kachel {
    display: flex;
    flex-direction: column;
    gap: calc(6 * var(--px));
    padding: calc(20 * var(--px)) calc(20 * var(--px)) calc(16 * var(--px));
    border-top: calc(10 * var(--px)) solid var(--farbe);
    background: var(--surface-subtle);
    min-width: 0;
  }
  .kachel .zahl {
    font-weight: 700;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    font-size: max(calc(56 * var(--px)), min(calc(120 * var(--px)), 7cqw));
  }
  .hoch .kachel .zahl {
    font-size: max(calc(56 * var(--px)), min(calc(120 * var(--px)), 14cqw));
  }
  .kachel .wort {
    font-size: max(calc(30 * var(--px)), min(calc(36 * var(--px)), 2.2cqw));
    overflow-wrap: anywhere;
  }
  .hoch .kachel .wort {
    font-size: max(calc(30 * var(--px)), min(calc(36 * var(--px)), 4.4cqw));
  }
  .kachel.null {
    border-top-color: var(--line-soft);
    color: var(--ink-muted);
  }
  .grad-5 {
    --farbe: var(--danger);
  }
  .grad-4 {
    --farbe: var(--screen-important);
  }
  .grad-3,
  .grad-2 {
    --farbe: var(--warning);
  }
  .grad-1 {
    --farbe: var(--screen-accent);
  }
  .grad-0 {
    --farbe: var(--ink-muted);
  }
  .unten {
    display: flex;
    flex-direction: column;
    gap: calc(16 * var(--px));
    min-height: 0;
  }
  .zahl-klein {
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .probleme {
    list-style: none;
    padding: 0;
    display: flex;
    flex-direction: column;
  }
  .problem {
    display: grid;
    grid-template-columns: 9em minmax(0, 1fr) auto;
    align-items: baseline;
    gap: calc(24 * var(--px));
    padding: calc(12 * var(--px)) 0 calc(12 * var(--px)) calc(20 * var(--px));
    border-left: calc(8 * var(--px)) solid var(--farbe);
    border-bottom: 1px solid var(--line);
    font-size: max(calc(36 * var(--px)), min(calc(40 * var(--px)), 2.6cqw));
  }
  .hoch .problem {
    grid-template-columns: minmax(0, 1fr) auto;
    font-size: max(calc(36 * var(--px)), min(calc(40 * var(--px)), 4.6cqw));
  }
  .hoch .problem .grad {
    grid-column: 1 / -1;
  }
  .grad {
    font-weight: 700;
  }
  .was {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .name {
    overflow-wrap: break-word;
  }
  /* at least 30 px (design rules): 0.84 of at least 36 px */
  .host {
    color: var(--ink-muted);
    font-size: 0.84em;
  }
  .dauer {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
</style>
