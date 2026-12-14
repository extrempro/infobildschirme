<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';

  // „Wiedergabe“ of a group on its schedule page (spec 9.1): all the same, or offset – every
  // screen starts at another slide; the order of the screens sets the start slide.
  let {
    wiedergabe,
    fehler = null,
  }: {
    wiedergabe: {
      versetzt: boolean;
      bildschirme: { id: string; kuerzel: string; name: string }[];
    };
    fehler?: string | null;
  } = $props();

  let offen = $state(false);
  // svelte-ignore state_referenced_locally
  let art = $state<'gleich' | 'versetzt'>(wiedergabe.versetzt ? 'versetzt' : 'gleich');
  // svelte-ignore state_referenced_locally
  let reihe = $state([...wiedergabe.bildschirme]);

  function zuruecksetzen() {
    art = wiedergabe.versetzt ? 'versetzt' : 'gleich';
    reihe = [...wiedergabe.bildschirme];
  }
  function schieben(i: number, um: -1 | 1) {
    const j = i + um;
    if (j < 0 || j >= reihe.length) return;
    const neu = [...reihe];
    [neu[i], neu[j]] = [neu[j]!, neu[i]!];
    reihe = neu;
  }
</script>

<section class="karte" aria-labelledby="wiedergabe-titel">
  <div class="mit-hilfe">
    <h2 id="wiedergabe-titel">Wiedergabe</h2>
    <Hilfe thema="zeitplan.wiedergabe" name="Wiedergabe" />
  </div>
  {#if !offen}
    <div class="zusammenfassung">
      <span>
        {#if wiedergabe.versetzt}
          <b>Versetzt</b>
          <small>
            Jeder Bildschirm beginnt an einer anderen Folie:
            {wiedergabe.bildschirme.map((b) => b.kuerzel).join(', ')}.
          </small>
        {:else}
          <b>Alle gleich</b><small>Jeder Bildschirm spielt die Playlist von vorn.</small>
        {/if}
      </span>
      <button
        type="button"
        class="sg-btn sg-btn--secondary"
        aria-label="Wiedergabe ändern"
        onclick={() => {
          zuruecksetzen();
          offen = true;
        }}
      >
        <Icon name="pencil" />Ändern
      </button>
    </div>
  {:else}
    <form
      method="POST"
      action="?/wiedergabe"
      class="formular"
      use:enhance={() =>
        async ({ result, update }) => {
          await update({ reset: false });
          if (result.type === 'success') offen = false;
        }}
      novalidate
    >
      <fieldset class="wahl">
        <legend class="vh">Wie die Bildschirme abspielen</legend>
        <label class="option" class:gewaehlt={art === 'gleich'}>
          <input type="radio" name="art" value="gleich" bind:group={art} />
          <span>
            <b>Alle gleich</b>
            <small>Jeder Bildschirm spielt die Playlist von vorn.</small>
          </span>
        </label>
        <label class="option" class:gewaehlt={art === 'versetzt'}>
          <input type="radio" name="art" value="versetzt" bind:group={art} />
          <span>
            <b>Versetzt</b>
            <small>
              Jeder Bildschirm beginnt an einer anderen Folie – nebeneinander zeigen sie nicht
              dasselbe.
            </small>
          </span>
        </label>
      </fieldset>

      {#each reihe as b (b.id)}<input type="hidden" name="bildschirm" value={b.id} />{/each}

      {#if art === 'versetzt'}
        <div>
          <h3 id="reihe-titel">Reihenfolge</h3>
          <p class="sg-meta">
            Bestimmt, bei welcher Folie jeder Bildschirm beginnt. Am besten so, wie man an ihnen
            vorbeigeht.
          </p>
          {#if reihe.length === 0}
            <p class="sg-meta">Die Gruppe hat noch keine Bildschirme.</p>
          {:else}
            <ol class="reihe" aria-labelledby="reihe-titel">
              {#each reihe as b, i (b.id)}
                <li>
                  <span class="platz" aria-hidden="true">{i + 1}</span>
                  <span class="name"><b>{b.kuerzel}</b> <small>{b.name}</small></span>
                  <span class="sg-meta">beginnt bei Folie {i + 1}</span>
                  <span class="pfeile">
                    <button
                      type="button"
                      class="sg-btn sg-btn--ghost sg-btn--symbol"
                      aria-label={`${b.kuerzel} nach oben`}
                      data-tip="Nach oben"
                      disabled={i === 0}
                      onclick={() => schieben(i, -1)}
                    >
                      <Icon fuer="Nach oben" />
                    </button>
                    <button
                      type="button"
                      class="sg-btn sg-btn--ghost sg-btn--symbol"
                      aria-label={`${b.kuerzel} nach unten`}
                      data-tip="Nach unten"
                      disabled={i === reihe.length - 1}
                      onclick={() => schieben(i, 1)}
                    >
                      <Icon fuer="Nach unten" />
                    </button>
                  </span>
                </li>
              {/each}
            </ol>
          {/if}
        </div>
        <p class="sg-meta">
          Hat die Playlist weniger Folien als die Gruppe Bildschirme, zeigen manche dieselbe Folie.
          Die Bildschirme wechseln gemeinsam nach der Uhr; ein Video oder ein Spielplan mit mehreren
          Seiten wird dabei zum Wechsel abgelöst.
        </p>
      {/if}

      {#if fehler}
        <div class="sg-notice sg-notice--error" role="alert"><span>{fehler}</span></div>
      {/if}
      <div class="aktionen">
        <button class="sg-btn sg-btn--primary"><Icon name="save" />Wiedergabe speichern</button>
        <button
          type="button"
          class="sg-btn sg-btn--secondary"
          onclick={() => {
            offen = false;
            zuruecksetzen();
          }}
        >
          <Icon name="x" />Abbrechen
        </button>
      </div>
    </form>
  {/if}
</section>

<style>
  .zusammenfassung {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
  }
  .zusammenfassung span {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }
  .formular {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }
  .wahl {
    border: 0;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
    gap: var(--space-3);
  }
  .option {
    display: flex;
    gap: var(--space-3);
    align-items: flex-start;
    padding: var(--space-4);
    border: 1px solid var(--line-control);
    border-radius: var(--radius-lg);
    cursor: pointer;
  }
  .option.gewaehlt {
    border-color: var(--accent);
    background: var(--surface-selected);
  }
  .option input {
    width: 20px;
    height: 20px;
    margin: 2px 0 0;
    flex: none;
  }
  .option span {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }
  h3 {
    margin: 0 0 var(--space-1);
    font-size: 1rem;
  }
  .reihe {
    list-style: none;
    margin: var(--space-2) 0 0;
    padding: 0;
  }
  .reihe li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    padding: var(--space-2) 0;
    border-top: 1px solid var(--line);
  }
  .platz {
    width: 28px;
    height: 28px;
    border-radius: var(--radius-pill);
    background: var(--accent-soft);
    color: var(--accent-strong);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-weight: 700;
  }
  .name {
    flex: 1 1 10rem;
  }
  .pfeile {
    display: flex;
    gap: var(--space-1);
  }
  .aktionen {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
