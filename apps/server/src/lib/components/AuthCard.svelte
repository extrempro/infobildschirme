<script lang="ts">
  import type { Snippet } from 'svelte';

  // Simple centred card for the steps after the login page (second factor, invitation).
  let { title, children }: { title: string; children: Snippet } = $props();
</script>

<div class="seite">
  <main class="auth-karte">
    <p class="marke">
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <rect x="2" y="3" width="20" height="14" rx="2" /><path d="M8 21h8M12 17v4" />
      </svg>
      Infobildschirme
    </p>
    <h1>{title}</h1>
    {@render children()}
  </main>
</div>

<style>
  .seite {
    min-height: 100vh;
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding: var(--space-8) var(--space-4);
  }
  .auth-karte {
    width: 100%;
    max-width: 460px;
    background: var(--surface-card);
    border-radius: var(--radius-xl);
    padding: var(--space-6) var(--space-5);
    box-shadow: var(--shadow-float);
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }
  .marke {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin: 0;
    font-family: var(--font-display);
    font-weight: 700;
  }
  h1 {
    margin: 0;
    font-family: var(--type-section-title-family);
    font-size: var(--type-section-title-size);
    line-height: var(--type-section-title-line);
    font-weight: var(--type-section-title-weight);
  }
  .auth-karte :global(.sg-field) {
    max-width: none;
  }
  .auth-karte :global(p) {
    margin: 0;
  }
</style>
