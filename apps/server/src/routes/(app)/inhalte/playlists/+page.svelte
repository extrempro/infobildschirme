<script lang="ts">
  import { afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import { AUSRICHTUNG_TEXT, dauerText } from '#lib/inhalte-text.ts';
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

<h1>Playlists</h1>
<p class="einleitung">
  Eine Playlist ist eine Folge von Folien. Im Zeitplan legst du fest, wann sie auf welcher Gruppe
  läuft.
</p>

{#if data.fokus}
  <div class="sg-notice sg-notice--info abstand" role="status" data-testid="fokus-wahl">
    <span>
      Wähle die Playlist für die Fokus-Folie zu „{data.fokus.titel}“ – mit „Hier anlegen“ in der
      Zeile.
    </span>
  </div>
{/if}

{#if data.bereiche.length === 0}
  <div class="sg-notice sg-notice--info abstand">
    <span>Im gewählten Bereich darfst du keine Inhalte bearbeiten.</span>
  </div>
{:else}
  <p class="abstand">
    <a class="sg-btn sg-btn--primary" href="/inhalte/playlists/neu">Playlist anlegen</a>
  </p>
{/if}

{#if data.playlists.length === 0}
  <div class="sg-notice sg-notice--info"><span>Noch keine Playlists.</span></div>
{:else}
  <div class="tabelle-rahmen">
    <table>
      <caption class="vh">Playlists mit Ausrichtung, Folien, Dauer und Zuweisung</caption>
      <thead>
        <tr>
          <th scope="col">Name</th>
          <th scope="col">Ausrichtung</th>
          <th scope="col">Folien</th>
          <th scope="col">Dauer</th>
          <th scope="col">Zeitplan</th>
          {#if data.bereiche.length > 1}<th scope="col">Bereich</th>{/if}
          {#if data.fokus}<th scope="col">Fokus-Folie</th>{/if}
        </tr>
      </thead>
      <tbody>
        {#each data.playlists as p (p.id)}
          <tr>
            <th scope="row">
              <a href={`/inhalte/playlists/${p.id}`}>{p.name}</a>
              <span class="sg-meta block">{p.kuerzel}</span>
            </th>
            <td data-label="Ausrichtung">{AUSRICHTUNG_TEXT[p.ausrichtung]}</td>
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
            {#if data.fokus}
              <td data-label="Fokus-Folie">
                <a
                  class="sg-btn sg-btn--secondary"
                  href={`/inhalte/playlists/${p.id}/vorlage?art=fokus&produktion=${data.fokus.id}`}
                  aria-label={`Fokus-Folie in „${p.name}“ anlegen`}
                >
                  Hier anlegen
                </a>
              </td>
            {/if}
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
