<script lang="ts">
  // Ring that fills until the next change (decision 12/2026: the only motion besides the
  // change). Used for the pages of „Monatsspielplan“ and, from 0.133.8, for Zabbix slides.
  let {
    dauer_ms,
    vergangen_ms = 0,
    testid = 'folien-uhr',
    gross = false,
  }: { dauer_ms: number; vergangen_ms?: number; testid?: string; gross?: boolean } = $props();
</script>

<svg class="uhr" class:gross viewBox="0 0 40 40" aria-hidden="true" data-testid={testid}>
  <circle class="spur" cx="20" cy="20" r="16" />
  <circle
    class="lauf"
    cx="20"
    cy="20"
    r="16"
    pathLength="100"
    style:animation-duration={`${dauer_ms}ms`}
    style:animation-delay={`${-Math.max(0, Math.min(vergangen_ms, dauer_ms))}ms`}
  />
</svg>

<style>
  .uhr {
    width: calc(32 * var(--px));
    height: calc(32 * var(--px));
    transform: rotate(-90deg);
    flex: none;
  }
  /* alone in a corner (Zabbix) instead of next to a page number */
  .uhr.gross {
    width: calc(44 * var(--px));
    height: calc(44 * var(--px));
  }
  .uhr circle {
    fill: none;
    stroke-width: 6;
  }
  .spur {
    stroke: var(--surface-subtle);
  }
  .lauf {
    stroke: var(--screen-accent);
    stroke-dasharray: 100;
    stroke-dashoffset: 100;
    animation-name: fuellen;
    animation-timing-function: linear;
    animation-fill-mode: forwards;
  }
  @keyframes fuellen {
    to {
      stroke-dashoffset: 0;
    }
  }
</style>
