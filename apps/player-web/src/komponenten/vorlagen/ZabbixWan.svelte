<script lang="ts">
  // „Zabbix-WAN“ (spec 8.3, 0.116.0): per firewall the links with state and traffic (bar = share
  // of the bandwidth) and the SD-WAN health checks with latency, jitter and loss. State always
  // as word and sign, never only as colour.
  import type { ZabbixFolie } from '@infobildschirme/manifest';
  import { onMount } from 'svelte';
  import { live, liveBeobachten } from '../../lib/live.svelte.ts';
  import { wanDaten, type WanZustand } from '../../lib/zabbix.ts';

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
  const d = $derived(wanDaten(folie, live.daten, zeitzone, jetzt));
  const stufe = $derived(d.titel.length <= 30 ? 1 : d.titel.length <= 55 ? 0.8 : 0.64);
  const zeichen = (z: WanZustand) =>
    z === 'gut' ? '✓' : z === 'erhoeht' || z === 'aus' ? '!' : '?';
  // with many firewalls only the first ones fit; the rest as count
  const sichtbar = $derived(d.gruppen.slice(0, 2));
</script>

<div class="wan" class:hoch data-testid="zabbix-wan">
  <header class="kopf">
    <h2 class="titel" style:--stufe={stufe}>{d.titel}</h2>
    {#if d.stand}<p class="stand" data-testid="zabbix-stand">Stand {d.stand} Uhr</p>{/if}
  </header>
  {#if d.hinweis}
    <p class="hinweis" data-testid="zabbix-hinweis">{d.hinweis}</p>
  {/if}

  <div class="gruppen">
    {#each sichtbar as g, gi (gi)}
      <section class="gruppe" data-testid="wan-gruppe">
        {#if g.name}<h3 class="fw">{g.name}</h3>{/if}
        <div class="spalten">
          <div class="spalte">
            <h4>Leitungen</h4>
            <ul>
              {#each g.leitungen as l, i (i)}
                <li class={`zeile z--${l.zustand}`} data-testid="wan-leitung">
                  <div class="zeile-kopf">
                    <span class="name">{l.name}</span>
                    <span class="marke">
                      <span class="zeichen" aria-hidden="true">{zeichen(l.zustand)}</span>{l.wort}
                    </span>
                  </div>
                  <div class="verkehr">
                    <span class="richtung">↓ {l.ein}</span>
                    <span class="balken" aria-hidden="true">
                      <span style:width={`${l.einProzent ?? 0}%`}></span>
                    </span>
                    <span class="richtung">↑ {l.aus}</span>
                    <span class="balken" aria-hidden="true">
                      <span style:width={`${l.ausProzent ?? 0}%`}></span>
                    </span>
                  </div>
                </li>
              {:else}
                <li class="leer">Keine Leitungen in den SD-WAN-Prüfungen</li>
              {/each}
            </ul>
          </div>
          <div class="spalte">
            <h4>Qualität (SD-WAN-Prüfungen)</h4>
            <ul>
              {#each g.pruefungen as p, i (i)}
                <li class={`zeile z--${p.zustand}`} data-testid="wan-pruefung">
                  <div class="zeile-kopf">
                    <span class="name">{p.name}</span>
                    <span class="marke">
                      <span class="zeichen" aria-hidden="true">{zeichen(p.zustand)}</span>{p.wort}
                    </span>
                  </div>
                  {#if p.werte}<p class="werte">{p.werte}</p>{/if}
                </li>
              {/each}
            </ul>
          </div>
        </div>
      </section>
    {/each}
    {#if d.gruppen.length > sichtbar.length}
      <p class="weitere">+{d.gruppen.length - sichtbar.length} weitere Firewalls</p>
    {/if}
  </div>

  {#if d.zusammenfassung}
    <p class="zusammenfassung" data-testid="wan-zusammenfassung">{d.zusammenfassung}</p>
  {/if}
</div>

<style>
  .wan {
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
  h4,
  p,
  ul {
    margin: 0;
  }
  ul {
    list-style: none;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: calc(14 * var(--px));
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
  .werte,
  .verkehr,
  .leer {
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
  .gruppen {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: calc(24 * var(--px));
    overflow: hidden;
  }
  .fw {
    font-size: max(calc(34 * var(--px)), min(calc(40 * var(--px)), 2.8cqw));
    font-weight: 700;
    margin-bottom: calc(10 * var(--px));
  }
  .spalten {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: calc(48 * var(--px));
  }
  .hoch .spalten {
    grid-template-columns: 1fr;
    gap: calc(20 * var(--px));
  }
  h4 {
    font-size: max(calc(30 * var(--px)), min(calc(34 * var(--px)), 2.4cqw));
    color: var(--ink-muted);
    font-weight: 600;
    margin-bottom: calc(10 * var(--px));
  }
  .zeile {
    --farbe: var(--ink-muted);
    border-left: calc(8 * var(--px)) solid var(--farbe);
    padding: calc(8 * var(--px)) 0 calc(8 * var(--px)) calc(20 * var(--px));
    background: var(--surface-subtle);
  }
  .z--gut {
    --farbe: var(--success);
  }
  .z--erhoeht {
    --farbe: var(--warning);
  }
  .z--aus {
    --farbe: var(--danger);
  }
  .zeile-kopf {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: calc(16 * var(--px));
    padding-right: calc(16 * var(--px));
    font-size: max(calc(34 * var(--px)), min(calc(40 * var(--px)), 2.8cqw));
  }
  .name {
    font-weight: 700;
    min-width: 0;
    overflow-wrap: break-word;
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
  .verkehr {
    display: grid;
    grid-template-columns: auto 1fr;
    align-items: center;
    column-gap: calc(16 * var(--px));
    padding-right: calc(16 * var(--px));
    font-variant-numeric: tabular-nums;
  }
  .balken {
    height: calc(12 * var(--px));
    background: var(--line);
    border-radius: calc(6 * var(--px));
    overflow: hidden;
  }
  .balken span {
    display: block;
    height: 100%;
    background: var(--screen-accent);
    border-radius: inherit;
  }
  .werte {
    font-variant-numeric: tabular-nums;
  }
  .weitere,
  .leer {
    color: var(--ink-muted);
  }
  .zusammenfassung {
    font-weight: 600;
  }
</style>
