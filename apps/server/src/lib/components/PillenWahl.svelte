<script lang="ts">
  // Short multiple choice as pills (from 0.77.0), e.g. divisions: native check boxes, so
  // keyboard, screen readers and the form work without script; ticked = dark pill.
  let {
    name,
    legende,
    werte,
    gewaehlt = [],
    hinweis,
  }: {
    name: string;
    legende: string;
    werte: readonly string[];
    gewaehlt?: readonly string[];
    hinweis: string;
  } = $props();
  const id = $props.id();
  const alle = $derived([...new Set([...werte, ...gewaehlt])]);
</script>

<fieldset class="pillen" aria-describedby={`${id}-hinweis`}>
  <legend>{legende}</legend>
  <span class="sg-meta" id={`${id}-hinweis`}>{hinweis}</span>
  <div class="reihe">
    {#each alle as w (w)}
      <label class="pille">
        <input type="checkbox" {name} value={w} checked={gewaehlt.includes(w)} />
        {w}
      </label>
    {/each}
  </div>
</fieldset>

<style>
  .pillen {
    border: 0;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--space-2);
  }
  legend {
    padding: 0;
    font-weight: 600;
    font-size: 1rem;
  }
  .reihe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .pille {
    position: relative;
    display: inline-flex;
    align-items: center;
    min-height: var(--size-touch);
    padding: 0 var(--space-4);
    border-radius: var(--radius-pill);
    border: 1px solid var(--line-control);
    background: var(--surface-card);
    color: var(--ink-secondary);
    font-weight: 500;
    cursor: pointer;
  }
  .pille input {
    position: absolute;
    inset: 0;
    margin: 0;
    opacity: 0;
    cursor: pointer;
  }
  .pille:has(input:checked) {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--ink-inverse);
  }
  .pille:has(input:checked)::before {
    content: '✓';
    margin-right: var(--space-1);
  }
  .pille:has(input:focus-visible) {
    outline: var(--size-focus) solid var(--accent);
    outline-offset: 2px;
  }
</style>
