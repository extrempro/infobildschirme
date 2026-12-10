<script lang="ts">
  // Pairing again (spec 6.1): the gateway refused the certificate. The last content keeps
  // playing; the code shows small inside the safe margin until the IT confirms.
  import { codeGruppen } from '../lib/wiedergabe.ts';

  let { code }: { code: string } = $props();
</script>

<p class="neu-koppeln" data-testid="neu-koppeln">
  Kopplung nötig · Code <span class="code">{codeGruppen(code)}</span>
</p>

<style>
  .neu-koppeln {
    position: absolute;
    left: var(--size-safe);
    bottom: var(--size-safe);
    z-index: 5;
    margin: 0;
    padding: calc(8 * var(--px)) calc(16 * var(--px));
    font-size: calc(30 * var(--px));
    line-height: 1.2;
    color: var(--ink-inverse);
    background: var(--ink);
  }
  .code {
    font-variant-numeric: tabular-nums;
    letter-spacing: 0.08em;
  }
</style>
