<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import HinweisFormular from '#lib/components/HinweisFormular.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();
  const allgemein = $derived(form && !form.feld ? form.fehler : null);
</script>

<svelte:head>
  <title>Hinweis schreiben – Hinweise – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    ...(data.nurSchmal ? [] : [{ text: 'Inhalte', href: '/inhalte' }]),
    { text: 'Hinweise', href: '/inhalte/hinweise' },
    { text: 'Hinweis schreiben' },
  ]}
/>
<div class="mit-hilfe">
  <h1>Hinweis schreiben</h1>
  <Hilfe thema="hinweise.schreiben" name="Neuer Hinweis" />
</div>
{#if data.vorlage}
  <p class="einleitung">Aus der Vorlage „{data.vorlage}“ – du kannst alles noch ändern.</p>
{/if}
{#if data.keineOrte}
  <div class="sg-notice sg-notice--info abstand">
    <span>
      Noch ist kein Ort für Hinweise freigegeben. Die Redaktion schaltet das auf der Seite Zeitplan
      einer Gruppe unter „Hinweise“ ein.
    </span>
  </div>
{:else}
  {#if allgemein}
    <div class="sg-notice sg-notice--error abstand" role="alert"><span>{allgemein}</span></div>
  {/if}
  <HinweisFormular
    werte={data.werte}
    feld={form?.feld ?? null}
    fehler={form?.fehler ?? null}
    bereiche={data.bereiche}
    symbole={data.symbole}
    titelMax={data.titelMax}
    textMax={data.textMax}
    endeTexte={data.endeTexte}
    heute={data.heute}
    knopf="Hinweis zeigen"
    abbrechen="/inhalte/hinweise"
  />
{/if}

<style>
  .abstand {
    margin-bottom: var(--space-4);
  }
</style>
