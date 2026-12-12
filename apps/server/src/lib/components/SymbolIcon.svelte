<script lang="ts">
  // Small line pictogram of a wayfinding symbol for the administration (same motifs as on
  // the screens). Off: faded and struck through. Decorative: the name stands next to it.
  let { art, aus = false }: { art: string; aus?: boolean } = $props();
</script>

<svg class="icon" class:aus viewBox="0 0 24 24" aria-hidden="true">
  {#if art === 'garderobe'}
    <path
      d="M12 9.5a2.2 2.2 0 1 1 2.2-2.2c0 1.1-.9 1.5-1.6 2l-.6.5v1.4M12 11.2 3.2 17.6c-.6.5-.3 1.4.5 1.4h16.6c.8 0 1.1-.9.5-1.4L12 11.2"
    />
  {:else if art === 'gastronomie'}
    <path d="M6 3v6a2 2 0 0 0 2 2v10M10 3v6a2 2 0 0 1-2 2M8 3v5M16 21V3c2.2 1.2 3 4 3 7v3h-3" />
  {:else if art === 'bar'}
    <path
      d="M7.5 3h9l.6 4.2A5.2 5.2 0 0 1 12 13a5.2 5.2 0 0 1-5.1-5.8L7.5 3ZM7 8h10M12 13v7M8.5 20.5h7"
    />
  {:else if art === 'information'}
    <circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.5" />
  {:else if art === 'wc'}
    <path
      d="M7 5.5a1.5 1.5 0 1 0 0-.01M5 9h4v5M5 9v5M6 14v6M8 14v6M12 3v18M17 5.5a1.5 1.5 0 1 0 0-.01M15.5 9h3l2 7h-7l2-7ZM16 16v4M18 16v4"
    />
  {:else if art === 'aufzug'}
    <rect x="5" y="3" width="14" height="18" rx="1.5" /><path d="M12 6l2.5 3h-5ZM12 18l2.5-3h-5Z" />
  {/if}
  {#if aus}<line class="strich" x1="3" y1="21" x2="21" y2="3" />{/if}
</svg>

<style>
  .icon {
    width: 22px;
    height: 22px;
    flex: none;
    fill: none;
    stroke: var(--ink);
    stroke-width: 1.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .icon.aus {
    stroke: var(--ink-muted);
  }
  .strich {
    stroke: var(--danger);
    stroke-width: 1.6;
  }
</style>
