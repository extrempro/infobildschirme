<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import { page } from '$app/state';
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import Umzug from '#lib/components/Umzug.svelte';
  import SeiteEditor from '#lib/components/SeiteEditor.svelte';
  import { toast } from '#lib/toast.svelte.ts';
  import { untrack } from 'svelte';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  // After a failed save the values sent, else the stored page.
  const start = untrack(() =>
    form && 'werte' in form && form.werte
      ? (form.werte as {
          name: string;
          raster: string;
          dauer_s: string;
          zonen: Record<string, unknown>[];
        })
      : {
          name: data.seite.name,
          raster: data.seite.raster,
          dauer_s: String(data.seite.dauer_s),
          zonen: data.seite.zonen as Record<string, unknown>[],
        },
  );
  $effect(() => {
    if (page.url.searchParams.has('neu')) toast.show('Seite angelegt.');
  });
</script>

<svelte:head>
  <title>{data.seite.name} – Seiten – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Inhalte', href: '/inhalte' },
    { text: 'Seiten', href: '/inhalte/seiten' },
    { text: data.seite.name },
  ]}
/>
<div class="kopf">
  <div class="mit-hilfe">
    <h1>{data.seite.name}</h1>
    <Hilfe thema="seiten.uebersicht" name="Seite" />
  </div>
  <p class="sg-meta">
    {data.seite.kuerzel} · {data.seite.bereich}
    {#if data.seite.playlists.length === 0}
      · In keiner Playlist
    {:else}
      · In {data.seite.playlists.map((p) => `„${p.name}“`).join(', ')}
    {/if}
  </p>
</div>

{#key data.seite.id}
  <SeiteEditor
    daten={data.daten}
    {start}
    action="?/speichern"
    knopf="Speichern"
    abbrechen={{ href: `/inhalte/seiten/${data.seite.id}`, text: 'Verwerfen' }}
    bereich={data.seite.bereich_id}
    feld={form && 'feld' in form ? form.feld : null}
    fehler={form && 'fehler' in form ? form.fehler : null}
    gespeichert={form && 'toast' in form ? form.toast : null}
  >
    {#snippet info()}
      {#if data.seite.playlists.length > 0}
        <p class="sg-meta info">Änderungen wirken nach dem Speichern in allen Playlists.</p>
      {/if}
    {/snippet}
    {#snippet seitlich()}
      <section class="karte" aria-labelledby="pruefung-titel">
        <h2 id="pruefung-titel">Prüfung</h2>
        {#if data.hinweise.length === 0}
          <p class="ok">
            <span class="sg-chip sg-chip--ok">OK</span> Alle Medien haben passende Fassungen.
          </p>
        {:else}
          <ul class="hinweise" data-testid="seite-hinweise">
            {#each data.hinweise as h (h)}<li>
                <span class="sg-chip sg-chip--warn">Fassung</span>
                {h}
              </li>{/each}
          </ul>
        {/if}
      </section>
      {#if data.seite.playlists.length === 0}
        <section class="karte" aria-labelledby="loeschen-titel">
          <h2 id="loeschen-titel">Seite löschen</h2>
          <Bestaetigen
            knopf="Löschen"
            titel={`„${data.seite.name}“ löschen?`}
            text="Die Seite wird endgültig gelöscht."
            bestaetigen="Löschen"
            action="?/loeschen"
          />
        </section>
      {/if}
      {#if data.umzug}
        <Umzug daten={data.umzug} name={data.seite.name} art="die Seite" {form} />
      {/if}
    {/snippet}
  </SeiteEditor>
{/key}

<style>
  .kopf {
    margin-bottom: var(--space-4);
  }
  .kopf p {
    margin: var(--space-1) 0 0;
  }
  .info {
    margin: 0;
  }
  .karte {
    background: var(--surface-card);
    border: 1px solid var(--line-card);
    box-shadow: var(--shadow-card);
    border-radius: var(--radius-xl);
    padding: var(--space-5);
  }
  h2 {
    margin: 0 0 var(--space-3);
    font-family: var(--type-card-title-family);
    font-size: var(--type-card-title-size);
    line-height: var(--type-card-title-line);
    font-weight: var(--type-card-title-weight);
  }
  .hinweise {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--space-2);
  }
  .ok {
    margin: 0;
    display: flex;
    gap: var(--space-2);
    align-items: center;
  }
</style>
