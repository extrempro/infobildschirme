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
  const werte = $derived((form && 'werte' in form ? form.werte : undefined) ?? { name: '' });
</script>

<svelte:head>
  <title>Gruppen – Bildschirme – Infobildschirme</title>
</svelte:head>

<h1>Gruppen</h1>
<p class="einleitung">
  Bildschirme einer Gruppe zeigen dieselben Inhalte. Jede Gruppe gehört zu einem Bereich.
</p>

{#if form && 'fehler' in form && form.fehler && !feld}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{form.fehler}</span></div>
{/if}

<section class="karte" aria-labelledby="neu-titel">
  <h2 id="neu-titel">Neue Gruppe</h2>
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
    <div class="sg-field">
      <label class="sg-field__label" for="bereich">Bereich</label>
      <select class="sg-field__input" id="bereich" name="bereich">
        {#each data.bereiche as b (b.id)}<option value={b.id}>{b.name}</option>{/each}
      </select>
    </div>
    <button class="sg-btn sg-btn--primary"><Icon fuer="Anlegen" /> Anlegen</button>
  </form>
</section>

{#if data.gruppen.length === 0}
  <div class="sg-notice sg-notice--info"><span>Noch keine Gruppen.</span></div>
{:else}
  <div class="tabelle-rahmen">
    <table>
      <caption class="vh">Gruppen mit Bereich und Anzahl der Bildschirme</caption>
      <thead>
        <tr>
          <th scope="col">Gruppe</th><th scope="col">Bereich</th><th scope="col">Bildschirme</th><th
            scope="col"
          >
            <span class="vh">Aktion</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {#each data.gruppen as g (g.id)}
          <tr>
            <th scope="row">{g.name}</th>
            <td data-label="Bereich">{g.bereich}</td>
            <td data-label="Bildschirme">{g.bildschirme}</td>
            <td>
              {#if g.bildschirme === 0}
                <form method="POST" action="?/loeschen" use:enhance>
                  <input type="hidden" name="gruppe" value={g.id} />
                  <button
                    class="sg-btn sg-btn--ghost sg-btn--symbol"
                    aria-label={`Gruppe löschen: ${g.name}`}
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

{#if data.gruppen.length > 0}
  <section class="spielplan" aria-labelledby="spielplan-titel">
    <h2 id="spielplan-titel">Termine aus dem Spielplan</h2>
    <p class="einleitung">
      Welche Anzeigegruppen der Spielplan-API eine Gruppe zeigt. Ohne Auswahl erscheinen dort keine
      Termine aus dem Spielplan.
    </p>
    {#if data.anzeigegruppen.length === 0}
      <div class="sg-notice sg-notice--info">
        <span>
          Noch keine Anzeigegruppen bekannt. Sie erscheinen nach dem ersten Abruf (<a
            href="/verwaltung/datenquelle"
          >
            Datenquelle
          </a>).
        </span>
      </div>
    {:else}
      {#each data.gruppen as g (g.id)}
        <form method="POST" action="?/anzeigegruppen" use:enhance class="karte auswahl">
          <input type="hidden" name="gruppe" value={g.id} />
          <fieldset>
            <legend>{g.name} <span class="bereich">({g.bereich})</span></legend>
            <div class="haken">
              {#each data.anzeigegruppen as name (name)}
                <label>
                  <input
                    type="checkbox"
                    name="anzeigegruppe"
                    value={name}
                    checked={g.anzeigegruppen.includes(name)}
                  />
                  {name}
                </label>
              {/each}
            </div>
          </fieldset>
          <button
            class="sg-btn sg-btn--secondary"
            aria-label={`Anzeigegruppen speichern: ${g.name}`}
          >
            <Icon fuer="Speichern" />Speichern
          </button>
        </form>
      {/each}
    {/if}
  </section>
{/if}

<style>
  .spielplan {
    margin-top: var(--space-6);
  }
  .auswahl {
    margin-bottom: var(--space-4);
  }
  .auswahl fieldset {
    border: 0;
    margin: 0 0 var(--space-3);
    padding: 0;
  }
  .auswahl legend {
    font-weight: 600;
    margin-bottom: var(--space-2);
  }
  .bereich {
    color: var(--ink-muted);
    font-weight: normal;
  }
  .haken {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-5);
  }
  .haken label {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 44px;
  }
  .abstand {
    margin-bottom: var(--space-4);
  }
</style>
