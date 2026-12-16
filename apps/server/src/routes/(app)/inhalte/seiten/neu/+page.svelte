<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import SeiteEditor from '#lib/components/SeiteEditor.svelte';
  import { untrack } from 'svelte';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  const start = untrack(() =>
    form && 'werte' in form && form.werte
      ? (form.werte as typeof data.start & { zonen: Record<string, unknown>[] })
      : data.start,
  );
</script>

<svelte:head>
  <title>Neue Seite – Seiten – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Inhalte', href: '/inhalte' },
    { text: 'Seiten', href: '/inhalte/seiten' },
    { text: 'Neue Seite' },
  ]}
/>
<div class="mit-hilfe">
  <h1>Neue Seite</h1>
  <Hilfe thema="seiten.uebersicht" name="Neue Seite" />
</div>

<SeiteEditor
  daten={data.daten}
  {start}
  action="?/anlegen"
  knopf="Seite anlegen"
  abbrechen={{ href: '/inhalte/seiten', text: 'Abbrechen' }}
  bereich={data.bereiche[0]!.id}
  bereiche={data.bereiche}
  feld={form && 'feld' in form ? form.feld : null}
  fehler={form && 'fehler' in form ? form.fehler : null}
/>

<style>
  h1 {
    margin-bottom: var(--space-4);
  }
</style>
