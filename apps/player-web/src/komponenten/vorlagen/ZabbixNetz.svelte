<script lang="ts">
  // „Zabbix-Netzwerk“ (spec 8.3, 0.127.0): switches and routers of the chosen host groups – four
  // tiles, per site the reachable devices and the highest uplink, the busiest ports and ports with
  // errors. State as word and sign, never only as colour.
  import type { ZabbixFolie } from '@infobildschirme/manifest';
  import { onMount } from 'svelte';
  import { live, liveBeobachten } from '../../lib/live.svelte.ts';
  import { netzDaten, type WlanZustand } from '../../lib/zabbix.ts';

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
  const d = $derived(netzDaten(folie, live.daten, hoch, zeitzone, jetzt));
  const stufe = $derived(d.titel.length <= 30 ? 1 : d.titel.length <= 55 ? 0.8 : 0.64);
  const zeichen = (z: WlanZustand) => (z === 'ok' ? '✓' : z === 'unbekannt' ? '?' : '!');
</script>

<div class="netz" class:hoch data-testid="zabbix-netz">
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
        <section class={`kachel z--${k.zustand}`} data-testid="netz-kachel">
          <h3>{k.titel}</h3>
          <p class="gross">{k.wert}</p>
          <p class="unter">
            {#if k.zustand === 'problem' || k.zustand === 'unbekannt'}<span
                class="zeichen"
                aria-hidden="true"
              >
                {zeichen(k.zustand)}
              </span>{/if}{k.unter}
          </p>
        </section>
      {/each}
    </div>

    <div class="teile">
      <section class="teil">
        <table class="tabelle">
          <caption>Je Standort</caption>
          <thead>
            <tr>
              <th scope="col"><span class="vh">Zustand</span></th>
              <th scope="col">Standort</th>
              <th scope="col" class="zahl">Geräte</th>
              <th scope="col">Uplink (höchster)</th>
            </tr>
          </thead>
          <tbody>
            {#each d.standorte as s, i (i)}
              <tr class={`z--${s.zustand}`} data-testid="netz-standort">
                <td><span class="zeichen" aria-hidden="true">{zeichen(s.zustand)}</span></td>
                <th scope="row">
                  {s.name}
                  {#if s.hinweis}<span class="ort-hinweis">{s.hinweis}</span>{/if}
                </th>
                <td class="zahl">{s.geraete}</td>
                <td class={`uplink w--${s.stufe}`}>
                  <span class="uplink-text">{s.uplink}</span>
                  {#if s.prozent !== null}
                    <span class="balken" aria-hidden="true">
                      <span style:width={`${s.prozent}%`}></span>
                    </span>
                  {/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
        {#if d.weitere > 0}
          <p class="leise">+{d.weitere} weitere Standorte</p>
        {/if}
      </section>

      <section class="teil">
        <h3 class="etikett">Am stärksten ausgelastet</h3>
        {#if d.ports.length}
          <ol class="ports">
            {#each d.ports as p, i (i)}
              <li class={`port w--${p.stufe}`} data-testid="netz-port">
                <span class="port-name"><strong>{p.geraet}</strong> · {p.port}</span>
                <span class="balken" aria-hidden="true">
                  <span style:width={`${p.prozent}%`}></span>
                </span>
                <span class="zahl">{p.text}</span>
              </li>
            {/each}
          </ol>
        {:else}
          <p class="leise">Keine Werte</p>
        {/if}
        <p class="leise" data-testid="netz-fehler">{d.fehler}</p>
      </section>
    </div>

    <p class="legende">
      Uplink = Port mit Beschreibung „Uplink …“ · Auslastung = höhere Richtung zur Geschwindigkeit
    </p>
  {/if}
</div>

<style>
  .netz {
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
    font-size: max(calc(30 * var(--px)), min(calc(32 * var(--px)), 2.3cqw));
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
    --farbe: var(--screen-important);
  }
  .z--problem {
    --farbe: var(--danger);
  }
  .z--unbekannt {
    --farbe: var(--ink-muted);
  }
  .kacheln {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: calc(40 * var(--px));
  }
  .hoch .kacheln {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: calc(28 * var(--px)) calc(40 * var(--px));
  }
  .kachel {
    border-top: calc(8 * var(--px)) solid var(--ink-muted);
    padding-top: calc(12 * var(--px));
    min-width: 0;
  }
  .kachel.z--problem,
  .kachel.z--hinweis {
    border-top-color: var(--farbe);
  }
  .kachel h3 {
    color: var(--ink-muted);
    font-weight: 400;
  }
  .gross {
    font-size: max(calc(52 * var(--px)), min(calc(68 * var(--px)), 4.2cqw));
    font-weight: 700;
    line-height: 1.15;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .unter {
    color: var(--ink-muted);
    display: flex;
    gap: calc(10 * var(--px));
    align-items: baseline;
    overflow-wrap: anywhere;
  }
  .kachel.z--problem .unter {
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
  .teile {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: calc(64 * var(--px));
    overflow: hidden;
  }
  .hoch .teile {
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
    gap: calc(36 * var(--px));
  }
  .teil {
    display: flex;
    flex-direction: column;
    gap: calc(10 * var(--px));
    min-width: 0;
  }
  caption,
  .etikett {
    font-size: 1em;
    text-align: left;
    font-weight: 600;
    color: var(--ink-muted);
    padding-bottom: calc(8 * var(--px));
  }
  .tabelle {
    width: 100%;
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
  }
  .tabelle thead th {
    text-align: left;
    font-weight: 600;
    color: var(--ink-muted);
    padding: 0 calc(16 * var(--px)) calc(8 * var(--px)) 0;
    border-bottom: calc(4 * var(--px)) solid var(--screen-ink);
    white-space: nowrap;
  }
  .tabelle td,
  .tabelle tbody th {
    padding: calc(12 * var(--px)) calc(16 * var(--px)) calc(12 * var(--px)) 0;
    border-bottom: calc(2 * var(--px)) solid var(--line);
    vertical-align: middle;
  }
  .tabelle tbody th {
    text-align: left;
    font-weight: 700;
    overflow-wrap: break-word;
  }
  .ort-hinweis {
    display: block;
    color: var(--farbe);
    font-weight: 600;
  }
  .tabelle td:first-child {
    width: 1.4em;
  }
  .tabelle .zahl {
    text-align: right;
    white-space: nowrap;
  }
  .tabelle td.uplink {
    width: 40%;
    padding-right: 0;
  }
  .uplink-text {
    display: block;
    white-space: nowrap;
  }
  .w--normal,
  .w--unbekannt {
    --balken: var(--screen-accent);
  }
  .w--hoch {
    --balken: var(--screen-important);
  }
  .w--kritisch {
    --balken: var(--danger);
  }
  .balken {
    display: block;
    height: calc(14 * var(--px));
    margin-top: calc(6 * var(--px));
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
  .ports {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: calc(12 * var(--px));
  }
  .port {
    display: grid;
    /* fixed value column, so all bars end at the same place */
    grid-template-columns: minmax(0, 1fr) 6.5em;
    grid-template-areas: 'name zahl' 'balken zahl';
    column-gap: calc(20 * var(--px));
    align-items: center;
    padding-bottom: calc(8 * var(--px));
    border-bottom: calc(2 * var(--px)) solid var(--line);
  }
  .port-name {
    grid-area: name;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .port .balken {
    grid-area: balken;
  }
  .port .zahl {
    grid-area: zahl;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    text-align: right;
  }
  .w--hoch .zahl,
  .w--kritisch .zahl {
    color: var(--balken);
  }
  .leise,
  .legende {
    color: var(--ink-muted);
  }
  .vh {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }
</style>
