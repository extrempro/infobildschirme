<script lang="ts">
  import Leer from '#lib/components/Leer.svelte';
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { zeilenLinks } from '#lib/zeilen.ts';
  import { afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import { toast } from '#lib/toast.svelte.ts';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  afterNavigate(() => {
    if (page.url.searchParams.has('geloescht')) toast.show('Fußleiste gelöscht.');
  });
</script>

<svelte:head>
  <title>Fußleisten – Inhalte – Infobildschirme</title>
</svelte:head>

<div class="kopfzeile">
  <div class="mit-hilfe">
    <h1>Fußleisten</h1>
    <Hilfe thema="fussleisten.uebersicht" name="Fußleisten" />
  </div>
  {#if data.darfAnlegen}
    <div class="sg-titel-knoepfe">
      <a class="sg-btn sg-btn--primary" href="/inhalte/fussleisten/neu">
        <Icon fuer="Fußleiste anlegen" />Fußleiste anlegen
      </a>
    </div>
  {/if}
</div>
<p class="einleitung">
  Eine Fußleiste steht unter allen Folien einer Playlist und bleibt beim Folienwechsel stehen. Du
  legst sie einmal an und wählst sie an den Playlists; eine Änderung wirkt überall, wo sie läuft.
</p>

{#if data.leisten.length === 0}
  <Leer
    text={data.darfAnlegen
      ? 'Noch keine Fußleisten. Lege die erste mit „Fußleiste anlegen“ an.'
      : 'Noch keine Fußleisten.'}
  />
{:else}
  <div class="tabelle-rahmen">
    <table use:zeilenLinks>
      <caption class="vh">Fußleisten mit Plätzen und Verwendung</caption>
      <thead>
        <tr>
          <th scope="col">Fußleiste</th>
          <th scope="col">Inhalt</th>
          <th scope="col">Verwendet</th>
          {#if data.mehrereBereiche}<th scope="col">Bereich</th>{/if}
        </tr>
      </thead>
      <tbody>
        {#each data.leisten as f (f.id)}
          <tr>
            <th scope="row">
              <a class="sg-link--objekt" href={`/inhalte/fussleisten/${f.id}`}>{f.name}</a>
              <span class="sg-meta block">{f.kuerzel}</span>
            </th>
            <td data-label="Inhalt">
              {f.plaetze}
              {#if f.texte > 0}
                <span class="sg-meta block">
                  {f.texte === 1 ? '1 Text' : `${f.texte} Texte`}
                </span>
              {/if}
              {#if f.wichtigBis}
                <span class="sg-chip sg-chip--warn">
                  <Icon name="alert" />Wichtig bis {f.wichtigBis.split('-').reverse().join('.')}
                </span>
              {/if}
            </td>
            <td data-label="Verwendet">
              {#if f.playlists.length === 0}
                <span class="sg-chip sg-chip--idle">Nicht verwendet</span>
              {:else}
                {f.playlists.join(', ')}
              {/if}
            </td>
            {#if data.mehrereBereiche}<td data-label="Bereich">{f.bereich}</td>{/if}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/if}

<style>
  .kopfzeile {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
  }
  .kopfzeile h1 {
    margin: 0;
  }
  .einleitung {
    margin: var(--space-2) 0 var(--space-4);
    color: var(--ink-secondary);
  }
  .block {
    display: block;
  }
</style>
