<script lang="ts">
  // „Zabbix-Host-Gruppen“ (spec 8.3, 0.119.0): per host group the hosts without problem and the
  // hosts per worst severity; groups with problems first. State as word and sign, never only as
  // colour.
  import type { ZabbixFolie } from '@infobildschirme/manifest';
  import { onMount } from 'svelte';
  import { live, liveBeobachten } from '../../lib/live.svelte.ts';
  import { gruppenDaten } from '../../lib/zabbix.ts';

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
  const d = $derived(gruppenDaten(folie, live.daten, hoch, zeitzone, jetzt));
  const stufe = $derived(d.titel.length <= 30 ? 1 : d.titel.length <= 55 ? 0.8 : 0.64);
  const farbe = (grad: number | null) =>
    grad === null ? '' : grad >= 4 ? 'schwer' : grad >= 2 ? 'mittel' : 'leicht';
</script>

<div class="fw" class:hoch data-testid="zabbix-gruppen">
  <header class="kopf">
    <h2 class="titel" style:--stufe={stufe}>{d.titel}</h2>
    {#if d.stand}<p class="stand" data-testid="zabbix-stand">Stand {d.stand} Uhr</p>{/if}
  </header>
  {#if d.hinweis}
    <p class="hinweis" data-testid="zabbix-hinweis">{d.hinweis}</p>
  {/if}

  <ul class="zeilen">
    {#each d.zeilen as z, i (i)}
      <li class={`zeile z--${z.zustand} ${farbe(z.grad)}`} data-testid="gruppe-zeile">
        <span class="zeichen" aria-hidden="true">{z.zustand === 'ok' ? '✓' : '!'}</span>
        <span class="text">
          <span class="name">{z.name}</span>
          <span class="zahl">{z.zahl}</span>
        </span>
        <span class="wort">{z.wort}</span>
      </li>
    {/each}
  </ul>
  {#if d.weitere > 0}
    <p class="weitere">+{d.weitere} weitere {d.weitere === 1 ? 'Gruppe' : 'Gruppen'}</p>
  {/if}
  {#if d.zusammenfassung}
    <p class="zusammenfassung" data-testid="gruppen-zusammenfassung">{d.zusammenfassung}</p>
  {/if}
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
  ul {
    list-style: none;
    padding: 0;
  }
  .zeilen {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: 1fr 1fr;
    align-content: start;
    gap: calc(16 * var(--px)) calc(40 * var(--px));
    overflow: hidden;
  }
  .hoch .zeilen {
    grid-template-columns: 1fr;
  }
  .zeile {
    --farbe: var(--ink-muted);
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    gap: calc(16 * var(--px));
    border-left: calc(8 * var(--px)) solid var(--farbe);
    background: var(--surface-subtle);
    padding: calc(12 * var(--px)) calc(20 * var(--px));
    font-size: max(calc(30 * var(--px)), min(calc(36 * var(--px)), 2.5cqw));
  }
  .z--ok {
    --farbe: var(--success);
  }
  .schwer {
    --farbe: var(--danger);
  }
  .mittel {
    --farbe: var(--screen-important);
  }
  .leicht {
    --farbe: var(--warning);
  }
  .zeichen {
    display: inline-grid;
    place-items: center;
    width: 1.2em;
    height: 1.2em;
    border-radius: 50%;
    background: var(--farbe);
    color: var(--ink-inverse);
    font-size: 0.8em;
  }
  .text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .name {
    font-weight: 700;
    overflow-wrap: break-word;
  }
  .zahl {
    color: var(--ink-muted);
    font-variant-numeric: tabular-nums;
  }
  .wort {
    color: var(--farbe);
    font-weight: 700;
    text-align: right;
  }
  .weitere {
    color: var(--ink-muted);
  }
  .zusammenfassung {
    font-weight: 600;
  }
</style>
