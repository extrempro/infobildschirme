<script lang="ts">
  // „Zabbix-WLAN“ (spec 8.3, 0.118.0): access points online and connected devices as two tiles,
  // then per site the APs and devices, and the APs that are down. State as word and sign,
  // never only as colour.
  import type { ZabbixFolie } from '@infobildschirme/manifest';
  import { onMount } from 'svelte';
  import { live, liveBeobachten } from '../../lib/live.svelte.ts';
  import { wlanDaten } from '../../lib/zabbix.ts';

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
  const zeichen = (z: 'ok' | 'problem' | 'unbekannt') =>
    z === 'ok' ? '✓' : z === 'problem' ? '!' : '?';
</script>

<div class="wlan" class:hoch data-testid="zabbix-wlan">
  <header class="kopf">
    <h2 class="titel" style:--stufe={stufe}>{d.titel}</h2>
    {#if d.stand}<p class="stand" data-testid="zabbix-stand">Stand {d.stand} Uhr</p>{/if}
  </header>
  {#if d.hinweis}
    <p class="hinweis" data-testid="zabbix-hinweis">{d.hinweis}</p>
  {/if}

  {#if d.aps}
    <div class="kacheln">
      <section class={`kachel z--${d.aps.zustand}`} data-testid="wlan-aps">
        <h3>Access Points online</h3>
        <p class="gross">{d.aps.text}</p>
        <p class="unter">
          <span class="zeichen" aria-hidden="true">{zeichen(d.aps.zustand)}</span>{d.aps.unter}
        </p>
      </section>
      {#if d.geraete !== null}
        <section class="kachel" data-testid="wlan-geraete">
          <h3>Verbundene Geräte</h3>
          <p class="gross">{d.geraete}</p>
        </section>
      {/if}
    </div>

    <div class="spalten">
      <section class="spalte">
        <h3>Je Standort</h3>
        <ul>
          {#each d.standorte as s, i (i)}
            <li class={`zeile z--${s.zustand}`} data-testid="wlan-standort">
              <span class="zeichen" aria-hidden="true">{zeichen(s.zustand)}</span>
              <span class="name">{s.name}</span>
              <span class="aps">{s.aps}</span>
              <span class="geraete">{s.geraete}</span>
            </li>
          {/each}
        </ul>
        {#if d.weitereStandorte > 0}
          <p class="weitere">+{d.weitereStandorte} weitere Standorte</p>
        {/if}
      </section>
      <section class="spalte">
        <h3>Unten</h3>
        {#if d.unten.length}
          <ul>
            {#each d.unten as u, i (i)}
              <li class="zeile z--problem" data-testid="wlan-unten">
                <span class="zeichen" aria-hidden="true">!</span>
                <span class="name">{u.name}</span>
                <span class="aps">{u.wort}</span>
              </li>
            {/each}
          </ul>
          {#if d.weitereUnten > 0}
            <p class="weitere">+{d.weitereUnten} weitere</p>
          {/if}
        {:else}
          <p class="leer">Alle Access Points sind online.</p>
        {/if}
      </section>
    </div>
  {/if}
</div>

<style>
  .wlan {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    gap: max(2cqh, calc(20 * var(--px)));
    padding: 5cqh 5cqw;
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
  ul {
    list-style: none;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: calc(10 * var(--px));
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
  .leer,
  .unter,
  .zeile {
    font-size: max(calc(30 * var(--px)), min(calc(36 * var(--px)), 2.5cqw));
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
  .kacheln {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: calc(40 * var(--px));
  }
  .kachel {
    --farbe: var(--ink-muted);
    background: var(--surface-subtle);
    border-left: calc(8 * var(--px)) solid var(--farbe);
    padding: calc(16 * var(--px)) calc(24 * var(--px));
  }
  h3 {
    font-size: max(calc(30 * var(--px)), min(calc(34 * var(--px)), 2.4cqw));
    color: var(--ink-muted);
    font-weight: 600;
    margin-bottom: calc(8 * var(--px));
  }
  .gross {
    font-size: max(calc(64 * var(--px)), min(calc(96 * var(--px)), 6cqw));
    font-weight: 700;
    line-height: 1.1;
    font-variant-numeric: tabular-nums;
  }
  .unter {
    color: var(--farbe);
    font-weight: 700;
    display: flex;
    gap: calc(10 * var(--px));
    align-items: center;
  }
  .z--ok {
    --farbe: var(--success);
  }
  .z--problem {
    --farbe: var(--screen-important);
  }
  .z--unbekannt {
    --farbe: var(--ink-muted);
  }
  .spalten {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: 3fr 2fr;
    gap: calc(48 * var(--px));
    overflow: hidden;
  }
  .hoch .spalten {
    grid-template-columns: 1fr;
    align-content: start;
  }
  .zeile {
    display: grid;
    grid-template-columns: auto 1fr auto auto;
    align-items: baseline;
    column-gap: calc(16 * var(--px));
    padding: calc(6 * var(--px)) calc(16 * var(--px));
    border-left: calc(6 * var(--px)) solid var(--farbe);
    background: var(--surface-subtle);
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
    flex: none;
  }
  .name {
    font-weight: 700;
    min-width: 0;
    overflow-wrap: break-word;
  }
  .aps,
  .geraete {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .geraete {
    color: var(--ink-muted);
    min-width: 7em;
    text-align: right;
  }
  .weitere,
  .leer {
    color: var(--ink-muted);
    margin-top: calc(10 * var(--px));
  }
</style>
