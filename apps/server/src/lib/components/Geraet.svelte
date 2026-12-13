<script lang="ts">
  // Display frame around a screen preview (from 0.80.0, variant A of the mockup): dark bezel
  // like a real display, a small status light below the picture. The light only repeats the
  // status that is written next to the preview (never colour alone).
  import type { Snippet } from 'svelte';

  let {
    hoch = false,
    meldet = null,
    gross = false,
    passend = false,
    children,
  }: {
    hoch?: boolean;
    /** Player reports (green light), does not (red) or unknown (no light). */
    meldet?: boolean | null;
    /** Wider bezel for the large view. */
    gross?: boolean;
    /** As wide as the content (previews with a fixed size, from 0.82.0). */
    passend?: boolean;
    children: Snippet;
  } = $props();
</script>

<span class="geraet" class:hoch class:gross class:passend data-testid="geraet">
  {@render children()}
  {#if meldet !== null}
    <span class="licht" class:an={meldet} aria-hidden="true"></span>
  {/if}
</span>

<style>
  .geraet {
    --rand: var(--space-2);
    position: relative;
    display: block;
    width: 100%;
    border-radius: var(--radius-sm);
    box-shadow:
      0 0 0 var(--rand) var(--ink),
      var(--shadow-float);
  }
  .geraet.gross {
    --rand: var(--space-3);
  }
  .geraet.hoch {
    width: auto;
    height: 100%;
    aspect-ratio: 9 / 16;
  }
  .geraet.passend {
    width: fit-content;
    margin: var(--rand);
  }
  .geraet > :global(*:not(.licht)) {
    border-radius: var(--radius-sm);
  }
  .licht {
    position: absolute;
    left: 50%;
    bottom: calc(-1 * var(--rand) + 2px);
    width: 4px;
    height: 4px;
    margin-left: -2px;
    border-radius: 50%;
    background: var(--danger);
    pointer-events: none;
  }
  .licht.an {
    background: var(--success);
  }
</style>
