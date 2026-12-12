<script lang="ts">
  // Venues to tick (from 0.73.0): which performances count for an entry „Bei Vorstellung“ or
  // the shutdown time, or which dates a template slide shows. Native check boxes in a fieldset.
  let {
    id,
    name,
    legende,
    orte,
    gewaehlt = [],
    hinweis,
    fehler = null,
  }: {
    id: string;
    name: string;
    legende: string;
    orte: readonly string[];
    gewaehlt?: readonly string[];
    hinweis: string;
    fehler?: string | null;
  } = $props();
</script>

<fieldset
  class="orte"
  class:fehler={!!fehler}
  aria-describedby={fehler ? `${id}-fehler` : `${id}-hinweis`}
>
  <legend class="sg-field__label">{legende}</legend>
  {#if orte.length === 0}
    <p class="sg-meta">Noch keine Spielstätten aus dem Spielplan bekannt.</p>
  {:else}
    <div class="reihe">
      {#each orte as o, i (o)}
        <label class="haken">
          <input
            type="checkbox"
            {name}
            value={o}
            checked={gewaehlt.includes(o)}
            id={`${id}-${i}`}
          />
          {o}
        </label>
      {/each}
    </div>
  {/if}
  <p class="sg-meta" id={`${id}-hinweis`}>{hinweis}</p>
  {#if fehler}<p class="fehlertext" id={`${id}-fehler`}>{fehler}</p>{/if}
</fieldset>

<style>
  .orte {
    border: 0;
    margin: 0;
    padding: 0;
    flex-basis: 100%;
  }
  .reihe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-4);
  }
  .haken {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--size-touch);
  }
  .haken input {
    width: 20px;
    height: 20px;
    accent-color: var(--accent);
  }
  .fehlertext {
    margin: var(--space-1) 0 0;
    color: var(--danger-ink);
    font-weight: 600;
  }
  .sg-meta {
    margin: var(--space-1) 0 0;
  }
</style>
