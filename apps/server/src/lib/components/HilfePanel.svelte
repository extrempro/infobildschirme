<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import HandbuchText from '#lib/components/HandbuchText.svelte';
  import { afterNavigate } from '$app/navigation';
  import { hilfe } from '#lib/hilfe.svelte.ts';
  import { tick } from 'svelte';
  import type { Block } from '#lib/handbuch/text.ts';

  // Side panel with one handbook topic (spec 15.5). Not modal: the page stays usable,
  // unsaved input is kept. Esc and „Schließen“ close it, the focus goes back to the „i“.
  interface Daten {
    id: string;
    titel: string;
    kurz: string;
    kapitel: string;
    bloecke: Block[];
    seite: { href: string; text: string } | null;
  }
  let daten = $state<Daten | null>(null);
  let fehler = $state(false);
  let titel: HTMLElement | undefined = $state();

  $effect(() => {
    const id = hilfe.thema;
    daten = null;
    fehler = false;
    if (!id) return;
    let aktiv = true;
    fetch(`/handbuch/${encodeURIComponent(id)}/daten`)
      .then((r) => (r.ok ? (r.json() as Promise<Daten>) : Promise.reject(new Error())))
      .then(async (d) => {
        if (!aktiv) return;
        daten = d;
        await tick();
        titel?.focus();
      })
      .catch(() => {
        if (aktiv) fehler = true;
      });
    return () => {
      aktiv = false;
    };
  });

  afterNavigate(() => {
    hilfe.thema = null;
  });

  function taste(e: KeyboardEvent) {
    if (e.key === 'Escape' && hilfe.thema) {
      e.preventDefault();
      hilfe.schliessen();
    }
  }
</script>

<svelte:window onkeydown={taste} />

{#if hilfe.thema}
  <aside id="hilfe-panel" class="panel" aria-labelledby="hilfe-titel" data-testid="hilfe-panel">
    <div class="kopf">
      <span class="marke">Hilfe{daten ? ` · ${daten.kapitel}` : ''}</span>
      <button
        type="button"
        class="sg-btn sg-btn--ghost sg-btn--symbol"
        aria-label="Hilfe schließen"
        data-tip="Schließen"
        onclick={() => hilfe.schliessen()}
      >
        <Icon fuer="Schließen" />
      </button>
    </div>
    {#if daten}
      <h2 id="hilfe-titel" tabindex="-1" bind:this={titel}>{daten.titel}</h2>
      <p class="kurz">{daten.kurz}</p>
      <HandbuchText bloecke={daten.bloecke} />
      <div class="fuss">
        <a class="sg-link--mehr" href={`/handbuch/${daten.id}`}>Im Handbuch weiterlesen</a>
      </div>
    {:else if fehler}
      <h2 id="hilfe-titel">Hilfe</h2>
      <p role="alert">Die Hilfe ließ sich nicht laden. Versuche es noch einmal.</p>
    {:else}
      <h2 id="hilfe-titel" class="vh">Hilfe</h2>
      <p role="status">Wird geladen …</p>
    {/if}
  </aside>
{/if}

<style>
  .panel {
    position: fixed;
    top: 0;
    right: 0;
    bottom: 0;
    z-index: 40;
    width: min(26rem, 100vw);
    box-sizing: border-box;
    overflow-y: auto;
    background: var(--surface-card);
    box-shadow: var(--shadow-menu);
    padding: var(--space-6);
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .kopf {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .marke {
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--ink-muted);
  }
  h2 {
    margin: 0;
  }
  h2:focus {
    outline: none;
  }
  h2:focus-visible {
    outline: var(--size-focus) solid var(--accent);
    outline-offset: 2px;
  }
  .kurz {
    margin: 0;
    font-weight: 600;
  }
  .fuss {
    margin-top: auto;
    padding-top: var(--space-3);
    border-top: 1px solid var(--line);
  }
  @media (prefers-reduced-motion: no-preference) {
    .panel {
      animation: rein 160ms ease-out;
    }
    @keyframes rein {
      from {
        transform: translateX(1rem);
        opacity: 0;
      }
    }
  }
</style>
