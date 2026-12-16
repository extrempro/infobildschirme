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
  <title>Kampagne anlegen – Inhalte – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Inhalte', href: '/inhalte' },
    { text: 'Kampagnen', href: '/inhalte/kampagnen' },
    { text: 'Kampagne anlegen' },
  ]}
/>
<div class="mit-hilfe">
  <h1>Kampagne anlegen</h1>
  <Hilfe thema="kampagnen.uebersicht" name="Neue Kampagne" />
</div>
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
</style>
