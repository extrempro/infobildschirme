<script lang="ts">
  import { enhance } from '$app/forms';
  import RasterBild from '#lib/components/RasterBild.svelte';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();
  const feld = $derived(form && 'feld' in form ? form.feld : null);
  const werte = $derived(
    (form && 'werte' in form ? form.werte : undefined) ?? { name: '', raster: 'seite_fuss' },
  );
</script>

<svelte:head>
  <title>Neue Seite – Inhalte – Infobildschirme</title>
</svelte:head>

<p class="zurueck"><a href="/inhalte/seiten">Alle Seiten</a></p>
<h1>Neue Seite</h1>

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
    <form method="POST" class="spalte" use:enhance novalidate>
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
      <fieldset class="raster-wahl">
        <legend class="sg-field__label">Raster</legend>
        {#each data.raster as r (r.wert)}
          <label class="karte-wahl">
            <input type="radio" name="raster" value={r.wert} checked={werte.raster === r.wert} />
            <span class="bild"><RasterBild raster={r.wert} /></span>
            <span>{r.text}</span>
          </label>
        {/each}
      </fieldset>
      <p class="sg-meta">Hochkant ordnet der Player die Zonen untereinander an.</p>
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
      <div class="knoepfe">
        <button class="sg-btn sg-btn--primary">Weiter: Zonen</button>
        <a class="sg-btn sg-btn--secondary" href="/inhalte/seiten">Abbrechen</a>
      </div>
    </form>
  </section>
{/if}

<style>
  .zurueck {
    margin: 0 0 var(--space-2);
  }
  .abstand {
    margin-bottom: var(--space-4);
  }
  .spalte {
    display: grid;
    gap: var(--space-3);
    max-width: 48rem;
  }
  .raster-wahl {
    border: 0;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(8.5rem, 1fr));
    gap: var(--space-2);
  }
  .raster-wahl legend {
    margin-bottom: var(--space-2);
  }
  .karte-wahl {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--line-control);
    border-radius: var(--radius-md);
    font-weight: 600;
    font-size: var(--type-meta-size);
    cursor: pointer;
  }
  .karte-wahl:has(input:checked) {
    border-color: var(--accent);
    background: var(--surface-selected);
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  .karte-wahl input {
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
