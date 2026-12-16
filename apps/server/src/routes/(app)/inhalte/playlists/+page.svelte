<script lang="ts">
  import Leer from '#lib/components/Leer.svelte';
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Format from '#lib/components/Format.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { zeilenLinks } from '#lib/zeilen.ts';
  import { afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import { dauerText } from '#lib/inhalte-text.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  afterNavigate(() => {
    if (page.url.searchParams.has('geloescht')) toast.show('Playlist gelöscht.');
  });
</script>

<svelte:head>
  <title>Playlists – Inhalte – Infobildschirme</title>
</svelte:head>

<div class="kopfzeile">
  <div class="mit-hilfe">
    <h1>Playlists</h1>
    <Hilfe thema="playlist.anlegen" name="Playlists" />
  </div>
  {#if data.bereiche.length > 0}
    <div class="sg-titel-knoepfe">
      <a class="sg-btn sg-btn--primary" href="/inhalte/playlists/neu">
        <Icon fuer="Playlist anlegen" />Playlist anlegen
      </a>
    </div>
  {/if}
</div>
<p class="einleitung">
  Eine Playlist ist eine Folge von Folien. Im Zeitplan legst du fest, wann sie auf welcher Gruppe
  läuft.
</p>

{#if data.bereiche.length === 0}
  <div class="sg-notice sg-notice--info abstand">
    <span>Im gewählten Bereich darfst du keine Inhalte bearbeiten.</span>
  </div>
{/if}

{#if data.playlists.length === 0}
  <Leer
    text={data.bereiche.length > 0
      ? 'Noch keine Playlists. Lege die erste mit „Playlist anlegen“ an.'
      : 'Noch keine Playlists.'}
  />
{:else}
  <div class="tabelle-rahmen">
    <table use:zeilenLinks>
      <caption class="vh">Playlists mit Ausrichtung, Folien, Dauer und Zuweisung</caption>
      <thead>
        <tr>
          <th scope="col">Name</th>
          <th scope="col">Ausrichtung</th>
          <th scope="col">Folien</th>
          <th scope="col">Dauer</th>
          <th scope="col">Zeitplan</th>
          {#if data.bereiche.length > 1}<th scope="col">Bereich</th>{/if}
        </tr>
      </thead>
      <tbody>
        {#each data.playlists as p (p.id)}
          <tr>
            <th scope="row">
              <a class="sg-link--objekt" href={`/inhalte/playlists/${p.id}`}>{p.name}</a>
              <span class="sg-meta block">{p.kuerzel}</span>
            </th>
            <td data-label="Ausrichtung"><Format art={p.ausrichtung} /></td>
            <td data-label="Folien">{p.folien}</td>
            <td data-label="Dauer">{dauerText(p.dauer_ms)}</td>
            <td data-label="Zeitplan">
              {#if p.zuweisungen === 0}
                <span class="sg-chip sg-chip--idle">Entwurf</span>
              {:else}
                <span class="sg-chip sg-chip--ok">
                  {p.zuweisungen === 1 ? '1 Eintrag' : `${p.zuweisungen} Einträge`}
                </span>
              {/if}
            </td>
            {#if data.bereiche.length > 1}<td data-label="Bereich">{p.bereich}</td>{/if}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/if}

<style>
  .abstand {
    margin-bottom: var(--space-4);
  }
</style>
