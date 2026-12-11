<script lang="ts">
  // Web address at the foot of „Fokus“ and „Monatsspielplan“, optionally with a QR code
  // (from 0.45.0). Dark modules on white with quiet zone, so it scans on any ground.
  import { kurzeAdresse, qrPfad } from '../../lib/qr.ts';

  let { adresse, qr, klein = false }: { adresse: string; qr: boolean; klein?: boolean } = $props();
  const code = $derived(qr ? qrPfad(adresse) : null);
  /** Small form (foot of the „Monatsspielplan“): without „https://“ and „www.“. */
  const text = $derived(klein ? kurzeAdresse(adresse) : adresse);
</script>

<div class="web" class:klein>
  {#if code}
    <svg
      class="qr"
      viewBox={`0 0 ${code.groesse} ${code.groesse}`}
      shape-rendering="crispEdges"
      aria-hidden="true"
      data-testid="qr"
    >
      <rect width={code.groesse} height={code.groesse} fill="#fff" />
      <path d={code.d} fill="#000" />
    </svg>
  {/if}
  <p class="fuss" data-testid="fuss">{text}</p>
</div>

<style>
  .web {
    display: flex;
    align-items: center;
    gap: calc(20 * var(--px));
    align-self: flex-end;
    margin-left: auto;
  }
  .qr {
    /* in the foot zone no taller than the bar (--qr-max) */
    width: min(calc(120 * var(--px)), var(--qr-max, 100cqh));
    height: min(calc(120 * var(--px)), var(--qr-max, 100cqh));
    flex-shrink: 0;
  }
  .fuss {
    margin: 0;
    font-size: calc(30 * var(--px));
    line-height: 1.2;
    text-transform: uppercase;
  }
  /* Small: one line, normal case, grey; the code about two lines high, right of it. */
  .klein {
    flex-direction: row;
    gap: calc(16 * var(--px));
  }
  .klein .fuss {
    order: 1;
    font-size: calc(26 * var(--px));
    text-transform: none;
    white-space: nowrap;
    color: var(--ink-secondary);
  }
  .klein .qr {
    order: 2;
    width: min(calc(72 * var(--px)), var(--qr-max, 100cqh));
    height: min(calc(72 * var(--px)), var(--qr-max, 100cqh));
  }
</style>
