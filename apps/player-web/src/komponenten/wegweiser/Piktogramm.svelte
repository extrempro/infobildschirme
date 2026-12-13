<script lang="ts">
  // Self-drawn line pictograms of the wayfinding view (from 0.58.0 in the style of the house
  // signs: black lines on white, no background). Off: faded and struck through, so the state
  // never depends on colour only. From 0.89.0 also the symbols of foot texts (colour from
  // --symbol-farbe, test id from `testid`).
  import type { FussSymbol } from '@infobildschirme/manifest';

  let { art, an = true, testid }: { art: FussSymbol; an?: boolean; testid?: string } = $props();

  const NAME: Record<FussSymbol, string> = {
    garderobe: 'Garderobe',
    gastronomie: 'Gastronomie',
    bar: 'Bar',
    information: 'Information',
    wc: 'WC',
    aufzug: 'Aufzug',
    achtung: 'Achtung',
    einlass: 'Einlass',
    beginn: 'Beginn',
    kasse: 'Kasse',
    treppe: 'Treppe',
    barrierefrei: 'Barrierefrei',
    handy: 'Handy aus',
    foto: 'Fotografieren verboten',
  };
</script>

<span
  class="symbol"
  class:aus={!an}
  role="img"
  aria-label={`${NAME[art]}${an ? '' : ' (geschlossen)'}`}
  data-testid={testid ?? `wegweiser-${art}`}
  data-an={an}
>
  <svg viewBox="0 0 100 100" aria-hidden="true">
    <g class="linie">
      {#if art === 'garderobe'}
        <!-- hanger -->
        <path d="M43 24 a7 7 0 1 1 7 7 v8" />
        <path d="M50 39 C30 39 14 52 12 68 q-1 4 3 4 h70 q4 0 3 -4 C86 52 70 39 50 39 Z" />
      {:else if art === 'gastronomie'}
        <!-- fork and knife -->
        <path d="M28 16 v26 q0 8 8 8 h0 q8 0 8 -8 v-26 M36 16 v70" />
        <path d="M68 86 v-70 q-12 4 -12 30 v12 h12" />
      {:else if art === 'bar'}
        <!-- wine glass -->
        <path d="M37 14 h26 q5 14 4 24 q-2 16 -17 16 q-15 0 -17 -16 q-1 -10 4 -24 Z" />
        <path d="M33 36 h34 M50 54 v28 M37 84 h26" />
      {:else if art === 'information'}
        <circle cx="50" cy="50" r="36" />
        <path d="M50 46 v24" />
        <circle class="punkt" cx="50" cy="33" r="4" />
      {:else if art === 'wc'}
        <circle class="punkt" cx="31" cy="22" r="6" />
        <path d="M24 34 h14 v22 M24 34 v22 M27 56 v26 M35 56 v26" />
        <circle class="punkt" cx="69" cy="22" r="6" />
        <path d="M63 34 h12 l7 28 h-26 Z M65 62 v20 M73 62 v20" />
        <path d="M50 14 v72" />
      {:else if art === 'aufzug'}
        <rect x="22" y="12" width="56" height="76" rx="4" />
        <path class="punkt" d="M50 24 l10 13 h-20 Z M50 76 l10 -13 h-20 Z" />
      {:else if art === 'achtung'}
        <path d="M50 14 L88 82 H12 Z" />
        <path d="M50 38 v22" />
        <circle class="punkt" cx="50" cy="71" r="4" />
      {:else if art === 'einlass'}
        <!-- door with an arrow going in -->
        <path d="M44 14 h36 v72 h-36 Z" />
        <circle class="punkt" cx="70" cy="52" r="3.5" />
        <path d="M10 50 h40 M38 38 l12 12 l-12 12" />
      {:else if art === 'beginn'}
        <circle cx="50" cy="50" r="36" />
        <path d="M50 26 v24 l16 10" />
      {:else if art === 'kasse'}
        <!-- ticket -->
        <path d="M14 30 h72 v12 a8 8 0 0 0 0 16 v12 h-72 v-12 a8 8 0 0 0 0 -16 Z" />
        <path d="M62 32 v6 M62 46 v8 M62 62 v6" />
      {:else if art === 'treppe'}
        <path d="M12 84 h20 v-16 h18 v-16 h18 v-16 h20 v-20" />
      {:else if art === 'barrierefrei'}
        <circle class="punkt" cx="46" cy="18" r="7" />
        <path d="M46 30 v24 h22 l8 20 h8" />
        <path d="M46 42 h18" />
        <path d="M32 50 a22 22 0 1 0 30 30" />
      {:else if art === 'handy'}
        <rect x="32" y="12" width="36" height="76" rx="6" />
        <path d="M44 21 h12" />
        <circle class="punkt" cx="50" cy="78" r="3.5" />
        <path d="M14 86 L86 14" />
      {:else if art === 'foto'}
        <path d="M14 34 h18 l6 -10 h24 l6 10 h18 v44 h-72 Z" />
        <circle cx="50" cy="56" r="13" />
        <path d="M12 88 L88 12" />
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
  .linie {
    fill: none;
    stroke: var(--symbol-farbe, var(--screen-ink));
    stroke-width: 5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .punkt {
    fill: var(--symbol-farbe, var(--screen-ink));
    stroke: none;
  }
  .aus .linie {
    opacity: 0.3;
  }
  .strich {
    stroke: var(--screen-emergency);
    stroke-width: 7;
    stroke-linecap: round;
  }
</style>
