<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();
</script>

<svelte:head>
  <title>Neuer Wegweiser – Wegweiser – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Inhalte', href: '/inhalte' },
    { text: 'Wegweiser', href: '/inhalte/wegweiser' },
    { text: 'Neuer Wegweiser' },
  ]}
/>
<div class="mit-hilfe">
  <h1>Neuer Wegweiser</h1>
  <Hilfe thema="wegweiser.aufbauen" name="Neuer Wegweiser" />
</div>

<form method="POST" class="formular" use:enhance>
  <div class="sg-field" class:sg-field--error={!!form?.fehler}>
    <label class="sg-field__label" for="name">Name</label>
    <input
      class="sg-field__input"
      id="name"
      name="name"
      required
      maxlength="80"
      value={form?.name ?? ''}
      aria-invalid={form?.fehler ? 'true' : undefined}
      aria-describedby={form?.fehler ? 'name-fehler' : 'name-hinweis'}
    />
    {#if form?.fehler}
      <span class="sg-field__hint" id="name-fehler">{form.fehler}</span>
    {:else}
      <span class="sg-field__hint" id="name-hinweis">Zum Beispiel der Ort: „Foyer West“.</span>
    {/if}
  </div>
  {#if data.bereiche.length > 1}
    <div class="sg-field">
      <label class="sg-field__label" for="bereich">Bereich</label>
      <select class="sg-field__input" id="bereich" name="bereich">
        {#each data.bereiche as b (b.id)}<option value={b.id}>{b.name}</option>{/each}
      </select>
    </div>
  {:else}
    <input type="hidden" name="bereich" value={data.bereiche[0]!.id} />
  {/if}
  <div class="knoepfe">
    <button class="sg-btn sg-btn--primary">
      <Icon fuer="Weiter zum Aufbau" /> Weiter zum Aufbau
    </button>
    <a class="sg-btn sg-btn--secondary" href="/inhalte/wegweiser" data-verwerfen>
      <Icon fuer="Abbrechen" /> Abbrechen
    </a>
  </div>
</form>

<style>
  .formular {
    max-width: 32rem;
    display: grid;
    gap: var(--space-4);
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
  }
</style>
