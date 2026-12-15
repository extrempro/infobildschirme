<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import FussleisteFormular from '#lib/components/FussleisteFormular.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import { enhance } from '$app/forms';
  import { afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import { toast } from '#lib/toast.svelte.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();
  const werte = $derived(form && 'werte' in form && form.werte ? form.werte : data.werte);
  const feld = $derived(form && 'feld' in form ? (form.feld ?? null) : null);
  const fehler = $derived(form && 'fehler' in form ? (form.fehler ?? null) : null);

  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });
  afterNavigate(() => {
    if (page.url.searchParams.has('angelegt')) toast.show('Fußleiste angelegt.');
    if (page.url.searchParams.has('kopiert')) toast.show('Fußleiste kopiert.');
  });
</script>

<svelte:head>
  <title>{data.leiste.name} – Fußleisten – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Inhalte', href: '/inhalte' },
    { text: 'Fußleisten', href: '/inhalte/fussleisten' },
    { text: data.leiste.name },
  ]}
/>
<div class="kopfzeile">
  <div class="mit-hilfe">
    <h1>{data.leiste.name}</h1>
    <Hilfe thema="fussleisten.uebersicht" name="Fußleiste" />
  </div>
  <div class="sg-titel-knoepfe">
    <form method="POST" action="?/kopieren" use:enhance data-ohne-schutz>
      <button class="sg-btn sg-btn--secondary"><Icon fuer="Kopieren" />Kopieren</button>
    </form>
  </div>
</div>
<p class="einleitung">{data.leiste.kuerzel} · {data.leiste.bereich}</p>

{#if fehler && !feld}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{fehler}</span></div>
{/if}

<FussleisteFormular
  {werte}
  inhalte={data.inhalte}
  symbole={data.symbole}
  formate={data.formate}
  heute={data.heute}
  {feld}
  {fehler}
  knopf="Speichern"
  abbrechen="/inhalte/fussleisten"
  action="?/speichern"
/>

<section class="karte" aria-labelledby="verwendet-titel">
  <h2 id="verwendet-titel">
    Verwendet in <span class="sg-pill__count">{data.playlists.length}</span>
  </h2>
  {#if data.playlists.length === 0}
    <p class="sg-meta">
      Noch keine Playlist. Wähle die Fußleiste in den Einstellungen einer Playlist.
    </p>
  {:else}
    <ul class="verwendung">
      {#each data.playlists as p (p.id)}
        <li>
          <a class="sg-link--objekt" href={`/inhalte/playlists/${p.id}`}>{p.name}</a>
          <span class="sg-meta">
            {p.kuerzel} · {p.folien === 1 ? '1 Folie' : `${p.folien} Folien`}
          </span>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<section class="karte" aria-labelledby="loeschen-titel">
  <h2 id="loeschen-titel">Löschen</h2>
  {#if data.playlists.length === 0}
    <Bestaetigen
      knopf="Löschen"
      titel="Fußleiste löschen?"
      text={`„${data.leiste.name}“ wird gelöscht. Das lässt sich nicht rückgängig machen.`}
      bestaetigen="Löschen"
      action="?/loeschen"
    />
  {:else}
    <p class="sg-meta">Geht erst, wenn keine Playlist sie mehr nutzt.</p>
  {/if}
</section>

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
  .abstand {
    margin-bottom: var(--space-3);
  }
  .karte {
    margin-top: var(--space-4);
  }
  .verwendung {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--space-2);
  }
  .verwendung li {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-3);
  }
</style>
