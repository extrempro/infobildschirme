<script lang="ts">
  // „Zabbix-Standorte“ (spec 8.3, 0.120.0): connections between sites over the VPN tunnels of
  // the firewalls, per pair of sites; failures first. State as word and sign, never only as colour.
  import type { ZabbixFolie } from '@infobildschirme/manifest';
  import { onMount } from 'svelte';
  import { live, liveBeobachten } from '../../lib/live.svelte.ts';
  import { standorteDaten } from '../../lib/zabbix.ts';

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
  const d = $derived(standorteDaten(folie, live.daten, hoch, zeitzone, jetzt));
  const stufe = $derived(d.titel.length <= 30 ? 1 : d.titel.length <= 55 ? 0.8 : 0.64);
  const farbe = { unten: 'schwer', eingeschraenkt: 'mittel', unbekannt: 'grau', oben: 'gut' };
  const zeichen = { unten: '!', eingeschraenkt: '!', unbekannt: '?', oben: '✓' };
  // 7 days (0.133.0) or 24 hours from a server before 0.133.0
  const zeitraum = $derived(d.woche ? '7 Tage' : '24 Std.');
  const grenzen = $derived(new Set(d.woche?.grenzen ?? []));
  const linienX = $derived(
    (d.woche?.grenzen ?? []).map((g) => ((g / (d.woche!.stunden - 1)) * 100).toFixed(2)),
  );
</script>

