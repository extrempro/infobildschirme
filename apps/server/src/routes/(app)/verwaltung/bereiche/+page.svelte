<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import { afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import { toast } from '#lib/toast.svelte.ts';
  import { zeilenLinks } from '#lib/zeilen.ts';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  afterNavigate(() => {
    if (page.url.searchParams.has('geloescht')) toast.show('Bereich gelöscht.');
  });
  const datum = (d: Date) =>
    new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'numeric', year: 'numeric' }).format(
      new Date(d),
    );
</script>

<svelte:head>
  <title>Bereiche – Verwaltung – Infobildschirme</title>
</svelte:head>

<div class="kopf">
  <h1>Bereiche</h1>
  <a class="sg-btn sg-btn--primary" href="/verwaltung/bereiche/neu">
    <Icon fuer="Bereich anlegen" /> Bereich anlegen
  </a>
</div>
<p class="einleitung">
  Jeder Bereich hat eigene Inhalte, Bildschirme und Rechte. Welche Funktionen ein Bereich hat,
  stellst du je Bereich ein. Die Darstellung (Farben, Logo, Kopf) gilt für alle.
</p>

<nav class="filter" aria-label="Stand der Bereiche">
  <a href="/verwaltung/bereiche" aria-current={data.archiv ? undefined : 'page'}>
    Aktiv ({data.aktiv})
  </a>
  <a href="/verwaltung/bereiche?stand=archiviert" aria-current={data.archiv ? 'page' : undefined}>
    Archiviert ({data.archiviert})
  </a>
</nav>

{#if data.bereiche.length === 0}
  <div class="sg-notice sg-notice--info"><span>Keine archivierten Bereiche.</span></div>
{:else}
  <div class="tabelle-rahmen">
    <table use:zeilenLinks>
      <caption class="vh">Bereiche mit Funktionen, Bildschirmen und Anmeldung</caption>
      <thead>
        <tr>
          <th scope="col">Bereich</th>
          <th scope="col">Funktionen</th>
          <th scope="col">Bildschirme</th>
          <th scope="col">Anmeldung</th>
          <th scope="col">Stand</th>
        </tr>
      </thead>
      <tbody>
        {#each data.bereiche as b (b.id)}
          <tr>
            <th scope="row">
              <a href={`/verwaltung/bereiche/${b.id}`}>{b.name}</a>
              <span class="sg-meta block">{b.kuerzel}</span>
            </th>
            <td data-label="Funktionen">
              <span class="funktionen">
                <span class="sg-chip sg-chip--idle">Medien und Playlists</span>
                {#each b.funktionen as f (f)}<span class="sg-chip sg-chip--idle">{f}</span>{/each}
              </span>
            </td>
            <td data-label="Bildschirme">
              {b.bildschirme}
              <span class="sg-meta block">
                {b.gruppen === 0
                  ? 'noch keine Gruppe'
                  : `${b.gruppen} ${b.gruppen === 1 ? 'Gruppe' : 'Gruppen'}`}
              </span>
            </td>
            <td data-label="Anmeldung">
              {#if b.anmeldungZahl === 0}
                <span class="sg-chip sg-chip--warn">keine SSO-Gruppe</span>
              {:else}
                {b.anmeldungZahl}
                {b.anmeldungZahl === 1 ? 'SSO-Gruppe' : 'SSO-Gruppen'}
                <span class="sg-meta block">{b.anmeldung.join(', ')}</span>
              {/if}
            </td>
            <td data-label="Stand">
              {#if b.archiviert_am}
                <span class="sg-chip sg-chip--off">Archiviert</span>
                <span class="sg-meta block">seit {datum(b.archiviert_am)}</span>
              {:else}
                <span class="sg-chip sg-chip--ok">Aktiv</span>
              {/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/if}

<style>
  .kopf {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-3);
  }
  .kopf h1 {
    margin: 0;
  }
  .einleitung {
    color: var(--ink-secondary);
    margin: var(--space-2) 0 var(--space-4);
  }
  .filter {
    display: flex;
    gap: var(--space-2);
    margin-bottom: var(--space-3);
  }
  .filter a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    padding: 0 var(--space-3);
    border-radius: var(--radius-pill);
    color: inherit;
    text-decoration: none;
  }
  .filter a[aria-current='page'] {
    background: var(--surface-selected);
    font-weight: 600;
  }
  .funktionen {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
  }
  .block {
    display: block;
  }
</style>
