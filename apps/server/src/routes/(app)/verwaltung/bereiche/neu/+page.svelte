<script lang="ts">
  import { behalten } from '#lib/behalten.ts';
  import Pfad from '#lib/components/Pfad.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import FunktionenWahl from '../FunktionenWahl.svelte';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  const feld = $derived(form?.feld ?? null);
  // svelte-ignore state_referenced_locally
  let name = $state(form?.werte.name ?? '');
  // svelte-ignore state_referenced_locally
  let kuerzel = $state(form?.werte.kuerzel ?? '');
  let kuerzelVonHand = $state(false);
  const vorschlag = (n: string) =>
    n
      .toLowerCase()
      .replace(/ä/g, 'ae')
      .replace(/ö/g, 'oe')
      .replace(/ü/g, 'ue')
      .replace(/ß/g, 'ss')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^[^a-z]+/, '')
      .slice(0, 32)
      .replace(/-+$/, '');
</script>

<svelte:head>
  <title>Neuer Bereich – Verwaltung – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Verwaltung', href: '/verwaltung' },
    { text: 'Bereiche', href: '/verwaltung/bereiche' },
    { text: 'Neuer Bereich' },
  ]}
/>
<h1>Neuer Bereich</h1>

<form method="POST" class="formular" use:enhance={behalten} novalidate>
  <section class="karte">
    <h2>Grunddaten</h2>
    <div class="zwei">
      <div class="sg-field" class:sg-field--error={feld === 'name'}>
        <label class="sg-field__label" for="name">Name</label>
        <input
          class="sg-field__input"
          id="name"
          name="name"
          required
          maxlength="80"
          bind:value={name}
          oninput={() => {
            if (!kuerzelVonHand) kuerzel = vorschlag(name);
          }}
          aria-invalid={feld === 'name' ? 'true' : undefined}
          aria-describedby={feld === 'name' ? 'fehler-name' : 'hilfe-name'}
        />
        {#if feld === 'name'}
          <span class="sg-field__hint" id="fehler-name">{form?.fehler}</span>
        {:else}
          <span class="sg-field__hint" id="hilfe-name">
            So heißt der Bereich in Menüs und Listen.
          </span>
        {/if}
      </div>
      <div class="sg-field" class:sg-field--error={feld === 'kuerzel'}>
        <label class="sg-field__label" for="kuerzel">Kürzel</label>
        <input
          class="sg-field__input"
          id="kuerzel"
          name="kuerzel"
          required
          maxlength="32"
          bind:value={kuerzel}
          oninput={() => (kuerzelVonHand = true)}
          aria-invalid={feld === 'kuerzel' ? 'true' : undefined}
          aria-describedby={feld === 'kuerzel' ? 'fehler-kuerzel' : 'hilfe-kuerzel'}
        />
        {#if feld === 'kuerzel'}
          <span class="sg-field__hint" id="fehler-kuerzel">{form?.fehler}</span>
        {:else}
          <span class="sg-field__hint" id="hilfe-kuerzel">
            Fest nach dem Anlegen, z. B. bereich-d. Steht in Exporten und im Protokoll.
          </span>
        {/if}
      </div>
    </div>
    <div class="sg-field" class:sg-field--error={feld === 'beschreibung'}>
      <label class="sg-field__label" for="beschreibung">Beschreibung (optional)</label>
      <input
        class="sg-field__input"
        id="beschreibung"
        name="beschreibung"
        maxlength="200"
        value={form?.werte.beschreibung ?? ''}
      />
    </div>
  </section>
  <section class="karte">
    <h2>Funktionen</h2>
    <FunktionenWahl funktionen={data.funktionen} gewaehlt={form?.werte.funktionen ?? []} />
  </section>
  <div class="knoepfe">
    <button class="sg-btn sg-btn--primary"><Icon fuer="Bereich anlegen" /> Bereich anlegen</button>
    <a class="sg-btn sg-btn--secondary" href="/verwaltung/bereiche" data-verwerfen>
      <Icon fuer="Abbrechen" /> Abbrechen
    </a>
  </div>
</form>

<style>
  .formular {
    display: grid;
    gap: var(--space-4);
    max-width: 52rem;
  }
  .karte h2 {
    margin: 0 0 var(--space-3);
  }
  .zwei {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
    gap: var(--space-3);
    margin-bottom: var(--space-3);
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
