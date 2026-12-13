<script lang="ts">
  import FussleisteFormular from '#lib/components/FussleisteFormular.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();
  const werte = $derived(form?.werte ?? data.werte);
</script>

<svelte:head>
  <title>Fußleiste anlegen – Inhalte – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Inhalte', href: '/inhalte' },
    { text: 'Fußleisten', href: '/inhalte/fussleisten' },
    { text: 'Fußleiste anlegen' },
  ]}
/>
<h1>Fußleiste anlegen</h1>
<p class="einleitung">Danach wählst du sie an den Playlists, unter deren Folien sie stehen soll.</p>
<FussleisteFormular
  {werte}
  inhalte={data.inhalte}
  symbole={data.symbole}
  formate={data.formate}
  heute={data.heute}
  bereiche={data.bereiche}
  feld={form?.feld ?? null}
  fehler={form?.fehler ?? null}
  knopf="Anlegen"
  abbrechen="/inhalte/fussleisten"
/>

<style>
  .einleitung {
    margin: 0 0 var(--space-4);
    color: var(--ink-secondary);
  }
</style>
