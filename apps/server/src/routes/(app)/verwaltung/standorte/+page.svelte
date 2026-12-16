<script lang="ts">
  import Leer from '#lib/components/Leer.svelte';
  import Hilfe from '#lib/components/Hilfe.svelte';
  import { kuerzelAusName } from '#lib/kuerzel.ts';
  // Verwaltung › Standorte (overhaul 0.91.0, after the agreed mockup): one row per location
  // with the state of its screens, groups and who may look after them; „Standort anlegen“
  // opens a panel; the whole row opens the location.
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import { afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import { toast } from '#lib/toast.svelte.ts';
  import { zeilenLinks } from '#lib/zeilen.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  afterNavigate(() => {
    if (page.url.searchParams.has('geloescht')) toast.show('Standort gelöscht.');
  });
  const feld = $derived(form && 'feld' in form ? form.feld : null);
  let neuOffen = $derived(!!feld);
  let name = $derived(form && 'werte' in form && form.werte ? form.werte.name : '');
  let kuerzel = $derived(form && 'werte' in form && form.werte ? form.werte.kuerzel : '');
  let kuerzelVonHand = $state(false);
  const vorschlag = (n: string) => kuerzelAusName(n);
  const summe = $derived(data.standorte.reduce((a, s) => a + s.bildschirme, 0));
  const personen = (n: number) => (n === 0 ? 'niemand' : n === 1 ? '1 Eintrag' : `${n} Einträge`);
  const gruppenText = (g: string[]) =>
    g.length === 0
      ? '–'
      : g.length <= 3
        ? g.join(', ')
        : `${g.slice(0, 3).join(', ')} +${g.length - 3}`;
</script>

<svelte:head>
  <title>Standorte – Verwaltung – Infobildschirme</title>
</svelte:head>

<div class="kopfzeile">
  <div class="mit-hilfe">
    <h1>Standorte</h1>
    <Hilfe thema="verwaltung.standorte" name="Standorte" />
  </div>
  <span class="sg-meta">
    {data.standorte.length === 1 ? '1 Standort' : `${data.standorte.length} Standorte`} ·
    {summe === 1 ? '1 Bildschirm' : `${summe} Bildschirme`}
  </span>
  <div class="sg-titel-knoepfe">
    <button
      type="button"
      class="sg-btn sg-btn--primary"
      aria-expanded={neuOffen}
      aria-controls="standort-neu"
      onclick={() => (neuOffen = !neuOffen)}
    >
      <Icon fuer="Standort anlegen" />Standort anlegen
    </button>
  </div>
</div>
<p class="einleitung">
  Wo Bildschirme hängen. Ein Standort fasst Bildschirme für Notfall, Diagnose und die Rolle
  „Bildschirme pflegen“ zusammen.
</p>

{#if form && 'fehler' in form && form.fehler && !feld}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{form.fehler}</span></div>
{/if}

<section class="karte neu" id="standort-neu" aria-labelledby="neu-titel" hidden={!neuOffen}>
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
        value={name}
        oninput={(e) => {
          name = e.currentTarget.value;
          if (!kuerzelVonHand) kuerzel = vorschlag(name);
        }}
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
        value={kuerzel}
        oninput={(e) => {
          kuerzel = e.currentTarget.value;
          kuerzelVonHand = true;
        }}
        aria-invalid={feld === 'kuerzel' ? 'true' : undefined}
        aria-describedby={feld === 'kuerzel' ? 'fehler-kuerzel' : 'hilfe-kuerzel'}
      />
      {#if feld === 'kuerzel'}<span class="sg-field__hint" id="fehler-kuerzel">{form?.fehler}</span>
      {:else}<span class="sg-field__hint" id="hilfe-kuerzel">
          Entsteht aus dem Namen; steht in Links und Exporten.
        </span>{/if}
    </div>
    <button class="sg-btn sg-btn--primary"><Icon fuer="Anlegen" />Anlegen</button>
    <button type="button" class="sg-btn sg-btn--ghost" onclick={() => (neuOffen = false)}>
      <Icon fuer="Abbrechen" />Abbrechen
    </button>
  </form>
</section>

{#if data.standorte.length === 0}
  <Leer text="Noch keine Standorte. Lege den ersten mit „Standort anlegen“ an." />
{:else}
  <div class="tabelle-rahmen">
    <table use:zeilenLinks>
      <caption class="vh">Standorte mit Bildschirmen, Gruppen und Pflegerechten</caption>
      <thead>
        <tr>
          <th scope="col">Standort</th>
          <th scope="col">Bildschirme</th>
          <th scope="col">Gruppen</th>
          <th scope="col">Pflegen dürfen</th>
        </tr>
      </thead>
      <tbody>
        {#each data.standorte as s (s.id)}
          <tr>
            <th scope="row">
              <a class="sg-link--objekt" href={`/verwaltung/standorte/${s.id}`}>{s.name}</a>
              <span class="sg-meta block">{s.kuerzel}</span>
            </th>
            <td data-label="Bildschirme">
              <strong>{s.bildschirme}</strong>
              {#if s.bildschirme > 0}
                <span class="zustaende">
                  {#if s.zustaende.online}<span class="sg-chip sg-chip--ok">
                      <Icon name="check" groesse={14} />{s.zustaende.online} online
                    </span>{/if}
                  {#if s.zustaende.warnung}<span class="sg-chip sg-chip--warn">
                      <Icon name="alert" groesse={14} />{s.zustaende.warnung} Warnung
                    </span>{/if}
                  {#if s.zustaende.aus}<span class="sg-chip sg-chip--off">
                      <Icon name="x" groesse={14} />{s.zustaende.aus} offline
                    </span>{/if}
                </span>
              {/if}
            </td>
            <td data-label="Gruppen">{gruppenText(s.gruppen)}</td>
            <td data-label="Pflegen dürfen">{personen(s.pflege)}</td>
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
  .abstand,
  .neu {
    margin-bottom: var(--space-4);
  }
  .neu[hidden] {
    display: none;
  }
  .neu h2 {
    margin-top: 0;
  }
  .block {
    display: block;
  }
  .zustaende {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-2);
    margin-top: var(--space-1);
  }
</style>
