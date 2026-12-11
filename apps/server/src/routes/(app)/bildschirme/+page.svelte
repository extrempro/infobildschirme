<script lang="ts">
  import { afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import StatusChip from '#lib/components/StatusChip.svelte';
  import { datumZeit } from '#lib/format.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  /** Link with the group filter and the view. */
  function link(gruppe: string | null, ansicht = data.ansicht): string {
    const p: string[] = [];
    if (gruppe) p.push(`gruppe=${gruppe}`);
    if (ansicht === 'wand') p.push('ansicht=wand');
    return `/bildschirme${p.length ? `?${p.join('&')}` : ''}`;
  }
  const gross = (id: string) =>
    `/bildschirme/${id}/gross${data.gruppe ? `?gruppe=${data.gruppe}` : ''}`;

  afterNavigate(() => {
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
    <a class="sg-pill" href={link(null)} aria-current={data.gruppe === null ? 'true' : undefined}>
      Alle
    </a>
    {#each data.gruppen as g (g.id)}
      <a class="sg-pill" href={link(g.id)} aria-current={data.gruppe === g.id ? 'true' : undefined}>
        {g.name} <span class="sg-pill__count">{g.anzahl}</span>
      </a>
    {/each}
  </nav>
{/if}

{#if data.bildschirme.length > 0}
  <nav class="filter" aria-label="Darstellung">
    <a
      class="sg-pill"
      href={link(data.gruppe, 'liste')}
      aria-current={data.ansicht === 'liste' ? 'page' : undefined}
    >
      Liste
    </a>
    <a
      class="sg-pill"
      href={link(data.gruppe, 'wand')}
      aria-current={data.ansicht === 'wand' ? 'page' : undefined}
    >
      Wand
    </a>
  </nav>
{/if}

{#if data.bildschirme.length === 0}
  <div class="sg-notice sg-notice--info">
    <span>
      {#if data.darfKoppeln}Noch keine Bildschirme. Starte einen Player und gib den Code vom Display
        unter „Bildschirm koppeln“ ein.{:else}Noch keine Bildschirme in deinem Bereich.{/if}
    </span>
  </div>
{:else if data.ansicht === 'wand'}
  <ul class="wand" aria-label="Bildschirme als Wand">
    {#each data.bildschirme as b (b.id)}
      <li class={`kachel kachel--${b.ausrichtung}`}>
        <div class="flaeche">
          <h2 class="kachel-name"><a href={gross(b.id)}>{b.name}</a></h2>
          <p class="sg-meta">{b.kuerzel} · {b.standort}</p>
          <StatusChip status={b.status} text={b.statusText} />
          {#if b.inhalt}
            <p class="inhalt">
              {b.inhalt.text ?? 'Keine Meldung zum Inhalt'}
              {#if b.inhalt.folie}<span class="sg-meta block">{b.inhalt.folie}</span>{/if}
            </p>
          {:else}
            <p class="sg-meta inhalt">Inhalt unbekannt (keine Meldung)</p>
          {/if}
          {#if b.gruende.length}<p class="sg-meta">{b.gruende.join(', ')}</p>{/if}
        </div>
      </li>
    {/each}
  </ul>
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
  .filter a[aria-current='true'],
  .filter a[aria-current='page'] {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--ink-inverse);
  }
  /* Wall: tiles in the screen's format, content as reported by the player. */
  .wand {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
    gap: var(--space-4);
    align-items: start;
  }
  .kachel {
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--surface-card);
  }
  .kachel--quer {
    aspect-ratio: 16 / 9;
  }
  .kachel--hoch {
    aspect-ratio: 9 / 16;
    width: 62%;
    justify-self: center;
  }
  .flaeche {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-1);
    height: 100%;
    padding: var(--space-3);
    overflow-wrap: anywhere;
  }
  .flaeche p {
    margin: 0;
  }
  .kachel-name {
    font-size: var(--type-label-size);
    margin: 0;
  }
  .inhalt {
    margin-top: auto;
  }
</style>
