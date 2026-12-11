<script lang="ts">
  // Web address at the foot of „Fokus“ and „Monatsspielplan“, optionally with a QR code
  // (from 0.45.0). Dark modules on white with quiet zone, so it scans on any ground.
  import { qrPfad } from '../../lib/qr.ts';

  let { adresse, qr }: { adresse: string; qr: boolean } = $props();
  const code = $derived(qr ? qrPfad(adresse) : null);
</script>

<div class="web">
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
  <p class="fuss" data-testid="fuss">{adresse}</p>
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
</style>
