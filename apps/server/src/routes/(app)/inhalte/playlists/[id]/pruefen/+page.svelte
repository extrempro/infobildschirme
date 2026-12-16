<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Format from '#lib/components/Format.svelte';
  import Geraet from '#lib/components/Geraet.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { afterNavigate } from '$app/navigation';
  import Assistent from '#lib/components/Assistent.svelte';
  import { dauerText, eintragText } from '#lib/inhalte-text.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();
  const p = $derived(data.playlist);
  afterNavigate(() => {
    const n = data.zugewiesen;
    if (n > 0) toast.show(n === 1 ? '1 Gruppe zugewiesen.' : `${n} Gruppen zugewiesen.`);
  });
</script>

<svelte:head>
  <title>Prüfen – {p.name} – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Inhalte', href: '/inhalte' },
    { text: 'Playlists', href: '/inhalte/playlists' },
    { text: p.name, href: `/inhalte/playlists/${p.id}` },
    { text: 'Prüfen' },
  ]}
/>
<div class="mit-hilfe">
  <h1>{p.name}: prüfen</h1>
  <Hilfe thema="tutorial.redaktion-pruefen" name="Prüfung der Playlist" />
</div>
<Assistent schritt={4} playlistId={p.id} />

<section class="karte" aria-labelledby="zusammenfassung-titel">
  <h2 id="zusammenfassung-titel">Zusammenfassung</h2>
  <dl class="daten">
    <dt>Playlist</dt>
    <dd>{p.name} ({p.kuerzel})</dd>
    <dt>Ausrichtung</dt>
    <dd><Format art={p.ausrichtung} /></dd>
    <dt>Folien</dt>
    <dd>{p.folien === 1 ? '1 Folie' : `${p.folien} Folien`} · {dauerText(p.dauer_ms)}</dd>
    <dt>Zeitplan</dt>
    <dd>
      {#if p.eintraege.length === 0}
        Entwurf (keiner Gruppe zugewiesen)
      {:else}
        <ul class="liste">
          {#each p.eintraege as e (e.id)}<li>{e.gruppe}: {eintragText(e)}</li>{/each}
        </ul>
      {/if}
    </dd>
  </dl>
</section>

<section class="karte" aria-labelledby="hinweise-titel">
  <h2 id="hinweise-titel">Hinweise</h2>
  {#if data.hinweise.length === 0}
    <div class="sg-notice sg-notice--ok"><span>Alles klar: keine Hinweise.</span></div>
  {:else}
    <ul class="hinweise">
      {#each data.hinweise as h, i (i)}
        <li class={`sg-notice ${h.schwere === 'warnung' ? 'sg-notice--warn' : 'sg-notice--info'}`}>
          <span><strong>{h.schwere === 'warnung' ? 'Achtung:' : 'Hinweis:'}</strong> {h.text}</span>
        </li>
      {/each}
    </ul>
  {/if}
</section>

{#if data.formate.length > 0}
  <section class="karte" aria-labelledby="vorschau-titel">
    <h2 id="vorschau-titel">Vorschau</h2>
    <p class="sg-meta">Die echte Player-Oberfläche spielt die Playlist in Schleife.</p>
    <div class="vorschauen">
      {#each data.formate as f (f)}
        <figure>
          <Geraet passend>
            <div class={`vorschau vorschau--${f}`}>
              <iframe
                title={`Vorschau ${f === 'quer' ? 'Querformat' : 'Hochformat'}: ${p.name}`}
                src={`/vorschau/playlist/${p.id}/${f}/index.html`}
                tabindex="-1"
              ></iframe>
            </div>
          </Geraet>
          <figcaption class="sg-meta">{f === 'quer' ? 'Querformat' : 'Hochformat'}</figcaption>
        </figure>
      {/each}
    </div>
  </section>
{/if}

<div class="knoepfe">
  <a class="sg-btn sg-btn--primary" href="/inhalte/playlists"><Icon fuer="Fertig" /> Fertig</a>
  <a class="sg-btn sg-btn--secondary" href={`/inhalte/playlists/${p.id}`}>
    <Icon fuer="Folien bearbeiten" /> Folien bearbeiten
  </a>
</div>

<style>
  .daten {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: var(--space-2) var(--space-4);
    margin: 0;
  }
  .daten dt {
    color: var(--ink-muted);
  }
  .daten dd {
    margin: 0;
  }
  .liste {
    margin: 0;
    padding-left: var(--space-4);
  }
  .hinweise {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: var(--space-2);
  }
  .vorschauen {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4);
    align-items: flex-start;
  }
  figure {
    margin: 0;
  }
  .vorschau {
    position: relative;
    overflow: hidden;
    background: var(--preview-ground);
    border-radius: var(--radius-md);
  }
  .vorschau iframe {
    position: absolute;
    top: 0;
    left: 0;
    border: 0;
    transform-origin: 0 0;
  }
  .vorschau--quer {
    width: 480px;
    height: 270px;
  }
  .vorschau--quer iframe {
    width: 1920px;
    height: 1080px;
    transform: scale(0.25);
  }
  .vorschau--hoch {
    width: 216px;
    height: 384px;
  }
  .vorschau--hoch iframe {
    width: 1080px;
    height: 1920px;
    transform: scale(0.2);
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
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-top: var(--space-4);
  }
</style>
