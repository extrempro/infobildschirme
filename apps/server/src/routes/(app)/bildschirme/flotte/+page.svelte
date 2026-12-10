<script lang="ts">
  import StatusChip from '#lib/components/StatusChip.svelte';
  import { datumZeit } from '#lib/format.ts';
  import { dauerText } from '#lib/verlauf.ts';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();
  const k = $derived(data.kennzahlen);

  const SYNC = { aktuell: 'aktuell', laedt: 'lädt neuen Stand', unbekannt: '–' } as const;
  const zahl = (n: number | null, einheit: string) =>
    n === null ? '–' : `${Math.round(n).toLocaleString('de-DE')} ${einheit}`;
</script>

<svelte:head>
  <title>Flotte – Bildschirme – Infobildschirme</title>
</svelte:head>

<div class="kopfzeile">
  <h1>Flotte</h1>
  <a class="sg-btn sg-btn--secondary" href="/bildschirme/flotte/export" download>
    Als Excel exportieren
  </a>
</div>
<p class="einleitung">Technischer Zustand aller Player – für die IT.</p>

<ul class="kennzahlen" aria-label="Kennzahlen">
  <li class="sg-stat">
    <span class="sg-stat__label">Player</span>
    <span class="sg-stat__value">{k.gesamt}</span>
  </li>
  <li class="sg-stat">
    <span class="sg-stat__label">Online</span>
    <span class="sg-stat__value">{k.online}</span>
  </li>
  <li class="sg-stat">
    <span class="sg-stat__label">Mit Hinweisen</span>
    <span class="sg-stat__value">{k.mitHinweisen}</span>
    {#if k.mitHinweisen > 0}<span class="sg-stat__hint sg-stat__hint--warn">bitte prüfen</span>{/if}
  </li>
  <li class="sg-stat">
    <span class="sg-stat__label">Offline</span>
    <span class="sg-stat__value">{k.offline}</span>
    <span class="sg-stat__hint">inkl. noch nie verbunden</span>
  </li>
</ul>

<nav class="filter" aria-label="Player filtern">
  <a
    class="sg-pill"
    href="/bildschirme/flotte"
    aria-current={data.nurHinweise ? undefined : 'true'}
  >
    Alle Player <span class="sg-pill__count">{k.gesamt}</span>
  </a>
  <a
    class="sg-pill"
    href="/bildschirme/flotte?filter=hinweise"
    aria-current={data.nurHinweise ? 'true' : undefined}
  >
    Nur mit Hinweisen <span class="sg-pill__count">{k.mitHinweisen}</span>
  </a>
</nav>

{#if data.player.length === 0}
  <div class="sg-notice sg-notice--info">
    <span>
      {#if data.nurHinweise}Kein Player hat gerade einen Hinweis.{:else}Noch keine Bildschirme.
        Starte einen Player und koppel ihn unter „Bildschirme › Koppeln“.{/if}
    </span>
  </div>
{:else}
  <div class="tabelle-rahmen">
    <table>
      <caption class="vh">Player mit Status, Version und Messwerten</caption>
      <thead>
        <tr>
          <th scope="col">Player</th>
          <th scope="col">Status</th>
          <th scope="col">Version</th>
          <th scope="col">Messwerte</th>
          <th scope="col">Inhalte</th>
          <th scope="col">Letzte Meldung</th>
        </tr>
      </thead>
      <tbody>
        {#each data.player as p (p.id)}
          <tr>
            <th scope="row">
              <a href={`/bildschirme/${p.id}/diagnose`}>{p.name}</a>
              <span class="sg-meta block">{p.kuerzel} · {p.gruppe ?? 'ohne Gruppe'}</span>
            </th>
            <td data-label="Status">
              <StatusChip status={p.status} text={p.statusText} />
              {#if p.hinweise.length}<span class="sg-meta block">{p.hinweise.join(', ')}</span>{/if}
            </td>
            <td data-label="Version">
              {p.version ?? '–'}<span class="sg-meta block">Ring {p.ring}</span>
            </td>
            <td data-label="Messwerte">
              <span class="block">{zahl(p.temperatur, '°C')} · {zahl(p.speicher, '%')} belegt</span>
              <span class="sg-meta block">
                {#if p.verbindung}{p.verbindung}{#if p.signal !== null}
                    ({p.signal} dBm){/if} ·
                {/if}Latenz {p.latenzMs === null ? '–' : `${Math.round(p.latenzMs)} ms`} · Laufzeit
                {dauerText(p.laufzeitS)}
              </span>
            </td>
            <td data-label="Inhalte">{SYNC[p.sync]}</td>
            <td data-label="Letzte Meldung">{datumZeit(p.letzteMeldung)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/if}

<style>
  .kennzahlen {
    list-style: none;
    margin: 0 0 var(--space-4);
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 160px), 1fr));
    gap: var(--space-3);
  }
  .kennzahlen .sg-stat {
    min-width: 0;
  }
  .filter {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-bottom: var(--space-4);
  }
  .filter a {
    text-decoration: none;
  }
  .filter a[aria-current='true'] {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--ink-inverse);
  }
</style>
