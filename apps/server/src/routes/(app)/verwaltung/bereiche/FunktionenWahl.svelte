<script lang="ts">
  // Functions of an area as check boxes in groups (Verwaltung › Bereiche, from 0.61.0).
  let {
    funktionen,
    gewaehlt,
    warnungen = {},
  }: {
    funktionen: { wert: string; name: string; text: string; gruppe: string }[];
    gewaehlt: string[];
    warnungen?: Record<string, string>;
  } = $props();
  const gruppen = $derived([...new Set(funktionen.map((f) => f.gruppe))]);
</script>

<div class="funktionen">
  <p class="sg-meta">
    Medien und Playlists hat jeder Bereich. Abschalten löscht nichts: Inhalte bleiben gespeichert,
    laufen aber nicht mehr.
  </p>
  {#each gruppen as g (g)}
    <fieldset>
      <legend>{g}</legend>
      {#each funktionen.filter((f) => f.gruppe === g) as f (f.wert)}
        <label class="haken">
          <input
            type="checkbox"
            name="funktion"
            value={f.wert}
            checked={gewaehlt.includes(f.wert)}
            aria-describedby={`hilfe-${f.wert}`}
          />
          <span>
            <strong>{f.name}</strong>
            <span class="sg-meta block" id={`hilfe-${f.wert}`}>
              {f.text}{#if warnungen[f.wert]}&nbsp;· {warnungen[f.wert]}{/if}
            </span>
          </span>
        </label>
      {/each}
    </fieldset>
  {/each}
</div>

<style>
  .funktionen {
    display: grid;
    gap: var(--space-3);
  }
  .funktionen p {
    margin: 0;
  }
  fieldset {
    border: 0;
    border-top: 1px solid var(--line);
    margin: 0;
    padding: var(--space-2) 0 0;
    display: grid;
    gap: var(--space-1);
  }
  legend {
    font-weight: 600;
    padding: 0 var(--space-1) 0 0;
  }
  .haken {
    display: flex;
    gap: var(--space-3);
    align-items: flex-start;
    min-height: 44px;
    padding: var(--space-1) 0;
  }
  .haken input {
    margin-top: 4px;
    width: 20px;
    height: 20px;
    flex: none;
  }
  .block {
    display: block;
  }
</style>
