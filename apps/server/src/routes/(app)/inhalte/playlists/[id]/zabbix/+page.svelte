<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();
  const w = $derived(form?.werte ?? data.werte);
  const fehler = $derived(form?.fehler ?? null);
  const feld = $derived(form?.feld ?? '');
  const neu = $derived(data.folie === null);
  const titel = $derived(`${neu ? 'Neue Folie' : 'Folie bearbeiten'}: ${data.name}`);
  const fehlerVon = (n: string) => (feld === n && fehler ? `${n}-fehler` : undefined);
</script>

<svelte:head>
  <title>{titel} – {data.playlist.name} – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Inhalte', href: '/inhalte' },
    { text: 'Playlists', href: '/inhalte/playlists' },
    { text: data.playlist.name, href: `/inhalte/playlists/${data.playlist.id}` },
    { text: 'Zabbix' },
  ]}
/>
<div class="mit-hilfe">
  <h1>{titel}</h1>
  <Hilfe thema="vorlagen.zabbix" name="Zabbix-Folie" />
</div>
<p class="einleitung">
  Offene Probleme nach Schweregrad, die überwachten Hosts und die wichtigsten Probleme mit Host und
  Dauer. Die Zahlen holt der Server jede Minute von Zabbix; der Bildschirm zeigt, von wann sie sind.
</p>

{#if fehler && !fehlerVon(feld)}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{fehler}</span></div>
{/if}

{#if data.quellen.length === 0}
  <div class="sg-notice abstand" role="status">
    <span>
      In diesem Bereich gibt es noch keine Zabbix-Datenquelle. Die IT legt sie unter Verwaltung ›
      Datenquellen an.
    </span>
  </div>
{:else}
  <form method="POST" class="karte formular" use:enhance novalidate>
    <div class="sg-field" class:sg-field--error={feld === 'quelle'}>
      <label class="sg-field__label" for="quelle">Datenquelle</label>
      <select
        class="sg-field__input"
        id="quelle"
        name="quelle"
        value={w.quelle}
        aria-invalid={feld === 'quelle' ? 'true' : undefined}
        aria-describedby={fehlerVon('quelle')}
      >
        {#if data.quellen.length > 1 && !w.quelle}
          <option value="">Bitte wählen</option>
        {/if}
        {#each data.quellen as q (q.id)}
          <option value={q.id}>{q.name}{q.aktiv ? '' : ' (Abruf aus)'}</option>
        {/each}
      </select>
      {#if fehlerVon('quelle')}
        <span class="sg-field__hint" id="quelle-fehler">{fehler}</span>
      {/if}
    </div>

    <div class="sg-field" class:sg-field--error={feld === 'titel'}>
      <label class="sg-field__label" for="titel">Eigener Titel (optional)</label>
      <input
        class="sg-field__input"
        id="titel"
        name="titel"
        maxlength="120"
        value={w.titel}
        aria-invalid={feld === 'titel' ? 'true' : undefined}
        aria-describedby={fehlerVon('titel') ?? 'titel-hinweis'}
      />
      {#if fehlerVon('titel')}
        <span class="sg-field__hint" id="titel-fehler">{fehler}</span>
      {:else}
        <span class="sg-field__hint" id="titel-hinweis">Leer: Name der Datenquelle.</span>
      {/if}
    </div>

    <div class="knoepfe">
      <button class="sg-btn sg-btn--primary">
        <Icon fuer={neu ? 'Hinzufügen' : 'Speichern'} />
        {neu ? 'Hinzufügen' : 'Speichern'}
      </button>
      <a
        class="sg-btn sg-btn--secondary"
        href={`/inhalte/playlists/${data.playlist.id}`}
        data-verwerfen
      >
        <Icon fuer="Abbrechen" />Abbrechen
      </a>
    </div>
  </form>
{/if}

<style>
  .abstand {
    margin-bottom: var(--space-4);
  }
  .formular {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    max-width: 720px;
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
