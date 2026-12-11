<script lang="ts">
  import { enhance } from '$app/forms';
  import { toast } from '#lib/toast.svelte.ts';
  import LayoutWahl from './LayoutWahl.svelte';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });

  const g = $derived(data.gewaehlt);
  const anzahl = (n: number, eins: string, viele: string) =>
    `${n.toLocaleString('de-DE')} ${n === 1 ? eins : viele}`;
  /** Reload the preview after saving. */
  const stand = $derived(form && 'stand' in form ? form.stand : 0);
</script>

<svelte:head>
  <title>Layouts – Bildschirme – Infobildschirme</title>
</svelte:head>

<h1>Layouts &amp; Zonen</h1>
<p class="einleitung">
  Aufteilung des Bildschirms je Gruppe – gilt für Quer- und Hochformat. Notfall und Abschaltzeit
  liegen immer über allen Zonen.
</p>

{#if !g}
  <div class="sg-notice sg-notice--info"><span>Noch keine Gruppen. Lege zuerst eine an.</span></div>
{:else}
  <nav class="filter" aria-label="Gruppe wählen">
    {#each data.gruppen as x (x.id)}
      <a
        class="sg-pill"
        href={`/bildschirme/layouts?gruppe=${x.id}`}
        aria-current={x.id === g.id ? 'true' : undefined}
        data-sveltekit-replacestate
      >
        {x.name}{data.gruppen.some((y) => y.bereich !== x.bereich) ? ` (${x.bereich})` : ''}
      </a>
    {/each}
  </nav>

  {#if form && 'fehler' in form && form.fehler}
    <div class="sg-notice sg-notice--error abstand" role="alert"><span>{form.fehler}</span></div>
  {/if}

  <div class="raster">
    {#key g.id}
      <form
        method="POST"
        action={`?gruppe=${g.id}&/speichern`}
        use:enhance={() =>
          ({ update }) =>
            update({ reset: false })}
        class="spalte"
      >
        <input type="hidden" name="gruppe" value={g.id} />
        <section class="karte" aria-labelledby="layout-titel">
          <h2 id="layout-titel">Layout für „{g.name}“</h2>
          <p class="sg-meta">
            Gilt für {anzahl(g.quer + g.hoch, 'Bildschirm', 'Bildschirme')} der Gruppe ({g.quer.toLocaleString(
              'de-DE',
            )} quer, {g.hoch.toLocaleString('de-DE')} hoch).
          </p>
          <LayoutWahl
            layouts={data.layouts}
            seiten={data.seiten}
            fuesse={data.fuesse}
            start={{ layout: g.layout, seite: g.seite, fuss: g.fuss }}
          />
        </section>
        <div class="knoepfe">
          <button class="sg-btn sg-btn--primary">Speichern</button>
        </div>
      </form>
    {/key}

    <section class="karte spalte" aria-labelledby="vorschau-titel">
      <h2 id="vorschau-titel">Vorschau</h2>
      <p class="sg-meta">
        Die echte Player-Oberfläche mit dem gespeicherten Layout und den Inhalten der Gruppe. Zeigt
        ein Player etwas anderes, hat er noch eine ältere Version (Layouts ab 0.47.0).
      </p>
      {#if data.vorschau}
        <div class="vorschauen">
          {#key `${g.id}|${stand}`}
            <figure>
              <div class="vorschau vorschau--quer">
                <iframe
                  title={`Vorschau von „${g.name}“ im Querformat`}
                  src={`/vorschau/player/${g.id}/quer/index.html`}
                  tabindex="-1"
                ></iframe>
              </div>
              <figcaption class="sg-meta">Querformat</figcaption>
            </figure>
            <figure>
              <div class="vorschau vorschau--hoch">
                <iframe
                  title={`Vorschau von „${g.name}“ im Hochformat`}
                  src={`/vorschau/player/${g.id}/hoch/index.html`}
                  tabindex="-1"
                ></iframe>
              </div>
              <figcaption class="sg-meta">Hochformat</figcaption>
            </figure>
          {/key}
        </div>
      {:else}
        <p class="sg-meta">Die Vorschau ist auf diesem Server nicht eingerichtet.</p>
      {/if}
    </section>
  </div>
{/if}

<style>
  .filter {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-bottom: var(--space-4);
  }
  .filter a {
    text-decoration: none;
  }
  .filter a[aria-current='true'] {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--ink-inverse);
  }
  .abstand {
    margin-bottom: var(--space-4);
  }
  .raster {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4);
    align-items: flex-start;
  }
  .spalte {
    flex: 1 1 28rem;
    min-width: 0;
  }
  .knoepfe {
    margin-top: var(--space-4);
  }
  .vorschauen {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4);
    align-items: flex-end;
  }
  figure {
    margin: 0;
  }
  /* The UI renders at the screen's size and is scaled down (1920 × 1080 or 1080 × 1920). */
  .vorschau {
    position: relative;
    overflow: hidden;
    background: var(--preview-ground);
    border-radius: var(--radius-md);
    margin-bottom: var(--space-2);
  }
  .vorschau iframe {
    position: absolute;
    top: 0;
    left: 0;
    border: 0;
    transform-origin: 0 0;
  }
  .vorschau--quer {
    width: 384px;
    height: 216px;
  }
  .vorschau--quer iframe {
    width: 1920px;
    height: 1080px;
    transform: scale(0.2);
  }
  .vorschau--hoch {
    width: 162px;
    height: 288px;
  }
  .vorschau--hoch iframe {
    width: 1080px;
    height: 1920px;
    transform: scale(0.15);
  }
  @media (max-width: 560px) {
    .vorschau--quer {
      width: 288px;
      height: 162px;
    }
    .vorschau--quer iframe {
      transform: scale(0.15);
    }
  }
</style>
