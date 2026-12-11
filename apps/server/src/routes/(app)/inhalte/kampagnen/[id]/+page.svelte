<script lang="ts">
  import Assistent from '#lib/components/Assistent.svelte';
  import { kampagnenSchritte } from '#lib/kampagnen-schritte.ts';
  import Grunddaten from '../Grunddaten.svelte';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();
</script>

<svelte:head>
  <title>Produktion – {data.kampagne.titel} – Kampagnen – Infobildschirme</title>
</svelte:head>

<p class="zurueck"><a href="/inhalte/kampagnen">Zurück zu den Kampagnen</a></p>
<h1>Kampagne: {data.kampagne.titel}</h1>
<p class="sg-meta">{data.kampagne.kuerzel}</p>
<Assistent schritt={1} schritte={kampagnenSchritte(data.kampagne.id)} />
<Grunddaten
  produktionen={data.produktionen}
  werte={data.werte}
  feld={form?.feld ?? ''}
  fehler={form?.fehler ?? null}
  knopf="Speichern und weiter"
/>

<style>
  .zurueck {
    margin: 0 0 var(--space-2);
  }
</style>
