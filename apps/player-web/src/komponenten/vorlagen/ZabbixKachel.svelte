<script lang="ts">
  // One tile of the Zabbix slides (WLAN, Netzwerk; 0.129.0): title, big value, a line below.
  // State as sign and words, colour only in addition – the same colours on every slide:
  // ok green, hinweis orange (--screen-important), problem red (--danger), unbekannt grey.
  import type { WlanZustand } from '../../lib/zabbix.ts';

  let {
    titel,
    wert,
    unter = '',
    zustand,
    eng = false,
    testid,
  }: {
    titel: string;
    wert: string;
    unter?: string;
    zustand: WlanZustand;
    /** Four tiles in a row: a smaller value. */
    eng?: boolean;
    testid: string;
  } = $props();

  const zeichen = $derived(zustand === 'ok' ? '✓' : zustand === 'unbekannt' ? '?' : '!');
</script>

<section class={`kachel z--${zustand}`} class:eng data-testid={testid}>
  <h3>{titel}</h3>
  <p class="gross">{wert}</p>
  {#if unter}
    <p class="unter">
      {#if zustand !== 'ok'}<span class="zeichen" aria-hidden="true">{zeichen}</span>{/if}{unter}
    </p>
  {/if}
</section>

<style>
  .kachel {
    --farbe: var(--ink-muted);
    border-top: calc(8 * var(--px)) solid var(--ink-muted);
    padding-top: calc(14 * var(--px));
    min-width: 0;
  }
  .z--ok {
    --farbe: var(--success);
  }
  .z--hinweis {
    --farbe: var(--screen-important);
  }
  .z--problem {
    --farbe: var(--danger);
  }
  .kachel:not(.z--ok) {
    border-top-color: var(--farbe);
  }
  h3,
  p {
    margin: 0;
  }
  h3,
  .unter {
    font-size: max(calc(30 * var(--px)), min(calc(34 * var(--px)), 2.4cqw));
  }
  h3 {
    color: var(--ink-muted);
    font-weight: 400;
  }
  .gross {
    font-size: max(calc(56 * var(--px)), min(calc(80 * var(--px)), 4.8cqw));
    font-weight: 700;
    line-height: 1.15;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .eng .gross {
    font-size: max(calc(48 * var(--px)), min(calc(68 * var(--px)), 4.2cqw));
  }
  .unter {
    color: var(--ink-muted);
    display: flex;
    gap: calc(10 * var(--px));
    align-items: baseline;
    overflow-wrap: anywhere;
  }
  .kachel:not(.z--ok) .unter {
    color: var(--farbe);
    font-weight: 700;
  }
  .zeichen {
    display: inline-grid;
    place-items: center;
    flex: none;
    width: 1.2em;
    height: 1.2em;
    border-radius: 50%;
    background: var(--farbe);
    color: var(--ink-inverse);
    font-size: 0.8em;
  }
</style>
