<script lang="ts">
  // Hint after a new release (from 0.83.0): SvelteKit asks the server every minute for its
  // version (`version.pollInterval`). Never reloads on its own – open forms would lose their
  // input; „Neu laden“ goes through the browser's leave check if something is unsaved. The
  // next click on a link loads the page in full anyway (SvelteKit does that once updated).
  import { updated } from '$app/state';
  import Icon from '#lib/components/Icon.svelte';

  let geschlossen = $state(false);
</script>

{#if updated.current && !geschlossen}
  <div class="neue-version" role="status" data-testid="neue-version">
    <div class="sg-toast">
      <span>Eine neue Version ist eingespielt.</span>
      <button type="button" class="sg-btn sg-btn--ghost" onclick={() => location.reload()}>
        <Icon fuer="Neu laden" />Neu laden
      </button>
      <button
        type="button"
        class="sg-toast__close"
        aria-label="Hinweis schließen"
        onclick={() => (geschlossen = true)}
      >
        <Icon fuer="Schließen" />
      </button>
    </div>
  </div>
{/if}

<style>
  .neue-version {
    position: fixed;
    left: 50%;
    bottom: calc(var(--space-5) + var(--space-16));
    transform: translateX(-50%);
    z-index: 50;
    max-width: calc(100vw - 2 * var(--space-4));
  }
</style>
