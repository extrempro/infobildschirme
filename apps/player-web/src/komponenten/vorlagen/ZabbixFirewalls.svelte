<script lang="ts">
  // „Zabbix-Firewalls“ (spec 8.3, 0.117.0): per firewall its worst open problem, CPU, memory
  // and disk as bars with value and word from 80 %, runtime, HA and sessions. Problems first.
  // State always as word and sign, never only as colour.
  import type { ZabbixFolie } from '@infobildschirme/manifest';
  import { onMount } from 'svelte';
  import { live, liveBeobachten } from '../../lib/live.svelte.ts';
  import { firewallsDaten } from '../../lib/zabbix.ts';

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
  const d = $derived(firewallsDaten(folie, live.daten, zeitzone, jetzt));
  const stufe = $derived(d.titel.length <= 30 ? 1 : d.titel.length <= 55 ? 0.8 : 0.64);
  const farbe = (grad: number | null) =>
    grad === null || grad < 0 ? '' : grad >= 4 ? 'schwer' : grad >= 2 ? 'mittel' : 'leicht';
</script>

<div class="fw" class:hoch data-testid="zabbix-firewalls">
  <header class="kopf">
    <h2 class="titel" style:--stufe={stufe}>{d.titel}</h2>
    {#if d.stand}<p class="stand" data-testid="zabbix-stand">Stand {d.stand} Uhr</p>{/if}
  </header>
  {#if d.hinweis}
    <p class="hinweis" data-testid="zabbix-hinweis">{d.hinweis}</p>
  {/if}

  <ul class="karten" class:eine={d.karten.length === 1}>
    {#each d.karten as k, i (i)}
      <li class={`karte z--${k.zustand} ${farbe(k.grad)}`} data-testid="firewall-karte">
        <div class="karte-kopf">
          <h3 class="name">
            {k.name}{#if k.standort}<span class="ort">{` · ${k.standort}`}</span>{/if}
          </h3>
          <span class="marke">
            <span class="zeichen" aria-hidden="true">
              {k.zustand === 'ok' ? '✓' : k.zustand === 'problem' ? '!' : '?'}
            </span>{k.wort}
          </span>
        </div>
        <dl class="werte">
          {#each k.werte as w (w.name)}
            <div class={`wert w--${w.stufe}`}>
              <dt>{w.name}</dt>
              <dd>
                <span class="balken" aria-hidden="true">
                  <span style:width={`${w.prozent ?? 0}%`}></span>
                </span>
                <span class="zahl">{w.text}</span>
              </dd>
            </div>
          {/each}
        </dl>
        {#if k.angaben.length}<p class="angaben">{k.angaben.join(' · ')}</p>{/if}
        {#if k.hinweis}<p class="neu">{k.hinweis}</p>{/if}
      </li>
    {/each}
  </ul>
  {#if d.weitere > 0}
    <p class="weitere">+{d.weitere} weitere {d.weitere === 1 ? 'Firewall' : 'Firewalls'}</p>
  {/if}

  {#if d.zusammenfassung}
    <p class="zusammenfassung" data-testid="firewalls-zusammenfassung">{d.zusammenfassung}</p>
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
  h3,
  p,
  ul,
  dl,
  dd {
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
  .karten {
    flex: 1;
    min-height: 0;
    list-style: none;
    padding: 0;
    display: grid;
    grid-template-columns: 1fr 1fr;
    align-content: start;
    gap: calc(28 * var(--px)) calc(40 * var(--px));
    overflow: hidden;
  }
  .karten.eine,
  .hoch .karten {
    grid-template-columns: 1fr;
  }
  .karte {
    --farbe: var(--ink-muted);
    border-left: calc(8 * var(--px)) solid var(--farbe);
    background: var(--surface-subtle);
    padding: calc(16 * var(--px)) calc(24 * var(--px));
    display: flex;
    flex-direction: column;
    gap: calc(12 * var(--px));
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
  .karte-kopf {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: calc(16 * var(--px));
    font-size: max(calc(36 * var(--px)), min(calc(44 * var(--px)), 3cqw));
  }
  .name {
    font-size: inherit;
    font-weight: 700;
    min-width: 0;
    overflow-wrap: break-word;
  }
  .ort {
    font-weight: 400;
  }
  .marke {
    flex: none;
    color: var(--farbe);
    font-weight: 700;
    display: inline-flex;
    gap: calc(8 * var(--px));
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
  .werte {
    display: flex;
    flex-direction: column;
    gap: calc(8 * var(--px));
    font-size: max(calc(30 * var(--px)), min(calc(34 * var(--px)), 2.4cqw));
  }
  .wert {
    --balken: var(--screen-accent);
    display: grid;
    grid-template-columns: 6.5em 1fr;
    align-items: center;
  }
  .wert dt {
    color: var(--ink-muted);
  }
  .wert dd {
    display: grid;
    grid-template-columns: 1fr 7em;
    align-items: center;
    gap: calc(16 * var(--px));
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
  .zahl {
    font-variant-numeric: tabular-nums;
    text-align: right;
    white-space: nowrap;
  }
  .balken {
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
  .neu {
    color: var(--warning);
    font-weight: 600;
  }
  .weitere {
    color: var(--ink-muted);
  }
  .zusammenfassung {
    font-weight: 600;
  }
</style>
