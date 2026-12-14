<script lang="ts">
  // Schematic preview of a note on a screen (spec 7.4): the band above the foot strip over a
  // slide, or the note as a slide of its own. Not the player itself – it shows what the
  // choice means while typing.
  import Geraet from '#lib/components/Geraet.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import SymbolIcon from '#lib/components/SymbolIcon.svelte';

  let {
    titel,
    text,
    symbol,
    art,
    hoch,
  }: { titel: string; text: string; symbol: string; art: string; hoch: boolean } = $props();
  const t = $derived(titel.trim() || 'Titel des Hinweises');
</script>

<Geraet {hoch}>
  <span class="bild" class:hoch data-testid="hinweis-vorschau" data-art={art}>
    {#if art === 'folie'}
      <span class="folie">
        <span class="symbol">
          {#if symbol}<SymbolIcon art={symbol} />{:else}<Icon name="note" />{/if}
        </span>
        <span class="text">
          <b>{t}</b>
          {#if text.trim()}<span>{text}</span>{/if}
        </span>
      </span>
    {:else}
      <span class="inhalt" aria-hidden="true">
        <span class="balken breit"></span>
        <span class="balken"></span>
      </span>
      <span class="band">
        {#if symbol}<span class="symbol"><SymbolIcon art={symbol} /></span>{/if}
        <span class="text">
          <b>{t}</b>
          {#if text.trim()}<span>{text}</span>{/if}
        </span>
      </span>
    {/if}
    <span class="fuss" aria-hidden="true"><span>Logo</span><span>19:04</span></span>
  </span>
</Geraet>

<style>
  .bild {
    position: relative;
    display: flex;
    flex-direction: column;
    width: 100%;
    aspect-ratio: 16 / 9;
    overflow: hidden;
    background: var(--preview-ground);
    color: var(--ink-inverse);
    font-size: 12px;
  }
  .bild.hoch {
    aspect-ratio: 9 / 16;
    width: 11rem;
  }
  .inhalt {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: 8% 6%;
  }
  .balken {
    display: block;
    height: 10px;
    width: 40%;
    border-radius: var(--radius-sm);
    background: var(--ink-muted);
  }
  .balken.breit {
    height: 18px;
    width: 70%;
  }
  .band,
  .folie {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    background: var(--screen-ground);
    color: var(--screen-ink);
  }
  .band {
    padding: var(--space-2) 5%;
    border-top: 3px solid var(--screen-accent);
  }
  .folie {
    flex: 1;
    padding: 6%;
    border-left: 4px solid var(--screen-accent);
  }
  .hoch .folie {
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
  }
  .symbol {
    display: inline-flex;
    flex: none;
    color: var(--screen-accent);
  }
  .band .symbol :global(.icon) {
    width: 22px;
    height: 22px;
  }
  .folie .symbol :global(.icon) {
    width: 40px;
    height: 40px;
  }
  .text {
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .text b {
    font-size: 14px;
    line-height: 1.2;
  }
  .folie .text b {
    font-size: 18px;
  }
  .fuss {
    display: flex;
    justify-content: space-between;
    padding: var(--space-1) 5%;
    background: var(--ink);
    color: var(--ink-inverse);
    font-size: 11px;
  }
</style>
