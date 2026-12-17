<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import HinweisVorlageFormular from '#lib/components/HinweisVorlageFormular.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();
  const allgemein = $derived(form && !form.feld ? form.fehler : null);
</script>

<svelte:head>
  <title>{data.vorlage.titel} – Textvorlagen – Hinweise – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Inhalte', href: '/inhalte' },
    { text: 'Hinweise', href: '/inhalte/hinweise' },
    { text: 'Textvorlagen', href: '/inhalte/hinweise/vorlagen' },
    { text: data.vorlage.titel },
  ]}
/>
<div class="mit-hilfe">
  <h1>Textvorlage bearbeiten</h1>
  <Hilfe thema="hinweise.vorlagen" name="Textvorlage" />
</div>
{#if allgemein}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{allgemein}</span></div>
{/if}
<section class="karte">
  <HinweisVorlageFormular
    werte={form?.werte ?? data.werte}
    feld={form?.feld ?? null}
    fehler={form?.fehler ?? null}
    bereiche={[{ id: data.vorlage.bereich_id, name: data.vorlage.bereich }]}
    symbole={data.symbole}
    titelMax={data.titelMax}
    textMax={data.textMax}
    knopf="Speichern"
    abbrechen="/inhalte/hinweise/vorlagen"
  />
</section>

<style>
  .abstand {
    margin-bottom: var(--space-4);
  }
</style>
