<script lang="ts">
  import Assistent from '#lib/components/Assistent.svelte';
  import { kampagnenSchritte } from '#lib/kampagnen-schritte.ts';
  import Grunddaten from '../Grunddaten.svelte';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();
</script>

<svelte:head>
  <title>Kampagne anlegen – Inhalte – Infobildschirme</title>
</svelte:head>

<p class="zurueck"><a href="/inhalte/kampagnen">Zurück zu den Kampagnen</a></p>
<h1>Kampagne anlegen</h1>
<Assistent schritt={1} schritte={kampagnenSchritte(null)} />
<Grunddaten
  produktionen={data.produktionen}
  bereiche={data.bereiche}
  werte={{ ...data.werte, bereich: data.bereiche[0]?.id }}
  feld={form?.feld ?? ''}
  fehler={form?.fehler ?? null}
  knopf="Weiter: Material"
/>

<style>
  .zurueck {
    margin: 0 0 var(--space-2);
  }
</style>
