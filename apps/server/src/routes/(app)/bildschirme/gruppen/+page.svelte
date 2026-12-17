<script lang="ts">
  import Leer from '#lib/components/Leer.svelte';
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import ZeitBalken from '#lib/components/ZeitBalken.svelte';
  import { enhance } from '$app/forms';
  import { page } from '$app/state';
  import { toast } from '#lib/toast.svelte.ts';
  import { tick } from 'svelte';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  $effect(() => {
    if (page.url.searchParams.has('geloescht')) toast.show('Gruppe gelöscht.');
  });
  const feld = $derived(form && 'feld' in form ? form.feld : null);
  const werte = $derived((form && 'werte' in form ? form.werte : undefined) ?? { name: '' });
  // svelte-ignore state_referenced_locally
  let neuOffen = $state(!!form);
  let bereich: string | null = $state(null);
  const mehrereBereiche = $derived(new Set(data.gruppen.map((g) => g.bereich_id)).size > 1);
  const bereiche = $derived(
    data.bereiche
      .map((b) => ({ ...b, anzahl: data.gruppen.filter((g) => g.bereich_id === b.id).length }))
      .filter((b) => b.anzahl > 0),
  );
  const gezeigt = $derived(
    bereich ? data.gruppen.filter((g) => g.bereich_id === bereich) : data.gruppen,
  );

  async function neuAufklappen() {
    neuOffen = !neuOffen;
    if (neuOffen) {
      await tick();
      document.getElementById('name')?.focus();
    }
  }
  const bildschirmeText = (n: number) => (n === 1 ? '1 Bildschirm' : `${n} Bildschirme`);
</script>

<svelte:head>
  <title>Bildschirmgruppen – Bildschirme – Infobildschirme</title>
</svelte:head>

<div class="kopfzeile">
  <div class="mit-hilfe">
    <h1>Bildschirmgruppen</h1>
    <Hilfe thema="bildschirme.gruppen" name="Gruppen" />
  </div>
  <div class="sg-titel-knoepfe">
    <button
      type="button"
      class="sg-btn sg-btn--primary"
      aria-expanded={neuOffen}
      aria-controls="neu"
      onclick={neuAufklappen}
    >
      <Icon fuer="Gruppe anlegen" />Gruppe anlegen
    </button>
  </div>
</div>
<p class="einleitung">
  Bildschirme einer Gruppe haben denselben Zeitplan. Welche Termine eine Folie zeigt, stellst du an
  der Folie ein.
</p>

{#if form && 'fehler' in form && form.fehler && !feld}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{form.fehler}</span></div>
{/if}

<section class="karte abstand" id="neu" aria-labelledby="neu-titel" hidden={!neuOffen}>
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
    <button class="sg-btn sg-btn--primary"><Icon fuer="Anlegen" />Anlegen</button>
  </form>
</section>

{#if data.gruppen.length === 0}
  <Leer text="Noch keine Bildschirmgruppen. Lege die erste mit „Gruppe anlegen“ an." />
{:else}
  {#if mehrereBereiche}
    <div class="filter abstand" role="group" aria-label="Nach Bereich filtern">
      <button
        type="button"
        class="sg-pill"
        aria-pressed={bereich === null}
        onclick={() => (bereich = null)}
      >
        Alle <span class="sg-pill__count">{data.gruppen.length}</span>
      </button>
      {#each bereiche as b (b.id)}
        <button
          type="button"
          class="sg-pill"
          aria-pressed={bereich === b.id}
          onclick={() => (bereich = b.id)}
        >
          {b.name} <span class="sg-pill__count">{b.anzahl}</span>
        </button>
      {/each}
    </div>
  {/if}
  <ul class="karten">
    {#each gezeigt as g (g.id)}
      <li class="karte gruppe">
        <h2>
          <a class="sg-link--objekt" href={`/bildschirme/gruppen/${g.id}`}>{g.name}</a>
          {#if g.versetzt}<span class="sg-chip sg-chip--plan">Versetzt</span>{/if}
        </h2>
        <p class="sg-meta">
          {g.bereich} · {bildschirmeText(g.bildschirme)}{g.beschreibung
            ? ` · ${g.beschreibung}`
            : ''}
        </p>
        <ZeitBalken balken={g.balken} laenge={g.laenge} jetzt={data.minute} hoch={24} />
        <p class="jetzt">
          {#if g.jetzt}
            <strong>Jetzt:</strong>
            {g.jetzt.text} bis {g.jetzt.bis}{g.danach
              ? ` · danach ${g.danach.text} ab ${g.danach.ab}`
              : ''}
          {:else}
            <strong>Jetzt:</strong> nichts geplant
          {/if}
        </p>
        <p class="sg-meta">
          <strong>Abschaltzeit:</strong>
          {g.abschaltzeit ?? 'keine'}
        </p>
        <div class="knoepfe">
          <a class="sg-btn sg-btn--secondary" href={`/zeitplaene/${g.id}`}>
            <Icon fuer="Zeitplan öffnen" />Zeitplan öffnen
          </a>
          <a class="sg-btn sg-btn--ghost" href={`/bildschirme/gruppen/${g.id}`}>
            <Icon fuer="Gruppe öffnen" />Gruppe öffnen
          </a>
        </div>
      </li>
    {/each}
  </ul>
{/if}

<style>
  .abstand {
    margin-bottom: var(--space-4);
  }
  .filter {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .filter button[aria-pressed='true'] {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--ink-inverse);
  }
  .karten {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr));
    gap: var(--space-4);
  }
  .gruppe {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .gruppe h2 {
    margin: 0;
  }
  .gruppe p {
    margin: 0;
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-top: auto;
    padding-top: var(--space-2);
  }
</style>
