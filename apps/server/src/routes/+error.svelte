<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import { page } from '$app/state';

  const titel = $derived(
    page.status === 403
      ? 'Kein Zugriff'
      : page.status === 404
        ? 'Seite nicht gefunden'
        : page.status === 401
          ? 'Bitte anmelden'
          : 'Etwas ist schiefgegangen',
  );
  // Never show raw exception texts: only messages set by the app (error(…)) for 4xx.
  const text = $derived(
    page.status < 500 && page.error?.message
      ? page.error.message
      : 'Versuche es bitte noch einmal. Wenn der Fehler bleibt, wende dich an die IT.',
  );
</script>

<svelte:head>
  <title>{titel} – Infobildschirme</title>
</svelte:head>

<main class="fehler" id="inhalt">
  <h1>{titel}</h1>
  <p>{text}</p>
  <p>
    <a class="sg-btn sg-btn--secondary" href="/"><Icon fuer="Zur Übersicht" /> Zur Übersicht</a>
  </p>
</main>

<style>
  .fehler {
    max-width: 640px;
    margin: 0 auto;
    padding: var(--space-8) var(--space-5);
  }
  p {
    color: var(--ink-secondary);
  }
</style>
