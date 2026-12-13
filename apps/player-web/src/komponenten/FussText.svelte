<script lang="ts">
  // One text of the foot strip (from 0.89.0): symbol and text on one line, never wrapped. Too
  // long: smaller in three steps; still too long: it runs once where the strip allows it
  // (3 s still, to the end, 3 s still, fade back – in step with the clock), otherwise „…“ as
  // an emergency brake (the editor does not let such texts be saved).
  import {
    FUSS_SCHRIFT,
    LAUF_HALTEN_S,
    LAUF_PX_S,
    type FussFormat,
    type FussText,
  } from '@infobildschirme/manifest';
  import { tick } from 'svelte';
  import Piktogramm from './wegweiser/Piktogramm.svelte';

  let {
    text,
    format,
    lauftext,
    wichtig,
    seit_s,
  }: {
    text: FussText;
    format: FussFormat;
    lauftext: boolean;
    wichtig: boolean;
    /** Seconds since the text came: where a running text stands. */
    seit_s: number;
  } = $props();

  let box = $state<HTMLElement>();
  let zeile = $state<HTMLElement>();
  let stufe = $state(0);
  let modus = $state<'passt' | 'lauf' | 'knapp'>('passt');
  const px = $derived(FUSS_SCHRIFT[format][stufe]!);

  async function messen() {
    if (!box || !zeile) return;
    for (let s = 0; s < 3; s++) {
      stufe = s;
      modus = 'passt';
      await tick();
      if (zeile.scrollWidth <= box.clientWidth + 1) return;
    }
    modus = lauftext && !wichtig && zeile.scrollWidth <= 2 * box.clientWidth ? 'lauf' : 'knapp';
  }

  $effect(() => {
    void [text.text, text.symbol, format, lauftext, wichtig];
    void messen();
    void document.fonts?.ready.then(() => messen());
  });

  // the run: positions are worked out from the clock, so all screens move together
  $effect(() => {
    if (modus !== 'lauf' || !box || !zeile) return;
    const designPx = Math.min(innerWidth, innerHeight) / 1080;
    const weg = zeile.scrollWidth - box.clientWidth;
    const lauf = weg / (LAUF_PX_S * designPx);
    const gesamt = (LAUF_HALTEN_S * 2 + lauf + 0.5) * 1000;
    const a = zeile.animate(
      [
        { transform: 'translateX(0)', opacity: 1, offset: 0 },
        { transform: 'translateX(0)', opacity: 1, offset: (LAUF_HALTEN_S * 1000) / gesamt },
        {
          transform: `translateX(${-weg}px)`,
          opacity: 1,
          offset: ((LAUF_HALTEN_S + lauf) * 1000) / gesamt,
        },
        {
          transform: `translateX(${-weg}px)`,
          opacity: 1,
          offset: ((LAUF_HALTEN_S * 2 + lauf) * 1000) / gesamt,
        },
        { transform: `translateX(${-weg}px)`, opacity: 0, offset: 1 },
      ],
      { duration: gesamt, delay: -Math.min(seit_s * 1000, gesamt), fill: 'both', easing: 'linear' },
    );
    return () => a.cancel();
  });
</script>

<span
  class="box"
  class:wichtig
  bind:this={box}
  data-testid="fussleiste-text"
  data-stufe={stufe + 1}
  data-modus={modus}
  style:font-size={`calc(${px} * var(--px))`}
>
  <span class="zeile" class:knapp={modus === 'knapp'} bind:this={zeile}>
    {#if text.symbol}
      <span class="symbol"><Piktogramm art={text.symbol} testid="fussleiste-symbol" /></span>
    {/if}
    <span class="wort">{text.text}</span>
  </span>
</span>

<style>
  .box {
    display: flex;
    align-items: center;
    min-width: 0;
    max-width: 100%;
    overflow: hidden;
    font-weight: 600;
    line-height: 1.2;
  }
  .wichtig {
    font-weight: 700;
  }
  .zeile {
    display: inline-flex;
    align-items: center;
    gap: 0.4em;
    white-space: nowrap;
    min-width: max-content;
  }
  .zeile.knapp {
    min-width: 0;
    max-width: 100%;
  }
  .knapp .wort {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .symbol {
    display: inline-flex;
    --symbol-groesse: 1.25em;
    --symbol-farbe: var(--screen-accent);
  }
  .wichtig .symbol {
    --symbol-farbe: var(--screen-ground);
    padding: 0.1em;
    border: 0.08em solid var(--screen-ground);
    border-radius: 50%;
    --symbol-groesse: 1.05em;
  }
</style>
