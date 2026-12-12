<script lang="ts">
  import { stil } from '#lib/lage.ts';
  // One day as a bar (spec 9.1): what actually plays, coloured by the deciding level.
  // Pieces from an entry being added or changed are dashed (from 0.64.0). Decorative: the
  // caller gives the same content as text for screen readers.
  type Stueck = {
    von: number;
    bis: number;
    vonZeit: string;
    bisZeit: string;
    ebene: string;
    text: string;
    entwurf?: boolean;
  };
  let {
    balken,
    laenge,
    jetzt = null,
    hoch = 32,
  }: { balken: Stueck[]; laenge: number; jetzt?: number | null; hoch?: number } = $props();
  const lage = (von: number, bis: number, h: number) => ({
    left: `${(von / laenge) * 100}%`,
    width: `${((bis - von) / laenge) * 100}%`,
    'line-height': `${h}px`,
  });
</script>

<div class="balken" use:stil={{ height: `${hoch}px` }} aria-hidden="true">
  {#each balken as s (s.von)}
    <span
      class={`stueck ebene-${s.ebene}`}
      class:entwurf={s.entwurf}
      use:stil={lage(s.von, s.bis, hoch)}
      title={`${s.vonZeit}–${s.bisZeit} ${s.text}`}
    >
      {(s.bis - s.von) / laenge >= 0.1 ? s.text : ''}
    </span>
  {/each}
  {#if jetzt !== null}
    <span class="jetzt" use:stil={{ left: `${(jetzt / laenge) * 100}%` }}></span>
  {/if}
</div>

<style>
  .balken {
    position: relative;
    border-radius: var(--radius-sm);
    background: var(--surface-subtle);
    overflow: hidden;
  }
  .stueck {
    position: absolute;
    top: 0;
    bottom: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    padding: 0 var(--space-1);
    font-size: var(--type-meta-size);
    font-weight: 600;
    border-right: 2px solid var(--surface-card);
    box-sizing: border-box;
  }
  .entwurf {
    outline: 2px dashed var(--accent);
    outline-offset: -2px;
    background: var(--accent-soft);
    color: var(--accent-strong);
    z-index: 1;
  }
  .jetzt {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 2px;
    background: var(--danger);
    z-index: 2;
  }
  .ebene-fest {
    background: var(--accent-soft);
    color: var(--accent-strong);
  }
  .ebene-spielplan {
    background: var(--success-soft);
    color: var(--success);
  }
  .ebene-sonder {
    background: var(--kind-image-soft);
    color: var(--kind-image);
  }
  .ebene-ausnahme {
    background: var(--warning-soft);
    color: var(--warning);
  }
  .ebene-abschaltzeit {
    background: repeating-linear-gradient(
      135deg,
      var(--line-control) 0 4px,
      var(--surface-subtle) 4px 8px
    );
    color: var(--ink-secondary);
  }
  .ebene-rueckfall {
    background: var(--surface-card);
    color: var(--ink-muted);
    box-shadow: inset 0 0 0 1px var(--line-field);
  }
  .ebene-notfall {
    background: var(--danger);
    color: var(--ink-inverse);
  }
</style>
