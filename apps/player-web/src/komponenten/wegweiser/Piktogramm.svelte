<script lang="ts">
  // Self-drawn pictograms of the wayfinding view (simple line drawings, no external
  // icon set). Off: faded and struck through, so the state never depends on colour only.
  import type { Symbol } from '@infobildschirme/manifest';

  let { art, an }: { art: Symbol; an: boolean } = $props();

  const NAME: Record<Symbol, string> = {
    garderobe: 'Garderobe',
    gastronomie: 'Gastronomie',
    bar: 'Bar',
    information: 'Information',
    wc: 'WC',
    aufzug: 'Aufzug',
  };
</script>

<span
  class="symbol"
  class:aus={!an}
  role="img"
  aria-label={`${NAME[art]}${an ? '' : ' (geschlossen)'}`}
  data-testid={`wegweiser-${art}`}
  data-an={an}
>
  <svg viewBox="0 0 100 100" aria-hidden="true">
    <rect class="grund" x="2" y="2" width="96" height="96" rx="14" />
    <g class="linie">
      {#if art === 'garderobe'}
        <path d="M50 30 a7 7 0 1 1 7 7 c-4 0 -7 3 -7 6 v3 L18 68 h64 L50 46" />
      {:else if art === 'gastronomie'}
        <path d="M34 20 v24 M26 20 v16 a8 8 0 0 0 16 0 v-16 M34 44 v36" />
        <path d="M66 80 v-60 c-9 6 -12 18 -12 30 h12" />
      {:else if art === 'bar'}
        <path d="M24 22 h52 L50 52 Z M50 52 v24 M36 78 h28" />
      {:else if art === 'information'}
        <circle cx="50" cy="50" r="32" />
        <path d="M50 44 v22" />
        <circle class="punkt" cx="50" cy="33" r="3.5" />
      {:else if art === 'wc'}
        <circle class="punkt" cx="32" cy="24" r="6" />
        <path d="M24 36 h16 v20 h-3 v24 h-10 v-24 h-3 Z" />
        <circle class="punkt" cx="68" cy="24" r="6" />
        <path d="M62 36 h12 l8 26 h-8 v18 h-12 v-18 h-8 Z" />
        <path d="M50 20 v62" />
      {:else if art === 'aufzug'}
        <rect x="24" y="16" width="52" height="68" rx="4" />
        <path class="voll" d="M50 26 l9 12 h-18 Z M50 74 l9 -12 h-18 Z" />
        <path d="M50 44 v12" />
      {/if}
    </g>
    {#if !an}<line class="strich" x1="10" y1="90" x2="90" y2="10" />{/if}
  </svg>
</span>

<style>
  .symbol {
    display: inline-flex;
    width: var(--symbol-groesse);
    height: var(--symbol-groesse);
    flex: none;
  }
  svg {
    width: 100%;
    height: 100%;
  }
  .grund {
    fill: var(--screen-ink);
  }
  .linie {
    fill: none;
    stroke: var(--screen-ground);
    stroke-width: 6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .punkt,
  .voll {
    fill: var(--screen-ground);
    stroke: none;
  }
  .aus .grund {
    opacity: 0.35;
  }
  .strich {
    stroke: var(--screen-emergency);
    stroke-width: 9;
    stroke-linecap: round;
  }
</style>
