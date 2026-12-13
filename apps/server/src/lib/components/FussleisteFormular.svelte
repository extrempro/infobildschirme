<script lang="ts">
  // Form of a foot strip (from 0.88.0): name and the three places left to right. Plain fields
  // (no bind), so the values after saving come from the server.
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';

  let {
    werte,
    inhalte,
    feld,
    fehler,
    bereiche = [],
    knopf,
    abbrechen,
    action,
  }: {
    werte: { name: string; plaetze: string[]; bereich?: string };
    /** Choices per place: value and text. */
    inhalte: { wert: string; text: string }[];
    feld: string | null;
    fehler: string | null;
    /** Areas to choose from (new strips, more than one area). */
    bereiche?: { id: string; name: string }[];
    knopf: string;
    abbrechen: string;
    /** Named action of the page (the detail page has several); default action without. */
    action?: string;
  } = $props();

  const PLATZ = ['Links', 'Mitte', 'Rechts'] as const;
</script>

<form
  method="POST"
  {action}
  class="karte formular"
  use:enhance={() =>
    ({ update }) =>
      update({ reset: false })}
  novalidate
>
  <div class="sg-field" class:sg-field--error={feld === 'name'}>
    <label class="sg-field__label" for="name">Name</label>
    <input
      class="sg-field__input"
      id="name"
      name="name"
      required
      maxlength="80"
      value={werte.name}
      aria-invalid={feld === 'name' ? 'true' : undefined}
      aria-describedby={feld === 'name' ? 'name-fehler' : undefined}
    />
    {#if feld === 'name'}<span class="sg-field__hint" id="name-fehler">{fehler}</span>{/if}
  </div>
  {#if bereiche.length > 1}
    <div class="sg-field" class:sg-field--error={feld === 'bereich'}>
      <label class="sg-field__label" for="bereich">Bereich</label>
      <select class="sg-field__input" id="bereich" name="bereich" value={werte.bereich}>
        {#each bereiche as b (b.id)}<option value={b.id}>{b.name}</option>{/each}
      </select>
    </div>
  {:else if bereiche.length === 1}
    <input type="hidden" name="bereich" value={bereiche[0]!.id} />
  {/if}
  <fieldset class="plaetze">
    <legend class="sg-field__label">Plätze von links nach rechts</legend>
    <div class="drei">
      {#each PLATZ as name, i (name)}
        <div class="sg-field" class:sg-field--error={feld === `platz${i}`}>
          <label class="sg-field__label" for={`platz${i}`}>{name}</label>
          <select
            class="sg-field__input"
            id={`platz${i}`}
            name={`platz${i}`}
            value={werte.plaetze[i]}
            aria-invalid={feld === `platz${i}` ? 'true' : undefined}
            aria-describedby={feld === `platz${i}` ? `platz${i}-fehler` : undefined}
          >
            {#each inhalte as x (x.wert)}<option value={x.wert}>{x.text}</option>{/each}
          </select>
          {#if feld === `platz${i}`}
            <span class="sg-field__hint" id={`platz${i}-fehler`}>{fehler}</span>
          {/if}
        </div>
      {/each}
    </div>
    <p class="sg-meta hinweis">
      Jeder Inhalt höchstens einmal. Die nächste Vorstellung ist nie leer: Ist heute nichts mehr,
      steht die nächste kommende da; zeigt die Folie dieselbe Produktion, die nächste andere.
    </p>
  </fieldset>
  <div class="knoepfe">
    <button class="sg-btn sg-btn--primary"><Icon fuer={knopf} />{knopf}</button>
    <a class="sg-btn sg-btn--ghost" href={abbrechen} data-verwerfen>
      <Icon fuer="Abbrechen" />Abbrechen
    </a>
  </div>
</form>

<style>
  .formular {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    max-width: 52rem;
  }
  .plaetze {
    border: 0;
    margin: 0;
    padding: 0;
    min-width: 0;
  }
  .plaetze legend {
    margin-bottom: var(--space-2);
  }
  .drei {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-3);
  }
  @media (max-width: 640px) {
    .drei {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  .hinweis {
    margin: var(--space-2) 0 0;
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
