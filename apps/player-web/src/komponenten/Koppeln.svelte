<script lang="ts">
  // Not paired yet (spec 6.1): the code the IT enters in the admin UI.
  import { codeGruppen } from '../lib/wiedergabe.ts';
  import Zeichen from './Zeichen.svelte';

  let { code }: { code: string | undefined } = $props();
</script>

<main class="koppeln" data-testid="koppeln">
  <Zeichen eigenes={false} />
  {#if code}
    <h1>Diesen Bildschirm koppeln</h1>
    <p class="code" data-testid="code">{codeGruppen(code)}</p>
    <p class="hinweis">In der Verwaltung unter „Bildschirme → Koppeln“ eingeben.</p>
  {:else}
    <h1>Verbindung zum Server wird aufgebaut …</h1>
    <p class="hinweis">Sobald der Server erreichbar ist, erscheint hier ein Code.</p>
  {/if}
</main>

<style>
  .koppeln {
    position: absolute;
    inset: 0;
    padding: var(--size-safe);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: calc(36 * var(--px));
    background: var(--screen-ground);
    color: var(--screen-ink);
    text-align: center;
  }
  h1,
  p {
    margin: 0;
  }
  h1 {
    font-family: var(--type-screen-subtitle-family);
    font-weight: var(--type-screen-subtitle-weight);
    font-size: calc(56 * var(--px));
    line-height: 1.1;
  }
  .code {
    font-family: var(--font-mono);
    font-size: calc(190 * var(--px));
    line-height: 1;
    letter-spacing: 0.06em;
    color: var(--screen-accent);
  }
  .hinweis {
    font-size: calc(34 * var(--px));
    line-height: 1.3;
  }
</style>
