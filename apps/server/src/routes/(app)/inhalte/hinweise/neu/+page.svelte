<script lang="ts">
  import HinweisFormular from '#lib/components/HinweisFormular.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();
  const werte = $derived(form?.werte ?? data.werte);
  const allgemein = $derived(form && !form.feld ? form.fehler : null);
</script>

<svelte:head>
  <title>Hinweis anlegen – Hinweise – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    ...(data.nurSchmal ? [] : [{ text: 'Inhalte', href: '/inhalte' }]),
    { text: 'Hinweise', href: '/inhalte/hinweise' },
    { text: 'Hinweis anlegen' },
  ]}
/>
<h1>Hinweis anlegen</h1>
<p class="einleitung">Für „{data.playlist.name}“. Der Hinweis kommt ans Ende der Playlist.</p>
{#if allgemein}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{allgemein}</span></div>
{/if}
<HinweisFormular
  {werte}
  feld={form?.feld ?? null}
  fehler={form?.fehler ?? null}
  symbole={data.symbole}
  heute={data.heute}
  bisMax={data.bisMax}
  titelMax={data.titelMax}
  textMax={data.textMax}
  knopf="Anlegen"
  abbrechen="/inhalte/hinweise"
/>

<style>
  .abstand {
    margin-bottom: var(--space-4);
  }
</style>
