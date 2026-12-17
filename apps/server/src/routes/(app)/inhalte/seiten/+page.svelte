<script lang="ts">
  import Leer from '#lib/components/Leer.svelte';
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { zeilenLinks } from '#lib/zeilen.ts';
  import { afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import RasterBild from '#lib/components/RasterBild.svelte';
  import { toast } from '#lib/toast.svelte.ts';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  afterNavigate(() => {
    if (page.url.searchParams.has('geloescht')) toast.show('Seite gelöscht.');
  });
</script>

<svelte:head>
  <title>Seiten – Inhalte – Infobildschirme</title>
</svelte:head>

<div class="kopfzeile">
  <div class="mit-hilfe">
    <h1>Seiten</h1>
    <Hilfe thema="seiten.uebersicht" name="Seiten" />
  </div>
  {#if data.darfAnlegen}
    <div class="sg-titel-knoepfe">
      <a class="sg-btn sg-btn--primary" href="/inhalte/seiten/neu">
        <Icon fuer="Seite anlegen" />Seite anlegen
      </a>
    </div>
  {/if}
</div>
<p class="einleitung">
  Eine Seite teilt den Bildschirm in Zonen: Bild oder Video, Text oder Infos aus dem Spielplan. Du
  fügst sie wie ein Medium in Playlists ein.
</p>

{#if data.seiten.length === 0}
  <Leer
    text={data.darfAnlegen
      ? 'Noch keine Seiten. Lege die erste mit „Seite anlegen“ an.'
      : 'Noch keine Seiten.'}
  />
{:else}
  <div class="tabelle-rahmen">
    <table use:zeilenLinks>
      <caption class="vh">Seiten mit Raster, Zonen, Verwendung und Stand</caption>
      <thead>
        <tr>
          <th scope="col">Seite</th>
          <th scope="col">Raster</th>
          <th scope="col">Zonen</th>
          <th scope="col">In Playlists</th>
          <th scope="col">Stand</th>
          {#if data.mehrereBereiche}<th scope="col">Bereich</th>{/if}
        </tr>
      </thead>
      <tbody>
        {#each data.seiten as s (s.id)}
          <tr>
            <th scope="row">
              <a class="sg-link--objekt" href={`/inhalte/seiten/${s.id}`}>{s.name}</a>
              <span class="sg-meta block">{s.kuerzel} · {s.dauer_s} s</span>
            </th>
            <td data-label="Raster">
              <span class="raster"><RasterBild raster={s.raster} /></span>
              <span class="sg-meta block">{s.rasterText}</span>
            </td>
            <td data-label="Zonen">{s.zonen}</td>
            <td data-label="In Playlists">
              {#if s.playlists.length === 0}–{:else}{s.playlists.map((p) => p.name).join(', ')}{/if}
            </td>
            <td data-label="Stand">
              {#if s.hinweise.length > 0}
                <span class="sg-chip sg-chip--warn">Fassung fehlt</span>
              {:else if s.playlists.length === 0}
                <span class="sg-chip sg-chip--idle">Nicht verwendet</span>
              {:else}
                <span class="sg-chip sg-chip--ok">Bereit</span>
              {/if}
            </td>
            {#if data.mehrereBereiche}<td data-label="Bereich">{s.bereich}</td>{/if}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/if}

<style>
  .einleitung {
    margin: 0 0 var(--space-4);
    color: var(--ink-secondary);
  }
  .block {
    display: block;
  }
  .raster {
    display: inline-block;
    width: 4rem;
  }
</style>
