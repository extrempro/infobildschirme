<script lang="ts">
  // Days of a standard entry (spec 9.1): daily, Mon–Fri, Sat–Sun or single days.
  // Sends tage_wahl and, for single days, tag=1…7.
  let {
    id,
    wert = 'taeglich',
    tage = [],
  }: { id: string; wert?: string; tage?: number[] } = $props();
  // svelte-ignore state_referenced_locally
  let wahl = $state(wert);
  const NAMEN = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  const VORGABEN = [
    ['taeglich', 'Täglich'],
    ['mofr', 'Mo–Fr'],
    ['saso', 'Sa–So'],
    ['einzeln', 'Einzelne Tage'],
  ] as const;
</script>

<fieldset class="tage">
  <legend class="sg-field__label">Tage</legend>
  <div class="reihe">
    {#each VORGABEN as [w, text] (w)}
      <label class="haken">
        <input type="radio" name="tage_wahl" value={w} bind:group={wahl} />
        {text}
      </label>
    {/each}
  </div>
  {#if wahl === 'einzeln'}
    <div class="reihe" role="group" aria-label="Einzelne Tage">
      {#each NAMEN as name, i (name)}
        <label class="haken">
          <input
            type="checkbox"
            name="tag"
            value={i + 1}
            checked={tage.includes(i + 1)}
            id={`${id}-tag-${i + 1}`}
          />
          {name}
        </label>
      {/each}
    </div>
  {/if}
</fieldset>

<style>
  .tage {
    border: 0;
    margin: 0;
    padding: 0;
    flex-basis: 100%;
  }
  .reihe {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-4);
  }
  .haken {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--size-touch);
  }
  .haken input {
    width: 20px;
    height: 20px;
    accent-color: var(--accent);
  }
</style>
