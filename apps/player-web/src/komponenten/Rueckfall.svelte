<script lang="ts">
  // Fallback (spec 9.2, step 7): logo, clock, date. Shown whenever there is nothing to
  // play, so the screen is never black outside the shutdown time.
  import { datumLang, uhrzeit } from '../lib/wiedergabe.ts';
  import Zeichen from './Zeichen.svelte';

  let { jetzt, zeitzone, logo }: { jetzt: Date; zeitzone: string; logo: string | null } = $props();
</script>

<main class="rueckfall" data-testid="rueckfall">
  <Zeichen quelle={logo} />
  <p class="uhr"><time datetime={jetzt.toISOString()}>{uhrzeit(jetzt, zeitzone)}</time></p>
  <p class="datum">{datumLang(jetzt, zeitzone)}</p>
</main>

<style>
  .rueckfall {
    position: absolute;
    inset: 0;
    padding: var(--size-safe);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: calc(40 * var(--px));
    background: var(--screen-ground);
    color: var(--screen-ink);
    text-align: center;
  }
  p {
    margin: 0;
  }
  .uhr {
    font-family: var(--type-screen-title-family);
    font-weight: var(--type-screen-title-weight);
    font-size: calc(160 * var(--px));
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }
  .datum {
    font-family: var(--type-screen-subtitle-family);
    font-weight: var(--type-screen-subtitle-weight);
    font-size: calc(44 * var(--px));
    line-height: 1.1;
  }
</style>
