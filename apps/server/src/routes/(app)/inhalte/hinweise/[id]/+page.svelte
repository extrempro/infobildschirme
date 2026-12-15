<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import HinweisFormular from '#lib/components/HinweisFormular.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();
  const allgemein = $derived(form && !form.feld ? form.fehler : null);
</script>

<svelte:head>
  <title>{data.hinweis.titel} – Hinweise – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    ...(data.nurSchmal ? [] : [{ text: 'Inhalte', href: '/inhalte' }]),
    { text: 'Hinweise', href: '/inhalte/hinweise' },
    { text: data.hinweis.titel },
  ]}
/>
<div class="titelzeile">
  <div class="mit-hilfe">
    <h1>Hinweis ändern</h1>
    <Hilfe thema="hinweise.schreiben" name="Hinweis" />
  </div>
  {#if data.hinweis.laeuft}
    <div class="sg-titel-knoepfe">
      <Bestaetigen
        knopf="Beenden"
        titel="Hinweis beenden?"
        text={`„${data.hinweis.titel}“ verschwindet sofort von den Bildschirmen.`}
        bestaetigen="Beenden"
        action="?/beenden"
      />
    </div>
  {/if}
</div>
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
  laeuftSeit={data.laeuftSeit}
  knopf="Speichern"
  action="?/speichern"
  abbrechen="/inhalte/hinweise"
/>

<style>
  .titelzeile {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
  }
  .abstand {
    margin-bottom: var(--space-4);
  }
</style>
