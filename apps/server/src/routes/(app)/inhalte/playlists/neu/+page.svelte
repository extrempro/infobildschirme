<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Format from '#lib/components/Format.svelte';
  import { behalten } from '#lib/behalten.ts';
  import Pfad from '#lib/components/Pfad.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import Assistent from '#lib/components/Assistent.svelte';
  import { AUSRICHTUNG_TEXT } from '#lib/inhalte-text.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();
  const feld = $derived(form && 'feld' in form ? form.feld : null);
  const werte = $derived(
    (form && 'werte' in form ? form.werte : undefined) ?? {
      name: '',
      ausrichtung: 'beides',
      kopie: '',
    },
  );
  // svelte-ignore state_referenced_locally
  let bereich = $state(data.bereiche[0]?.id ?? '');
  const vorlagen = $derived(data.vorlagen.filter((v) => v.bereich_id === bereich));
</script>

<svelte:head>
  <title>Neue Playlist – Inhalte – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Inhalte', href: '/inhalte' },
    { text: 'Playlists', href: '/inhalte/playlists' },
    { text: 'Neue Playlist' },
  ]}
/>
<div class="mit-hilfe">
  <h1>Neue Playlist</h1>
  <Hilfe thema="playlist.anlegen" name="Neue Playlist" />
</div>
<Assistent schritt={1} />

{#if form && 'fehler' in form && form.fehler && !feld}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{form.fehler}</span></div>
{/if}

{#if data.bereiche.length === 0}
  <div class="sg-notice sg-notice--info">
    <span>Im gewählten Bereich darfst du keine Inhalte bearbeiten.</span>
  </div>
{:else}
  <section class="karte" aria-labelledby="grunddaten-titel">
    <h2 id="grunddaten-titel">Grunddaten</h2>
    <form method="POST" class="spalte" use:enhance={behalten} novalidate>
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
      <fieldset class="optionen">
        <legend class="sg-field__label">Ausrichtung</legend>
        {#each Object.keys(AUSRICHTUNG_TEXT) as wert (wert)}
          <label class="haken">
            <input
              type="radio"
              name="ausrichtung"
              value={wert}
              checked={werte.ausrichtung === wert}
            />
            <Format art={wert as 'quer' | 'hoch' | 'beides'} variante="wort" lang />
          </label>
        {/each}
      </fieldset>
      {#if data.bereiche.length > 1}
        <div class="sg-field" class:sg-field--error={feld === 'bereich'}>
          <label class="sg-field__label" for="bereich">Bereich</label>
          <select class="sg-field__input" id="bereich" name="bereich" bind:value={bereich}>
            {#each data.bereiche as b (b.id)}<option value={b.id}>{b.name}</option>{/each}
          </select>
        </div>
      {:else}
        <input type="hidden" name="bereich" value={bereich} />
      {/if}
      <div class="sg-field" class:sg-field--error={feld === 'kopie'}>
        <label class="sg-field__label" for="kopie">Beginnen mit</label>
        <select
          class="sg-field__input"
          id="kopie"
          name="kopie"
          value={werte.kopie}
          aria-invalid={feld === 'kopie' ? 'true' : undefined}
          aria-describedby={feld === 'kopie' ? 'fehler-kopie' : 'hilfe-kopie'}
        >
          <option value="">Leer</option>
          {#each vorlagen as v (v.id)}<option value={v.id}>Kopie von {v.name}</option>{/each}
        </select>
        {#if feld === 'kopie'}<span class="sg-field__hint" id="fehler-kopie">
            {form?.fehler}
          </span>{:else}<span class="sg-field__hint" id="hilfe-kopie">
            Eine Kopie übernimmt die Folien; Änderungen betreffen nur die neue Playlist.
          </span>{/if}
      </div>
      <div class="knoepfe">
        <button class="sg-btn sg-btn--primary">
          <Icon fuer="Weiter: Folien" /> Weiter: Folien
        </button>
        <a data-verwerfen class="sg-btn sg-btn--secondary" href="/inhalte/playlists">
          <Icon fuer="Abbrechen" /> Abbrechen
        </a>
      </div>
    </form>
  </section>
{/if}

<style>
  .abstand {
    margin-bottom: var(--space-4);
  }
  .spalte {
    display: grid;
    /* one column as wide as the card – an auto column grew past it on phones (0.133.7) */
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-3);
    max-width: 36rem;
  }
  .optionen {
    border: 0;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-4);
  }
  .haken {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--size-touch);
  }
  .haken input {
    width: 20px;
    height: 20px;
    accent-color: var(--accent);
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
