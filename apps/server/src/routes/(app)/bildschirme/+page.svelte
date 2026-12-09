<script lang="ts">
  import { page } from '$app/state';
  import { onMount } from 'svelte';
  import StatusChip from '#lib/components/StatusChip.svelte';
  import { datumZeit } from '#lib/format.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  onMount(() => {
    if (page.url.searchParams.has('ausgemustert')) toast.show('Bildschirm ausgemustert.');
  });
</script>

<svelte:head>
  <title>Bildschirme – Infobildschirme</title>
</svelte:head>

<div class="kopfzeile">
  <h1>Bildschirme</h1>
  {#if data.darfKoppeln}
    <a class="sg-btn sg-btn--primary" href="/bildschirme/koppeln">Bildschirm koppeln</a>
  {/if}
</div>

{#if data.gruppen.length > 1}
  <nav class="filter" aria-label="Nach Gruppe filtern">
    <a class="sg-pill" href="/bildschirme" aria-current={data.gruppe === null ? 'true' : undefined}>
      Alle
    </a>
    {#each data.gruppen as g (g.id)}
      <a
        class="sg-pill"
        href={`/bildschirme?gruppe=${g.id}`}
        aria-current={data.gruppe === g.id ? 'true' : undefined}
      >
        {g.name} <span class="sg-pill__count">{g.anzahl}</span>
      </a>
    {/each}
  </nav>
{/if}

{#if data.bildschirme.length === 0}
  <div class="sg-notice sg-notice--info">
    <span>
      {#if data.darfKoppeln}Noch keine Bildschirme. Starte einen Player und gib den Code vom Display
        unter „Bildschirm koppeln“ ein.{:else}Noch keine Bildschirme in deinem Bereich.{/if}
    </span>
  </div>
{:else}
  <div class="tabelle-rahmen">
    <table>
      <caption class="vh">Bildschirme mit Status</caption>
      <thead>
        <tr>
          <th scope="col">Bildschirm</th>
          <th scope="col">Status</th>
          <th scope="col">Gruppe</th>
          <th scope="col">Standort</th>
          <th scope="col">Letzte Meldung</th>
        </tr>
      </thead>
      <tbody>
        {#each data.bildschirme as b (b.id)}
          <tr>
            <th scope="row">
              <a href={`/bildschirme/${b.id}`}>{b.name}</a>
              <span class="sg-meta block">
                {b.kuerzel} · {b.ausrichtung === 'hoch' ? 'Hochformat' : 'Querformat'}
              </span>
            </th>
            <td data-label="Status">
              <StatusChip status={b.status} text={b.statusText} />
              {#if b.gruende.length}<span class="sg-meta block">{b.gruende.join(', ')}</span>{/if}
            </td>
            <td data-label="Gruppe">{b.gruppe ?? '–'}</td>
            <td data-label="Standort">{b.standort}</td>
            <td data-label="Letzte Meldung">{datumZeit(b.letzteMeldung)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/if}

<style>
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
