<script lang="ts">
  // Choice of layout, side and foot contents; side and foot follow the chosen layout
  // without saving first (native radios and checkboxes, keyboard as usual).
  import { untrack } from 'svelte';

  interface Option {
    id: string;
    text: string;
  }
  let {
    layouts,
    seiten,
    fuesse,
    start,
  }: {
    layouts: { id: string; name: string; text: string }[];
    seiten: Option[];
    fuesse: Option[];
    start: { layout: string; seite: string; fuss: string[] };
  } = $props();

  let layout = $state(untrack(() => start.layout));
  const mitSeite = (l: string) => l === 'seitenleiste' || l === 'geteilt';
</script>

<fieldset class="wahl">
  <legend class="vh">Layout</legend>
  {#each layouts as l (l.id)}
    <label class="karte-wahl" class:gewaehlt={layout === l.id}>
      <input type="radio" name="layout" value={l.id} bind:group={layout} />
      <span class={`mini mini--${l.id}`} aria-hidden="true">
        <span class="z-haupt"></span>
        {#if mitSeite(l.id)}<span class="z-seite"></span>{/if}
        {#if l.id !== 'vollbild'}<span class="z-fuss"></span>{/if}
      </span>
      <span class="name">{l.name}</span>
      <span class="sg-meta">{l.text}</span>
    </label>
  {/each}
</fieldset>

<div class="zonen">
  <div class="zone">
    <strong>Hauptzone</strong>
    <p class="sg-meta">Die Playlist laut Zeitplan; Vorlagen und Medien passen sich der Zone an.</p>
  </div>
  {#if mitSeite(layout)}
    <fieldset class="zone">
      <legend><strong>Seitenleiste</strong></legend>
      <p class="sg-meta" id="seite-hinweis">Nur Infos, keine Videos.</p>
      {#each seiten as o (o.id)}
        <label class="haken">
          <input
            type="radio"
            name="seite"
            value={o.id}
            checked={start.seite === o.id}
            aria-describedby="seite-hinweis"
          />
          {o.text}
        </label>
      {/each}
    </fieldset>
  {:else}
    <input type="hidden" name="seite" value={start.seite} />
  {/if}
  {#if layout !== 'vollbild'}
    <fieldset class="zone">
      <legend><strong>Fußleiste</strong></legend>
      <p class="sg-meta" id="fuss-hinweis">
        Ohne Laufband: alles steht still und ändert sich nur, wenn es nötig ist.
      </p>
      {#each fuesse as o (o.id)}
        <label class="haken">
          <input
            type="checkbox"
            name="fuss"
            value={o.id}
            checked={start.fuss.includes(o.id)}
            aria-describedby="fuss-hinweis"
          />
          {o.text}
        </label>
      {/each}
    </fieldset>
  {:else}
    {#each start.fuss as f (f)}<input type="hidden" name="fuss" value={f} />{/each}
  {/if}
  <div class="zone">
    <strong>Notfall-Einblendung</strong>
    <p class="sg-meta">Liegt immer über allen Zonen.</p>
  </div>
</div>

<style>
  .wahl {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
    gap: var(--space-3);
    margin: var(--space-4) 0 0;
    padding: 0;
    border: 0;
  }
  .karte-wahl {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    padding: var(--space-3);
    border: 2px solid var(--line-control);
    border-radius: var(--radius-lg);
    cursor: pointer;
  }
  .karte-wahl.gewaehlt {
    border-color: var(--accent);
    background: var(--surface-selected);
  }
  .karte-wahl input {
    width: 20px;
    height: 20px;
    accent-color: var(--accent);
  }
  .name {
    font-weight: var(--type-label-weight);
  }
  /* Small picture of the zones (landscape). */
  .mini {
    display: grid;
    gap: 3px;
    aspect-ratio: 16 / 9;
    padding: 4px;
    border-radius: var(--radius-md);
    background: var(--surface-page);
    grid-template-areas: 'haupt';
  }
  .mini--vollbild_fuss {
    grid-template-areas: 'haupt' 'fuss';
    grid-template-rows: 1fr 14%;
  }
  .mini--seitenleiste {
    grid-template-areas: 'haupt seite' 'fuss fuss';
    grid-template-columns: 1fr 32%;
    grid-template-rows: 1fr 14%;
  }
  .mini--geteilt {
    grid-template-areas: 'haupt seite' 'fuss fuss';
    grid-template-columns: 1fr 1fr;
    grid-template-rows: 1fr 14%;
  }
  .mini span {
    border-radius: 2px;
  }
  .z-haupt {
    grid-area: haupt;
    background: var(--accent);
  }
  .z-seite {
    grid-area: seite;
    background: var(--accent-soft);
    border: 1px solid var(--accent);
  }
  .z-fuss {
    grid-area: fuss;
    background: var(--ink-muted);
  }
  .zonen {
    margin-top: var(--space-4);
  }
  .zone {
    margin: 0;
    padding: var(--space-3) 0;
    border: 0;
    border-top: 1px solid var(--line);
  }
  .zone p {
    margin: 0 0 var(--space-2);
  }
  .zone legend {
    padding: 0;
    float: left;
    width: 100%;
  }
  .haken {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
    clear: both;
  }
  .haken input {
    width: 20px;
    height: 20px;
    accent-color: var(--accent);
  }
</style>
