<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import { toast } from '#lib/toast.svelte.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });
  const feld = $derived(form && 'feld' in form ? form.feld : null);
  const werte = $derived(
    (form && 'werte' in form ? form.werte : undefined) ?? { kuerzel: '', name: '' },
  );
</script>

<svelte:head>
  <title>Standorte – Verwaltung – Infobildschirme</title>
</svelte:head>

<h1>Standorte</h1>
<p class="einleitung">Wo Bildschirme hängen. Die Rolle „Bildschirme pflegen“ gilt je Standort.</p>

{#if form && 'fehler' in form && form.fehler && !feld}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{form.fehler}</span></div>
{/if}

<section class="karte" aria-labelledby="neu-titel">
  <h2 id="neu-titel">Neuer Standort</h2>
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
      {#if feld === 'name'}<span class="sg-field__hint" id="fehler-name">{form?.fehler}</span>{/if}
    </div>
    <div class="sg-field" class:sg-field--error={feld === 'kuerzel'}>
      <label class="sg-field__label" for="kuerzel">Kürzel</label>
      <input
        class="sg-field__input"
        id="kuerzel"
        name="kuerzel"
        required
        maxlength="32"
        value={werte.kuerzel}
        aria-invalid={feld === 'kuerzel' ? 'true' : undefined}
        aria-describedby={feld === 'kuerzel' ? 'fehler-kuerzel' : 'hilfe-kuerzel'}
      />
      {#if feld === 'kuerzel'}<span class="sg-field__hint" id="fehler-kuerzel">{form?.fehler}</span>
      {:else}<span class="sg-field__hint" id="hilfe-kuerzel">z. B. standort-a</span>{/if}
    </div>
    <button class="sg-btn sg-btn--primary"><Icon fuer="Anlegen" /> Anlegen</button>
  </form>
</section>

{#if data.standorte.length === 0}
  <div class="sg-notice sg-notice--info"><span>Noch keine Standorte.</span></div>
{:else}
  <div class="tabelle-rahmen">
    <table>
      <caption class="vh">Standorte mit Anzahl der Bildschirme</caption>
      <thead>
        <tr>
          <th scope="col">Standort</th><th scope="col">Kürzel</th><th scope="col">
            Bildschirme
          </th><th scope="col"><span class="vh">Aktion</span></th>
        </tr>
      </thead>
      <tbody>
        {#each data.standorte as s (s.id)}
          <tr>
            <th scope="row">{s.name}</th>
            <td data-label="Kürzel"><code>{s.kuerzel}</code></td>
            <td data-label="Bildschirme">{s.bildschirme}</td>
            <td>
              {#if s.bildschirme === 0}
                <form method="POST" action="?/loeschen" use:enhance>
                  <input type="hidden" name="standort" value={s.id} />
                  <button
                    class="sg-btn sg-btn--ghost sg-btn--symbol"
                    aria-label={`Standort löschen: ${s.name}`}
                    data-tip="Löschen"
                  >
                    <Icon fuer="Löschen" />
                  </button>
                </form>
              {/if}
            </td>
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
