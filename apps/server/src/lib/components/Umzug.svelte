<script lang="ts">
  // Card „In anderen Bereich“ (from 0.75.0, IT only): copy the object with what it needs, or
  // move it when nothing in the old area still uses it. Moving asks first.
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import { page } from '$app/state';
  import { toast } from '#lib/toast.svelte.ts';

  let {
    daten,
    name,
    art,
    form,
  }: {
    daten: { bereiche: { id: string; name: string }[]; hindernisse: string[] };
    /** Name of the object, e.g. „Foyer“. */
    name: string;
    /** Kind in words with article, e.g. „die Playlist“. */
    art: string;
    form: unknown;
  } = $props();

  // svelte-ignore state_referenced_locally
  let ziel = $state(daten.bereiche[0]?.id ?? '');
  const zielName = $derived(daten.bereiche.find((b) => b.id === ziel)?.name ?? '');
  const fehler = $derived(
    form && typeof form === 'object' && 'form' in form && form.form === 'umzug' && 'fehler' in form
      ? String(form.fehler)
      : null,
  );
  $effect(() => {
    const u = page.url.searchParams.get('umzug');
    if (u === 'kopiert') toast.show('In den Bereich kopiert. Du siehst jetzt die Kopie.');
    if (u === 'verschoben') toast.show('In den Bereich verschoben.');
  });
</script>

<section class="karte umzug" aria-labelledby="umzug-titel">
  <h2 id="umzug-titel">In anderen Bereich</h2>
  <p class="sg-meta">
    Eine Kopie nimmt mit, was gebraucht wird (Folien, Medien, Seiten), und ist danach unabhängig.
    Verschieben entfernt das Original.
  </p>
  {#if fehler}
    <div class="sg-notice sg-notice--error" role="alert"><span>{fehler}</span></div>
  {/if}
  <form method="POST" action="?/bereichKopieren" class="zeile" use:enhance data-ohne-schutz>
    <div class="sg-field">
      <label class="sg-field__label" for="umzug-ziel">Zielbereich</label>
      <select class="sg-field__input" id="umzug-ziel" name="ziel" bind:value={ziel}>
        {#each daten.bereiche as b (b.id)}<option value={b.id}>{b.name}</option>{/each}
      </select>
    </div>
    <button class="sg-btn sg-btn--secondary"><Icon fuer="Kopieren" />Kopieren</button>
  </form>
  {#if daten.hindernisse.length}
    <div class="sg-notice sg-notice--info" role="note">
      <span>
        <strong>
          Verschieben geht erst, wenn {art} im alten Bereich nicht mehr verwendet wird:
        </strong>
        {daten.hindernisse.join(' ')} Kopieren geht trotzdem.
      </span>
    </div>
  {:else}
    <Bestaetigen
      knopf="Verschieben"
      titel="In anderen Bereich verschieben?"
      text={`„${name}“ kommt nach „${zielName}“ und ist im alten Bereich weg. Was es dort genutzt hat (Medien, Seiten), bleibt dort.`}
      bestaetigen="Verschieben"
      action="?/bereichVerschieben"
    >
      <input type="hidden" name="ziel" value={ziel} />
    </Bestaetigen>
  {/if}
</section>

<style>
  .umzug {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    align-items: flex-start;
  }
  .umzug p {
    margin: 0;
  }
  .zeile {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--space-3);
  }
</style>
