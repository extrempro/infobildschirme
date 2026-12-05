<svelte:head>
  <title>Übersicht – Infobildschirme</title>
</svelte:head>

<h1>Übersicht</h1>
<section class="notice" aria-labelledby="leer-titel">
  <h2 id="leer-titel">Noch keine Bildschirme</h2>
  <p>Sobald Bildschirme gekoppelt sind, siehst du hier ihren Zustand.</p>
</section>

<style>
  h1 {
    margin: 0 0 var(--space-4);
    font-family: var(--type-page-title-family);
    font-size: var(--type-page-title-size);
    line-height: var(--type-page-title-line);
    font-weight: var(--type-page-title-weight);
  }
  .notice {
    background: var(--surface-card);
    border: 1px solid var(--line);
    border-radius: var(--radius-xl);
    padding: var(--space-5);
  }
  h2 {
    margin: 0 0 var(--space-2);
    font-family: var(--type-card-title-family);
    font-size: var(--type-card-title-size);
    line-height: var(--type-card-title-line);
    font-weight: var(--type-card-title-weight);
  }
  p {
    margin: 0;
    color: var(--ink-secondary);
  }
</style>
