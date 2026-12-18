<script lang="ts">
  // Form of a note template: title, text, symbol (spec 7.4). Plain fields; after saving the
  // page goes back to the list.
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';

  let {
    werte,
    feld,
    fehler,
    bereiche,
    symbole,
    titelMax,
    textMax,
    knopf,
    action = undefined,
    abbrechen,
  }: {
    werte: { titel: string; text: string; symbol: string; bereich: string };
    feld: string | null;
    fehler: string | null;
    /** Areas to choose from; one = hidden field. */
    bereiche: { id: string; name: string }[];
    symbole: Record<string, string>;
    titelMax: number;
    textMax: number;
    knopf: string;
    action?: string;
    /** Link or button to cancel. */
    abbrechen: string | (() => void);
  } = $props();
  const fehlerVon = (f: string) => (feld === f ? fehler : null);
</script>

<form method="POST" {action} class="formular" use:enhance novalidate>
  {#if bereiche.length === 1}
    <input type="hidden" name="bereich" value={bereiche[0]!.id} />
  {:else}
    <div class="sg-field" class:sg-field--error={feld === 'bereich'}>
      <label class="sg-field__label" for="v-bereich">Bereich</label>
      <select
        class="sg-field__input"
        id="v-bereich"
        name="bereich"
        aria-invalid={feld === 'bereich' ? 'true' : undefined}
      >
        {#each bereiche as b (b.id)}
          <option value={b.id} selected={werte.bereich === b.id}>{b.name}</option>
        {/each}
      </select>
      {#if fehlerVon('bereich')}<span class="sg-field__hint">{fehler}</span>{/if}
    </div>
  {/if}
  <div class="sg-field" class:sg-field--error={feld === 'titel'}>
    <label class="sg-field__label" for="v-titel">Titel</label>
    <input
      class="sg-field__input"
      id="v-titel"
      name="titel"
      required
      maxlength={titelMax}
      value={werte.titel}
      aria-invalid={feld === 'titel' ? 'true' : undefined}
      aria-describedby="v-titel-hinweis"
    />
    <span class="sg-field__hint" id="v-titel-hinweis">
      {fehlerVon('titel') ?? `Höchstens ${titelMax} Zeichen, z. B. „Garderobe geschlossen“.`}
    </span>
  </div>
  <div class="sg-field" class:sg-field--error={feld === 'text'}>
    <label class="sg-field__label" for="v-text">Text (freiwillig)</label>
    <textarea
      class="sg-field__input"
      id="v-text"
      name="text"
      rows="3"
      maxlength={textMax}
      aria-invalid={feld === 'text' ? 'true' : undefined}
      aria-describedby="v-text-hinweis">{werte.text}</textarea
    >
    <span class="sg-field__hint" id="v-text-hinweis">
      {fehlerVon('text') ?? `Höchstens ${textMax} Zeichen.`}
    </span>
  </div>
  <fieldset class="symbole">
    <legend class="sg-field__label">Symbol</legend>
    <label class="haken">
      <input type="radio" name="symbol" value="" checked={!werte.symbol} />
      Kein Symbol
    </label>
    {#each Object.entries(symbole) as [wert, name] (wert)}
      <label class="haken">
        <input type="radio" name="symbol" value={wert} checked={werte.symbol === wert} />
        {name}
      </label>
    {/each}
    {#if fehlerVon('symbol')}<p class="fehlertext">{fehler}</p>{/if}
  </fieldset>
  <div class="knoepfe">
    <button
      class={`sg-btn ${knopf.startsWith('Speichern') ? 'sg-btn--confirm' : 'sg-btn--primary'}`}
    >
      <Icon fuer={knopf} />{knopf}
    </button>
    {#if typeof abbrechen === 'string'}
      <a class="sg-btn sg-btn--ghost" href={abbrechen} data-verwerfen>
        <Icon fuer="Abbrechen" />Abbrechen
      </a>
    {:else}
      <button type="button" class="sg-btn sg-btn--ghost" onclick={abbrechen}>
        <Icon fuer="Abbrechen" />Abbrechen
      </button>
    {/if}
  </div>
</form>

<style>
  .formular {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    max-width: 40rem;
  }
  .symbole {
    border: 0;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-4);
  }
  .symbole legend {
    margin-bottom: var(--space-2);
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
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .fehlertext {
    flex-basis: 100%;
    margin: 0;
    color: var(--danger-ink);
    font-weight: 600;
  }
</style>
