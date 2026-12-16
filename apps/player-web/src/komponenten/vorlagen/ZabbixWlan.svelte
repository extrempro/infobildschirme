<script lang="ts">
  // „Zabbix-WLAN“ (spec 8.3, 0.118.0; 0.121.0 table): up to three tiles (access points online,
  // devices, traffic), below one row per site with fixed columns and the most important finding.
  // State as word and sign, never only as colour.
  import type { ZabbixFolie } from '@infobildschirme/manifest';
  import { onMount } from 'svelte';
  import { live, liveBeobachten } from '../../lib/live.svelte.ts';
  import { wlanDaten, type WlanZustand } from '../../lib/zabbix.ts';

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
  const d = $derived(wlanDaten(folie, live.daten, hoch, zeitzone, jetzt));
  const stufe = $derived(d.titel.length <= 30 ? 1 : d.titel.length <= 55 ? 0.8 : 0.64);
  const zeichen = (z: WlanZustand) => (z === 'ok' ? '✓' : z === 'unbekannt' ? '?' : '!');
</script>

<div class="wlan" class:hoch data-testid="zabbix-wlan">
  <header class="kopf">
    <h2 class="titel" style:--stufe={stufe}>{d.titel}</h2>
    {#if d.stand}<p class="stand" data-testid="zabbix-stand">Stand {d.stand} Uhr</p>{/if}
  </header>
  {#if d.hinweis}
    <p class="hinweis" data-testid="zabbix-hinweis">{d.hinweis}</p>
  {/if}

  {#if d.kacheln.length}
    <div class="kacheln">
      {#each d.kacheln as k (k.titel)}
        <section class={`kachel z--${k.zustand}`} data-testid="wlan-kachel">
          <h3>{k.titel}</h3>
          <p class="gross">{k.wert}</p>
          {#if k.unter}
            <p class="unter">
              {#if k.zustand !== 'ok'}<span class="zeichen" aria-hidden="true">
                  {zeichen(k.zustand)}
                </span>{/if}{k.unter}
            </p>
          {/if}
        </section>
      {/each}
    </div>
  {/if}

  {#if d.zeilen.length}
    <table class="tabelle" class:ohne-verkehr={!d.mitVerkehr}>
      <caption class="vh">Access Points je Standort</caption>
      <thead>
        <tr>
          <th scope="col"><span class="vh">Zustand</span></th>
          <th scope="col">Standort</th>
          <th scope="col" class="zahl">Access Points</th>
          <th scope="col" class="zahl">Geräte</th>
          {#if d.mitVerkehr}<th scope="col" class="zahl">Verkehr ↓</th>{/if}
          <th scope="col" class="auff">Auffällig</th>
        </tr>
      </thead>
      <tbody>
        {#each d.zeilen as z, i (i)}
          <tr class={`z--${z.zustand}`} data-testid="wlan-standort">
            <td><span class="zeichen" aria-hidden="true">{zeichen(z.zustand)}</span></td>
            <th scope="row">{z.name}</th>
            <td class="zahl">{z.aps}</td>
            <td class="zahl">{z.geraete}</td>
            {#if d.mitVerkehr}<td class="zahl">{z.verkehr}</td>{/if}
            <td class="auff" class:leer={z.auffaellig === '–'}>{z.auffaellig}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    {#if d.weitere > 0}
      <p class="weitere">+{d.weitere} weitere Standorte</p>
    {/if}
  {/if}
</div>

<style>
  .wlan {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    gap: max(2.4cqh, calc(24 * var(--px)));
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
  .vh {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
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
  .weitere,
  .unter,
  h3 {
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
  .z--ok {
    --farbe: var(--success);
  }
  .z--hinweis {
    --farbe: var(--warning);
  }
  .z--problem {
    --farbe: var(--screen-important);
  }
  .z--unbekannt {
    --farbe: var(--ink-muted);
  }
  .kacheln {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: calc(48 * var(--px));
  }
  .hoch .kacheln {
    gap: calc(28 * var(--px));
  }
  .kachel {
    border-top: calc(8 * var(--px)) solid var(--ink-muted);
    padding-top: calc(14 * var(--px));
    min-width: 0;
  }
  .kachel.z--problem,
  .kachel.z--unbekannt {
    border-top-color: var(--farbe);
  }
  h3 {
    color: var(--ink-muted);
    font-weight: 400;
  }
  .gross {
    font-size: max(calc(56 * var(--px)), min(calc(80 * var(--px)), 4.8cqw));
    font-weight: 700;
    line-height: 1.15;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .hoch .gross {
    font-size: max(calc(48 * var(--px)), min(calc(64 * var(--px)), 4.6cqw));
  }
  .unter {
    color: var(--ink-muted);
    display: flex;
    gap: calc(10 * var(--px));
    align-items: center;
  }
  .kachel.z--problem .unter,
  .kachel.z--unbekannt .unter {
    color: var(--farbe);
    font-weight: 700;
  }
  .zeichen {
    display: inline-grid;
    place-items: center;
    flex: none;
    width: 1.2em;
    height: 1.2em;
    border-radius: 50%;
    background: var(--farbe);
    color: var(--ink-inverse);
    font-size: 0.8em;
  }
  .tabelle {
    width: 100%;
    border-collapse: collapse;
    font-size: max(calc(32 * var(--px)), min(calc(36 * var(--px)), 2.5cqw));
    font-variant-numeric: tabular-nums;
  }
  .tabelle thead th {
    text-align: left;
    font-weight: 600;
    color: var(--ink-muted);
    font-size: max(calc(28 * var(--px)), min(calc(30 * var(--px)), 2.1cqw));
    padding: 0 calc(16 * var(--px)) calc(10 * var(--px)) 0;
    border-bottom: calc(4 * var(--px)) solid var(--screen-ink);
    white-space: nowrap;
  }
  .tabelle td,
  .tabelle tbody th {
    padding: calc(14 * var(--px)) calc(16 * var(--px)) calc(14 * var(--px)) 0;
    border-bottom: calc(2 * var(--px)) solid var(--line);
    vertical-align: baseline;
  }
  .tabelle tbody th {
    text-align: left;
    font-weight: 700;
    overflow-wrap: break-word;
  }
  .tabelle td:first-child {
    width: 1.4em;
  }
  .tabelle .zahl {
    text-align: right;
    white-space: nowrap;
  }
  .tabelle td.auff {
    color: var(--farbe);
    font-weight: 600;
  }
  .tabelle th.auff {
    padding-left: calc(16 * var(--px));
  }
  .tabelle td.auff {
    padding-left: calc(16 * var(--px));
  }
  .tabelle td.auff.leer {
    color: var(--ink-muted);
    font-weight: 400;
  }
  /* portrait: the finding gets its own line under the figures */
  .hoch .tabelle tr {
    display: grid;
    /* fixed widths, so the figures of all rows line up */
    grid-template-columns: 1.4em minmax(0, 1fr) 5.4em 3.2em 6em;
    column-gap: calc(16 * var(--px));
    border-bottom: calc(2 * var(--px)) solid var(--line);
    padding: calc(10 * var(--px)) 0;
    align-items: baseline;
  }
  .hoch .tabelle.ohne-verkehr tr {
    grid-template-columns: 1.4em minmax(0, 1fr) 5.4em 3.2em;
  }
  .hoch .tabelle thead tr {
    border-bottom: calc(4 * var(--px)) solid var(--screen-ink);
  }
  .hoch .tabelle td,
  .hoch .tabelle th {
    border: 0;
    padding: 0;
  }
  .hoch .tabelle .auff {
    grid-column: 2 / -1;
    padding-left: 0;
  }
  .hoch .tabelle thead .auff,
  .hoch .tabelle td.auff.leer {
    display: none;
  }
  .weitere {
    color: var(--ink-muted);
  }
</style>
