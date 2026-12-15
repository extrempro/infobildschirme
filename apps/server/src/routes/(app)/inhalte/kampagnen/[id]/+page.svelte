<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import Assistent from '#lib/components/Assistent.svelte';
  import { kampagnenSchritte } from '#lib/kampagnen-schritte.ts';
  import Grunddaten from '../Grunddaten.svelte';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();
</script>

<svelte:head>
  <title>Produktion – {data.kampagne.titel} – Kampagnen – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Inhalte', href: '/inhalte' },
    { text: 'Kampagnen', href: '/inhalte/kampagnen' },
    { text: data.kampagne.titel },
  ]}
/>
<div class="mit-hilfe">
  <h1>Kampagne: {data.kampagne.titel}</h1>
  <Hilfe thema="kampagnen.uebersicht" name="Kampagne" />
</div>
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
</style>
