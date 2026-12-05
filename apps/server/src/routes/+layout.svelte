<script lang="ts">
  import '../app.css';
  import type { Snippet } from 'svelte';

  let { children }: { children: Snippet } = $props();
</script>

<a class="skip" href="#inhalt">Zum Inhalt springen</a>
<header class="top">
  <span class="brand">Infobildschirme</span>
</header>
<main id="inhalt" tabindex="-1">
  {@render children()}
</main>

<style>
  .skip {
    position: absolute;
    left: var(--space-3);
    top: calc(-1 * var(--size-touch) * 2);
    min-height: var(--size-touch);
    display: inline-flex;
    align-items: center;
    padding: 0 var(--space-4);
    border-radius: var(--radius-pill);
    background: var(--surface-card);
    color: var(--ink);
    box-shadow: var(--shadow-float);
  }
  .skip:focus {
    top: var(--space-3);
  }
  .top {
    display: flex;
    align-items: center;
    min-height: calc(var(--size-touch) + 2 * var(--space-3));
    padding: var(--space-3) var(--space-5);
  }
  .brand {
    font-family: var(--type-card-title-family);
    font-size: var(--type-card-title-size);
    line-height: var(--type-card-title-line);
    font-weight: var(--type-card-title-weight);
  }
  main {
    max-width: 1200px;
    margin: 0 auto;
    padding: var(--space-4) var(--space-5) var(--space-6);
  }
  main:focus {
    outline: none;
  }
</style>
