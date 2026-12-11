<script lang="ts">
  // Logo of the fallback screen and the foot zone: the one from the Verwaltung or the device
  // (see logoQuelle) when there is one, otherwise a neutral mark. A real logo never lives in
  // the repository.
  let { quelle }: { quelle: string | null } = $props();
  let defekt = $state<string | null>(null);
</script>

{#if quelle && defekt !== quelle}
  <img
    class="logo"
    src={quelle}
    alt=""
    onerror={() => (defekt = quelle)}
    data-testid="logo-eigenes"
  />
{:else}
  <svg class="logo" viewBox="0 0 120 120" aria-hidden="true" data-testid="logo-platzhalter">
    <rect class="rahmen" x="10" y="22" width="100" height="62" rx="8" />
    <rect class="flaeche" x="24" y="36" width="42" height="34" rx="4" />
    <rect class="linie" x="74" y="38" width="22" height="6" rx="3" />
    <rect class="linie" x="74" y="50" width="22" height="6" rx="3" />
    <rect class="linie" x="74" y="62" width="14" height="6" rx="3" />
    <rect class="linie" x="46" y="92" width="28" height="6" rx="3" />
  </svg>
{/if}

<style>
  .logo {
    display: block;
    height: calc(200 * var(--px));
    max-width: 60%;
    object-fit: contain;
  }
  .rahmen {
    fill: none;
    stroke: var(--screen-ink);
    stroke-width: 6;
  }
  .flaeche {
    fill: var(--screen-accent);
  }
  .linie {
    fill: var(--screen-ink);
  }
</style>
