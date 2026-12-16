<script lang="ts">
  // „Zabbix-Karte“ (spec 8.3, 0.115.0): hosts on the background of the editor, lines between
  // them, the state of every host as word (problems: severity, „Fehlt in Zabbix“) and colour.
  // Positions are in percent of a box with the aspect of the map, like in the editor.
  import type { ZabbixFolie } from '@infobildschirme/manifest';
  import { onMount } from 'svelte';
  import { live, liveBeobachten } from '../../lib/live.svelte.ts';
  import { medienUrl } from '../../lib/wiedergabe.ts';
  import { karteDaten } from '../../lib/zabbix.ts';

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
  const d = $derived(karteDaten(folie, live.daten, zeitzone, jetzt));
  const k = $derived(folie.karte!);
  const stufe = $derived(d.titel.length <= 30 ? 1 : d.titel.length <= 55 ? 0.8 : 0.64);
</script>

<div class="karte" class:hoch data-testid="zabbix-karte">
  <header class="kopf">
    <h2 class="titel" style:--stufe={stufe}>{d.titel}</h2>
    {#if d.stand}<p class="stand" data-testid="zabbix-stand">Stand {d.stand} Uhr</p>{/if}
  </header>
  {#if d.hinweis}
    <p class="hinweis" data-testid="zabbix-hinweis">{d.hinweis}</p>
  {/if}

  <div class="feld">
    <div class={`box box--${k.format}`} class:raster={!k.hintergrund}>
      {#if k.hintergrund}
        <img src={medienUrl(k.hintergrund)} alt="" decoding="async" />
      {/if}
      <svg class="linien" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {#each d.linien as l, i (i)}
          <line x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} class:schwer={l.schwer} />
        {/each}
      </svg>
      <ul class="knoten-liste" aria-label="Hosts auf der Karte">
        {#each d.knoten as n (n.id)}
          <li
            class={`knoten knoten--${n.zustand} ${n.grad !== null ? `grad-${n.grad}` : ''}`}
            style:left={`${n.x}%`}
            style:top={`${n.y}%`}
            data-testid="karte-knoten"
          >
            <span class="punkt" aria-hidden="true">
              {n.zustand === 'ok'
                ? '✓'
                : n.zustand === 'problem'
                  ? '!'
                  : n.zustand === 'fehlt'
                    ? '?'
                    : ''}
            </span>
            <span class="text">
              <span class="name">{n.name}</span>
              {#if n.wort}<span class="wort">{n.wort}</span>{/if}
              {#if n.zustand === 'ok'}<span class="vh">kein Problem</span>{/if}
            </span>
          </li>
        {/each}
      </ul>
    </div>
  </div>

  {#if d.zusammenfassung}
    <p class="zusammenfassung" data-testid="karte-zusammenfassung">{d.zusammenfassung}</p>
  {/if}
</div>

<style>
  .karte {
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
  p,
  ul {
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
  .zusammenfassung {
    font-size: max(calc(30 * var(--px)), min(calc(36 * var(--px)), 2.6cqw));
  }
  .hoch .stand,
  .hoch .hinweis,
  .hoch .zusammenfassung {
    font-size: max(calc(30 * var(--px)), min(calc(40 * var(--px)), 3.6cqw));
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
  .feld {
    flex: 1;
    min-height: 0;
    container-type: size;
    display: grid;
    place-items: center;
  }
  .box {
    position: relative;
    overflow: hidden;
  }
  .box--quer {
    width: min(100cqw, 100cqh * 16 / 9);
    aspect-ratio: 16 / 9;
  }
  .box--hoch {
    width: min(100cqw, 100cqh * 9 / 16);
    aspect-ratio: 9 / 16;
  }
  .raster {
    background-color: var(--surface-subtle);
    background-image:
      linear-gradient(var(--line) 1px, transparent 1px),
      linear-gradient(90deg, var(--line) 1px, transparent 1px);
    background-size: 10% 10%;
  }
  .box img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
  .linien {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  .linien line {
    stroke: var(--ink-muted);
    stroke-width: 3;
    vector-effect: non-scaling-stroke;
  }
  .linien line.schwer {
    stroke-dasharray: 10 6;
  }
  .knoten-liste {
    list-style: none;
    padding: 0;
  }
  .knoten {
    position: absolute;
    transform: translate(-50%, -50%);
    display: flex;
    align-items: center;
    gap: calc(10 * var(--px));
    padding: calc(6 * var(--px)) calc(16 * var(--px)) calc(6 * var(--px)) calc(6 * var(--px));
    border-radius: 999px;
    background: var(--screen-ground);
    border: calc(3 * var(--px)) solid var(--farbe, var(--ink-muted));
    font-size: max(calc(30 * var(--px)), min(calc(34 * var(--px)), 2cqw));
    white-space: nowrap;
    max-width: 40%;
  }
  .punkt {
    display: grid;
    place-items: center;
    flex: none;
    width: 1.4em;
    height: 1.4em;
    border-radius: 50%;
    background: var(--farbe, var(--ink-muted));
    color: var(--ink-inverse);
    font-weight: 700;
    line-height: 1;
  }
  .text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .wort {
    font-weight: 700;
    font-size: 0.9em;
  }
  .knoten--ok {
    --farbe: var(--success);
  }
  .knoten--fehlt {
    --farbe: var(--ink-muted);
    border-style: dashed;
  }
  .knoten--unbekannt {
    --farbe: var(--line-control);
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
  .vh {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
