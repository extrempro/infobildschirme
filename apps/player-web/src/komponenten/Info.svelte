<script lang="ts">
  // Info panel for the IT on site (spec 3.3): Strg+Alt+I shows network, server and the
  // last error above any screen. Closes again with the same keys, Esc or after a minute.
  import { onMount } from 'svelte';
  import { diagnoseHolen, type Diagnose } from '../lib/api.ts';
  import { istInfoTaste, seitText, uhrHinweis, uhrText, verbindungText } from '../lib/info.ts';

  const ABFRAGE_MS = 5000;
  const SCHLIESSEN_MS = 60_000;

  let offen = $state(false);
  let daten = $state<Diagnose | null>(null);
  let fehlt = $state(false);
  let jetzt = $state(new Date());

  let abfrage: ReturnType<typeof setInterval> | undefined;
  let zu: ReturnType<typeof setTimeout> | undefined;

  async function laden() {
    try {
      daten = await diagnoseHolen();
      fehlt = false;
    } catch {
      fehlt = true; // agent does not answer: say so instead of showing old data as new
    }
    jetzt = new Date();
  }

  function schliessen() {
    offen = false;
    clearInterval(abfrage);
    clearTimeout(zu);
  }

  function zuSpaeter() {
    clearTimeout(zu);
    zu = setTimeout(schliessen, SCHLIESSEN_MS);
  }

  function oeffnen() {
    offen = true;
    void laden();
    clearInterval(abfrage);
    abfrage = setInterval(() => void laden(), ABFRAGE_MS);
    zuSpaeter();
  }

  function taste(e: KeyboardEvent) {
    if (istInfoTaste(e)) {
      e.preventDefault();
      if (offen) schliessen();
      else oeffnen();
    } else if (offen && e.key === 'Escape') {
      schliessen();
    } else if (offen) {
      zuSpaeter();
    }
  }

  onMount(() => schliessen);
</script>

<svelte:window onkeydown={taste} />

{#if offen}
  <section class="info" data-testid="info" aria-labelledby="info-titel">
    <h2 id="info-titel">Geräte-Info</h2>
    {#if fehlt}
      <p class="hinweis" role="alert">Der Agent antwortet nicht.</p>
    {/if}
    {#if daten}
      <dl>
        <dt>Rechner</dt>
        <dd>{daten.rechnername}</dd>
        {#each daten.schnittstellen as s (s.name)}
          <dt>{s.name}</dt>
          <dd>
            {s.adressen.length ? s.adressen.join(', ') : 'keine Adresse'}
            {#if !s.aktiv}<span class="marke">getrennt</span>{/if}
            {#if s.mac}<span class="neben">{s.mac}</span>{/if}
          </dd>
        {/each}
        <dt>Router</dt>
        <dd>{daten.router ?? 'keiner'}</dd>
        {#if daten.vpn}
          <dt>VPN</dt>
          <dd data-testid="info-vpn">
            {daten.vpn.text}{#if daten.vpn.adresse}<span class="neben">
                {daten.vpn.adresse}
              </span>{/if}
          </dd>
        {/if}
        <dt>Server</dt>
        <dd>{daten.server}</dd>
        {#if daten.gateway}
          <dt>Gateway</dt>
          <dd>{daten.gateway}</dd>
        {/if}
        <dt>Zustand</dt>
        <dd data-testid="info-zustand">{verbindungText(daten)}</dd>
        {#if daten.fehler}
          <dt>Fehler</dt>
          <dd data-testid="info-fehler">
            <strong>{daten.fehler}</strong>
            <span class="neben">{seitText(daten.fehler_seit, jetzt)}</span>
            {#if uhrHinweis(daten)}<span class="neben" data-testid="info-uhr-hinweis">
                {uhrHinweis(daten)}
              </span>{/if}
          </dd>
        {/if}
        <dt>Uhrzeit</dt>
        <dd data-testid="info-uhr">{uhrText(daten.uhrzeit, daten.synchronisiert)}</dd>
        <dt>Version</dt>
        <dd>
          {daten.agent} · {daten.image}{#if daten.manifest}
            · Inhalt {daten.manifest.slice(0, 8)}{/if}
        </dd>
      </dl>
    {/if}
    <p class="hinweis">Schließen: Strg + Alt + I oder Esc</p>
  </section>
{/if}

<style>
  .info {
    position: absolute;
    inset: var(--size-safe) var(--size-safe) auto auto;
    z-index: 20;
    width: min(calc(1040 * var(--px)), calc(100% - 2 * var(--size-safe)));
    max-height: calc(100% - 2 * var(--size-safe));
    overflow: hidden;
    padding: calc(40 * var(--px));
    background: var(--screen-ground);
    color: var(--screen-ink);
    border: calc(4 * var(--px)) solid var(--screen-accent);
    font-size: calc(30 * var(--px));
    line-height: 1.3;
  }
  h2,
  p,
  dl,
  dd {
    margin: 0;
  }
  h2 {
    font-family: var(--type-screen-subtitle-family);
    font-weight: var(--type-screen-subtitle-weight);
    font-size: calc(44 * var(--px));
    margin-bottom: calc(24 * var(--px));
  }
  dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: calc(10 * var(--px)) calc(28 * var(--px));
  }
  dt {
    font-weight: var(--type-screen-subtitle-weight);
  }
  dd {
    font-family: var(--font-mono);
    overflow-wrap: anywhere;
  }
  .neben {
    display: block;
    font-family: var(--type-screen-body-family);
  }
  .marke {
    margin-left: calc(12 * var(--px));
    font-family: var(--type-screen-body-family);
    font-weight: var(--type-screen-subtitle-weight);
  }
  .hinweis {
    margin-top: calc(24 * var(--px));
  }
</style>
