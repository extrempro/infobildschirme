<script lang="ts">
  // Command „Identifizieren“ (spec 6.3): name of the screen, large, above everything.
  let { kuerzel, name }: { kuerzel: string | null; name: string | null } = $props();
</script>

<div class="identifizieren" data-testid="identifizieren">
  <p class="kuerzel">{kuerzel ?? 'Bildschirm'}</p>
  {#if name}<p class="name">{name}</p>{/if}
</div>

<style>
  .identifizieren {
    position: absolute;
    inset: 0;
    z-index: 10;
    padding: var(--size-safe);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: calc(32 * var(--px));
    background: var(--screen-accent);
    color: var(--ink-inverse);
    text-align: center;
  }
  p {
    margin: 0;
  }
  .kuerzel {
    font-family: var(--type-screen-title-family);
    font-weight: var(--type-screen-title-weight);
    font-size: calc(260 * var(--px));
    line-height: 1;
  }
  .name {
    font-family: var(--type-screen-subtitle-family);
    font-weight: var(--type-screen-subtitle-weight);
    font-size: calc(92 * var(--px));
    line-height: 1.1;
    overflow-wrap: anywhere;
  }
</style>
