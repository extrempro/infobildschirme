<script lang="ts">
  // „Hinweise“ of a group on its schedule page (spec 7.4): whether the staff (role „Hinweise
  // schreiben“) may show notes here, and how many run now. Editors may always.
  import Hilfe from '#lib/components/Hilfe.svelte';
  import { behalten } from '#lib/behalten.ts';
  import { enhance } from '$app/forms';

  let {
    erlaubt,
    laufen,
    fehler = null,
  }: { erlaubt: boolean; laufen: number; fehler?: string | null } = $props();
  // svelte-ignore state_referenced_locally
  let an = $state(erlaubt);
  let formular: HTMLFormElement | undefined = $state();
</script>

<section class="karte" aria-labelledby="hinweise-karte-titel">
  <div class="mit-hilfe">
    <h2 id="hinweise-karte-titel">Hinweise</h2>
    <Hilfe thema="zeitplan.hinweise" name="Hinweise" />
  </div>
  <form
    method="POST"
    action="?/hinweise"
    bind:this={formular}
    use:enhance={behalten}
    data-ohne-schutz
  >
    <label class="schalter">
      <input
        type="checkbox"
        name="erlaubt"
        bind:checked={an}
        onchange={() => formular?.requestSubmit()}
      />
      <span>
        <b>Personal darf hier Hinweise zeigen</b>
        <small>
          Für die Rolle „Hinweise schreiben“. Die Redaktion kann hier immer Hinweise zeigen.
        </small>
      </span>
    </label>
    <noscript><button class="sg-btn sg-btn--secondary">Speichern</button></noscript>
  </form>
  {#if fehler}
    <div class="sg-notice sg-notice--error" role="alert"><span>{fehler}</span></div>
  {/if}
  <p class="sg-meta">
    {laufen === 0
      ? 'Gerade läuft hier kein Hinweis.'
      : laufen === 1
        ? 'Gerade läuft hier 1 Hinweis.'
        : `Gerade laufen hier ${laufen} Hinweise.`}
    <a class="sg-link--mehr" href="/inhalte/hinweise">Hinweise ansehen</a>
  </p>
</section>

<style>
  section {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  h2,
  p {
    margin: 0;
  }
  .schalter {
    display: flex;
    align-items: flex-start;
    gap: var(--space-3);
    min-height: var(--size-touch);
  }
  .schalter input {
    flex: none;
    width: 20px;
    height: 20px;
    margin-top: 2px;
    accent-color: var(--accent);
  }
  .schalter span {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }
</style>