<div class="fw" class:hoch data-testid="zabbix-standorte">
  <header class="kopf">
    <h2 class="titel" style:--stufe={stufe}>{d.titel}</h2>
    {#if d.stand}<p class="stand" data-testid="zabbix-stand">Stand {d.stand} Uhr</p>{/if}
  </header>
  {#if d.hinweis}
    <p class="hinweis" data-testid="zabbix-hinweis">{d.hinweis}</p>
  {/if}

  {#if d.ansicht === 'liste'}
    <ul class="zeilen">
      {#each d.zeilen as z, i (i)}
        <li class={`zeile ${farbe[z.zustand]}`} data-testid="verbindung-zeile">
          <span class="zeichen" aria-hidden="true">{zeichen[z.zustand]}</span>
          <span class="text">
            <span class="name">{z.name}</span>
            <span class="zahl">{z.zahl}</span>
          </span>
          <span class="wort">{z.wort}</span>
        </li>
      {/each}
    </ul>
  {:else}
    <ul class={`karten ${d.ansicht}`}>
      {#each d.karten as k, i (i)}
        <li class={`karte ${farbe[k.zustand]}`} data-testid="verbindung-karte">
          <div class="karte-kopf">
            <span class="zeichen" aria-hidden="true">{zeichen[k.zustand]}</span>
            <span class="name">{k.name}</span>
            <span class="wort">{k.wort}</span>
            <span class="zahl">{k.zahl}</span>
          </div>
          <div class="bereiche" class:ohne-verkehr={!k.verkehr}>
            <div class="bereich">
              <p class="bereich-kopf">
                <span class="etikett">Unterbrechungen, {zeitraum}</span>
                <span class="wert" class:gestoert={!k.stabil}>{k.unterbrechungen}</span>
              </p>
              <div class="stunden" class:woche={!!d.woche} role="img" aria-label={k.stundenText}>
                {#each k.stunden as h, j (j)}
                  <span class={`stunde ${h}`} class:neuer-tag={grenzen.has(j)}></span>
                {/each}
              </div>
              {@render achse()}
            </div>
            {#if k.verkehr}
              <div class="bereich">
                <p class="bereich-kopf">
                  <span class="etikett">Datenverkehr, {zeitraum}</span>
                  <span class="werte"><strong>↓ {k.verkehr.ein}</strong> ↑ {k.verkehr.aus}</span>
                </p>
                <div class="diagramm">
                  <span class="skala" aria-hidden="true">
                    <span>{k.verkehr.skala}</span><span>0</span>
                  </span>
                  <svg
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    role="img"
                    aria-label={k.verkehr.text}
                  >
                    <line x1="0" y1="0.5" x2="100" y2="0.5" class="hilfe"></line>
                    <line x1="0" y1="50" x2="100" y2="50" class="hilfe"></line>
                    <line x1="0" y1="99.5" x2="100" y2="99.5" class="grund"></line>
                    {#each linienX as x (x)}
                      <line x1={x} y1="0" x2={x} y2="100" class="tag"></line>
                    {/each}
                    <path d={k.verkehr.pfadAus} class="aus"></path>
                    <path d={k.verkehr.pfadEin} class="ein"></path>
                  </svg>
                  <span></span>
                  {@render achse()}
                </div>
              </div>
            {/if}
          </div>
        </li>
      {/each}
    </ul>
    <p class="legende" aria-hidden="true">
      <span><span class="probe oben"></span>oben</span>
      <span><span class="probe eingeschraenkt"></span>eingeschränkt</span>
      <span><span class="probe unten"></span>unten</span>
      {#if d.karten.some((k) => k.verkehr)}
        <span><span class="linie ein"></span>↓ empfangen</span>
        <span><span class="linie aus"></span>↑ gesendet</span>
      {/if}
    </p>
  {/if}
  {#if d.weitere > 0}
    <p class="weitere">+{d.weitere} weitere {d.weitere === 1 ? 'Verbindung' : 'Verbindungen'}</p>
  {/if}
  {#if d.zusammenfassung}
    <p class="zusammenfassung" data-testid="standorte-zusammenfassung">{d.zusammenfassung}</p>
  {/if}
</div>

{#snippet achse()}
  {#if d.woche}
    <p class="achse tage" aria-hidden="true">
      {#each d.woche.tage as t, j (j)}<span style:left={`${t.mitte}%`}>{t.text}</span>{/each}
    </p>
  {:else}
    <p class="achse" aria-hidden="true">
      {#each d.achse as a, j (j)}<span>{a}</span>{/each}
    </p>
  {/if}
{/snippet}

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
  .gut {
    --farbe: var(--success);
  }
  .grau {
    --farbe: var(--ink-muted);
  }
  .schwer {
    --farbe: var(--danger);
  }
  .mittel {
    --farbe: var(--screen-important);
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
  .karten {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: calc(24 * var(--px));
    overflow: hidden;
  }
  .karte {
    display: flex;
    flex-direction: column;
    gap: calc(16 * var(--px));
    border-left: calc(10 * var(--px)) solid var(--farbe);
    background: var(--surface-subtle);
    padding: calc(20 * var(--px)) calc(32 * var(--px));
    font-size: max(calc(30 * var(--px)), min(calc(32 * var(--px)), 2.3cqw));
  }
  .karte-kopf {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: calc(8 * var(--px)) calc(24 * var(--px));
  }
  .karte-kopf .zeichen {
    align-self: center;
  }
  .karte-kopf .name {
    font-size: 1.15em;
  }
  .karte-kopf .wort {
    text-align: left;
  }
  .bereiche {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: calc(16 * var(--px)) calc(72 * var(--px));
  }
  .bereiche.ohne-verkehr,
  .hoch .bereiche {
    grid-template-columns: 1fr;
  }
  .bereich {
    display: flex;
    flex-direction: column;
    gap: calc(10 * var(--px));
    min-width: 0;
  }
  .bereich-kopf {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: calc(24 * var(--px));
    white-space: nowrap;
  }
  .etikett {
    color: var(--ink-muted);
    font-weight: 600;
  }
  .wert {
    font-weight: 600;
    color: var(--success);
  }
  .wert.gestoert {
    color: var(--screen-important);
  }
  .werte {
    color: var(--ink-muted);
    font-variant-numeric: tabular-nums;
  }
  .werte strong {
    color: var(--screen-ink);
  }
  .stunden {
    display: grid;
    grid-template-columns: repeat(24, 1fr);
    gap: calc(6 * var(--px));
    height: calc(110 * var(--px));
  }
  /* 168 hours: one band without gaps, a thin gap where a day begins (0.133.0) */
  .stunden.woche {
    grid-template-columns: repeat(168, 1fr);
    gap: 0;
  }
  .stunden.woche .stunde {
    border-radius: 0;
  }
  .stunden.woche .stunde.neuer-tag {
    border-left: calc(4 * var(--px)) solid var(--screen-ground);
  }
  .kompakt .stunden,
  .kompakt svg {
    height: calc(64 * var(--px));
  }
  .stunde {
    border-radius: calc(4 * var(--px));
    background: var(--success);
  }
  .stunde.eingeschraenkt,
  .probe.eingeschraenkt {
    background: var(--warning);
  }
  .stunde.unten,
  .probe.unten {
    background: var(--danger);
  }
  .stunde.unbekannt {
    background: var(--border-subtle);
  }
  .probe.oben {
    background: var(--success);
  }
  .achse {
    display: flex;
    justify-content: space-between;
    color: var(--ink-muted);
    font-variant-numeric: tabular-nums;
    font-size: max(calc(30 * var(--px)), 0.9em);
  }
  /* day names under the middle of their day */
  .achse.tage {
    position: relative;
    display: block;
    height: 1.3em;
  }
  .achse.tage span {
    position: absolute;
    top: 0;
    transform: translateX(-50%);
    white-space: nowrap;
  }
  .tag {
    stroke: var(--ink-muted);
    stroke-opacity: 0.35;
    stroke-width: 2;
    vector-effect: non-scaling-stroke;
  }
  .diagramm {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: calc(10 * var(--px)) calc(12 * var(--px));
  }
  .skala {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    align-items: flex-end;
    color: var(--ink-muted);
    line-height: 1;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  svg {
    width: 100%;
    height: calc(110 * var(--px));
    display: block;
    background: var(--screen-ground);
  }
  .hilfe {
    stroke: var(--border-subtle);
    stroke-width: 1;
    vector-effect: non-scaling-stroke;
  }
  .grund {
    stroke: var(--ink-muted);
    stroke-width: 1;
    vector-effect: non-scaling-stroke;
  }
  path {
    fill: none;
    vector-effect: non-scaling-stroke;
  }
  path.ein {
    stroke: var(--screen-accent);
    stroke-width: calc(5 * var(--px));
  }
  path.aus {
    stroke: var(--ink-muted);
    stroke-width: calc(3 * var(--px));
    stroke-dasharray: 8 6;
  }
  .legende {
    display: flex;
    flex-wrap: wrap;
    gap: calc(8 * var(--px)) calc(40 * var(--px));
    color: var(--ink-muted);
    font-size: max(calc(30 * var(--px)), min(calc(32 * var(--px)), 2.2cqw));
  }
  .legende > span {
    display: inline-flex;
    align-items: center;
    gap: calc(12 * var(--px));
  }
  .probe {
    width: calc(28 * var(--px));
    height: calc(28 * var(--px));
    border-radius: calc(4 * var(--px));
  }
  .linie {
    width: calc(36 * var(--px));
    height: 0;
  }
  .linie.ein {
    border-top: calc(5 * var(--px)) solid var(--screen-accent);
  }
  .linie.aus {
    border-top: calc(3 * var(--px)) dashed var(--ink-muted);
  }
</style>
