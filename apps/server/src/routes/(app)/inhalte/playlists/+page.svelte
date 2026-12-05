<script lang="ts">
  import { enhance } from '$app/forms';
  import { page } from '$app/state';
  import { onMount } from 'svelte';
  import { AUSRICHTUNG_TEXT, dauerText } from '#lib/inhalte-text.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  onMount(() => {
    if (page.url.searchParams.has('geloescht')) toast.show('Playlist gelöscht.');
  });
  const feld = $derived(form && 'feld' in form ? form.feld : null);
  const werte = $derived(
    (form && 'werte' in form ? form.werte : undefined) ?? { name: '', ausrichtung: 'beides' },
  );
</script>

<svelte:head>
  <title>Playlists – Inhalte – Infobildschirme</title>
</svelte:head>

<h1>Playlists</h1>
<p class="einleitung">
  Eine Playlist ist eine Folge von Folien. Im Zeitplan legst du fest, wann sie auf welcher Gruppe
  läuft.
</p>

{#if form && 'fehler' in form && form.fehler && !feld}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{form.fehler}</span></div>
{/if}

{#if data.bereiche.length === 0}
  <div class="sg-notice sg-notice--info abstand">
    <span>Im gewählten Bereich darfst du keine Inhalte bearbeiten.</span>
  </div>
{:else}
  <section class="karte" aria-labelledby="neu-titel">
    <h2 id="neu-titel">Neue Playlist</h2>
    <form method="POST" action="?/anlegen" class="formular-zeile" use:enhance novalidate>
      <div class="sg-field" class:sg-field--error={feld === 'name'}>
        <label class="sg-field__label" for="name">Name</label>
        <input
          class="sg-field__input"
          id="name"
          name="name"
          required
          maxlength="80"
          value={werte.name}
          aria-invalid={feld === 'name' ? 'true' : undefined}
          aria-describedby={feld === 'name' ? 'fehler-name' : undefined}
        />
        {#if feld === 'name'}<span class="sg-field__hint" id="fehler-name">
            {form?.fehler}
          </span>{/if}
      </div>
      <div class="sg-field">
        <label class="sg-field__label" for="ausrichtung">Ausrichtung</label>
        <select
          class="sg-field__input"
          id="ausrichtung"
          name="ausrichtung"
          value={werte.ausrichtung}
        >
          {#each Object.entries(AUSRICHTUNG_TEXT) as [wert, text] (wert)}
            <option value={wert}>{text}</option>
          {/each}
        </select>
      </div>
      {#if data.bereiche.length > 1}
        <div class="sg-field" class:sg-field--error={feld === 'bereich'}>
          <label class="sg-field__label" for="bereich">Bereich</label>
          <select class="sg-field__input" id="bereich" name="bereich">
            {#each data.bereiche as b (b.id)}<option value={b.id}>{b.name}</option>{/each}
          </select>
        </div>
      {:else}
        <input type="hidden" name="bereich" value={data.bereiche[0]?.id} />
      {/if}
      <button class="sg-btn sg-btn--primary">Anlegen</button>
    </form>
  </section>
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
