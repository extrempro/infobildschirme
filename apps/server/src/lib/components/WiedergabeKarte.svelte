<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';

  // „Wiedergabe“ of a group on its schedule page (spec 9.1): one switch „Versetzt abspielen“;
  // the order of the screens (start slide) follows their short names and can be changed on
  // request.
  let {
    wiedergabe,
    fehler = null,
  }: {
    wiedergabe: {
      versetzt: boolean;
      bildschirme: { id: string; kuerzel: string; name: string }[];
      einzeln: string[];
    };
    fehler?: string | null;
  } = $props();

  let offen = $state(false);
  // svelte-ignore state_referenced_locally
  let versetzt = $state(wiedergabe.versetzt);
  // svelte-ignore state_referenced_locally
  let reihe = $state([...wiedergabe.bildschirme]);
  let reiheOffen = $state(false);

  function zuruecksetzen() {
    versetzt = wiedergabe.versetzt;
    reihe = [...wiedergabe.bildschirme];
    reiheOffen = false;
  }
  function schieben(i: number, um: -1 | 1) {
    const j = i + um;
    if (j < 0 || j >= reihe.length) return;
    const neu = [...reihe];
    [neu[i], neu[j]] = [neu[j]!, neu[i]!];
    reihe = neu;
  }
  const kuerzel = (l: { kuerzel: string }[]) => l.map((b) => b.kuerzel).join(', ');
  const einzelnText = $derived(wiedergabe.einzeln.map((n) => `„${n}“`).join(', '));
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
            Jeder Bildschirm beginnt an einer anderen Folie{wiedergabe.bildschirme.length
              ? ` (${kuerzel(wiedergabe.bildschirme)})`
              : ''}.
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
    {#if wiedergabe.versetzt && wiedergabe.einzeln.length}
      <p class="sg-meta einzeln">
        Nur eine Folie: {einzelnText} – dort zeigen alle Bildschirme dasselbe.
      </p>
    {/if}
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
      <label class="schalter">
        <input type="checkbox" name="art" value="versetzt" bind:checked={versetzt} />
        <span>
          <b>Versetzt abspielen</b>
          <small>
            Jeder Bildschirm beginnt an einer anderen Folie – nebeneinander zeigen sie nicht
            dasselbe. Aus: Alle spielen die Playlist von vorn.
          </small>
        </span>
      </label>

      {#each reihe as b (b.id)}<input type="hidden" name="bildschirm" value={b.id} />{/each}

      {#if versetzt}
        <div class="reihe-block">
          {#if reihe.length === 0}
            <p class="sg-meta">Die Gruppe hat noch keine Bildschirme.</p>
          {:else}
            <p class="sg-meta">
              Reihenfolge: {reihe.map((b, i) => `${b.kuerzel} bei Folie ${i + 1}`).join(', ')}.
            </p>
            <button
              type="button"
              class="sg-btn sg-btn--ghost"
              aria-expanded={reiheOffen}
              aria-controls="reihe-liste"
              onclick={() => (reiheOffen = !reiheOffen)}
            >
              <Icon fuer="Bearbeiten" />Reihenfolge ändern
            </button>
            {#if reiheOffen}
              <ol class="reihe" id="reihe-liste" aria-label="Reihenfolge der Bildschirme">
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
          {/if}
        </div>
        {#if wiedergabe.einzeln.length}
          <div class="sg-notice sg-notice--warn" role="note">
            <span>Nur eine Folie: {einzelnText} – dort zeigen alle Bildschirme dasselbe.</span>
          </div>
        {/if}
        <p class="sg-meta">
          Hat eine Playlist weniger Folien als die Gruppe Bildschirme, zeigen manche dieselbe Folie.
          „Produktionen im Fokus (automatisch)“ zählt mit jeder Produktion als eigene Folie.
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
  .einzeln {
    margin: var(--space-3) 0 0;
  }
  .formular {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }
  .schalter {
    display: flex;
    gap: var(--space-3);
    align-items: flex-start;
    min-height: 44px;
    cursor: pointer;
  }
  .schalter input {
    width: 20px;
    height: 20px;
    margin: 2px 0 0;
    flex: none;
  }
  .schalter span {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }
  .reihe-block {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-2);
  }
  .reihe {
    align-self: stretch;
    list-style: none;
    margin: 0;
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
