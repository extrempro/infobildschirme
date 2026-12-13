<script lang="ts">
  // Venues of a template slide (from 0.77.0): on the page only the summary and a button; the
  // list opens in a dialog, grouped by house, with search. The choice lives in hidden fields of
  // the surrounding form, so saving and the leave guard work as before.
  import Icon from '#lib/components/Icon.svelte';
  import { auswahlKurz, EINZELNE, orteFiltern, orteGruppieren } from '#lib/orte-gruppen.ts';

  let {
    name,
    orte,
    gewaehlt = [],
    termine = null,
    titel = 'Spielstätten',
  }: {
    /** Name of the hidden form fields. */
    name: string;
    orte: readonly string[];
    gewaehlt?: readonly string[];
    /** Performances in the next 30 days per venue (shown beside each). */
    termine?: Record<string, number> | null;
    titel?: string;
  } = $props();

  const id = $props.id();
  // A new start (other slide, page reloaded with other values) replaces the choice.
  let auswahl = $derived<string[]>([...gewaehlt]);
  let entwurf = $state<string[]>([]);
  let suche = $state('');
  let auf = $state<Record<string, boolean>>({});
  let dialog = $state<HTMLDialogElement>();
  let suchfeld = $state<HTMLInputElement>();

  // Chosen earlier, no longer in the programme: stays choosable until removed.
  const alle = $derived([...new Set([...orte, ...auswahl])]);
  const gruppen = $derived(orteGruppieren(alle));
  const sichtbar = $derived(orteFiltern(gruppen, suche));
  const kurz = $derived(auswahlKurz(gruppen, auswahl));
  const treffer = $derived(sichtbar.reduce((n, g) => n + g.orte.length, 0));
  const zahl = (n: number) => n.toLocaleString('de-DE');
  const termineText = (wert: string) => {
    if (!termine) return '';
    const n = termine[wert] ?? 0;
    return n === 0 ? 'keine Termine' : n === 1 ? '1 Termin' : `${zahl(n)} Termine`;
  };

  function oeffnen() {
    entwurf = [...auswahl];
    suche = '';
    // houses with a chosen room start open, all others closed
    auf = Object.fromEntries(
      gruppen.map((g) => [g.name ?? '', g.orte.some((o) => auswahl.includes(o.wert))]),
    );
    dialog?.showModal();
    suchfeld?.focus();
  }
  function uebernehmen() {
    auswahl = [...entwurf];
    dialog?.close();
  }
  function umschalten(wert: string) {
    entwurf = entwurf.includes(wert) ? entwurf.filter((x) => x !== wert) : [...entwurf, wert];
  }
  function hausUmschalten(werte: string[]) {
    const alleDrin = werte.every((w) => entwurf.includes(w));
    entwurf = alleDrin
      ? entwurf.filter((x) => !werte.includes(x))
      : [...new Set([...entwurf, ...werte])];
  }
  function entfernen(eintrag: string) {
    // a whole house („Haus A – alle 9“) or one venue
    const g = gruppen.find((x) => x.name && eintrag.startsWith(`${x.name} – alle `));
    const weg = g ? g.orte.map((o) => o.wert) : [eintrag];
    auswahl = auswahl.filter((x) => !weg.includes(x));
  }
  const offen = (g: { name: string | null }) => g.name === null || !!suche.trim() || !!auf[g.name];
</script>

<div class="wahl">
  <div class="kopf">
    <div>
      <h3 id={`${id}-titel`}>{titel}</h3>
      <span class="sg-meta" id={`${id}-stand`}>
        {auswahl.length === 0
          ? alle.length === 1
            ? 'Keine gewählt: alle'
            : `Keine gewählt: alle ${zahl(alle.length)} Spielstätten`
          : `${zahl(auswahl.length)} von ${zahl(alle.length)} gewählt`}
      </span>
    </div>
    <button
      type="button"
      class="sg-btn sg-btn--secondary"
      onclick={oeffnen}
      aria-describedby={`${id}-stand`}
      disabled={alle.length === 0}
    >
      <Icon fuer="Spielstätten wählen" />Spielstätten wählen
    </button>
  </div>
  {#if alle.length === 0}
    <p class="sg-meta">Noch keine Spielstätten aus dem Spielplan bekannt.</p>
  {/if}
  {#if kurz.length > 0}
    <ul class="pillen" aria-label={`Gewählte ${titel}`}>
      {#each kurz as k (k)}
        <li>
          {k}
          <button
            type="button"
            class="sg-btn sg-btn--ghost sg-btn--symbol pille-weg"
            aria-label={`${k} entfernen`}
            data-tip={`${k} entfernen`}
            onclick={() => entfernen(k)}
          >
            <Icon fuer="Entfernen" />
          </button>
        </li>
      {/each}
    </ul>
  {/if}
  {#each auswahl as w (w)}<input type="hidden" {name} value={w} />{/each}
</div>

<dialog bind:this={dialog} aria-labelledby={`${id}-dlg`} onclose={() => (entwurf = [...auswahl])}>
  <div class="dlg-kopf">
    <h2 id={`${id}-dlg`}>Spielstätten wählen</h2>
    <button
      type="button"
      class="sg-btn sg-btn--ghost sg-btn--symbol"
      aria-label="Schließen"
      data-tip="Schließen"
      onclick={() => dialog?.close()}
    >
      <Icon fuer="Schließen" />
    </button>
  </div>
  <div class="sg-field">
    <label class="sg-field__label" for={`${id}-suche`}>Suchen</label>
    <input
      class="sg-field__input"
      id={`${id}-suche`}
      type="search"
      bind:this={suchfeld}
      bind:value={suche}
      placeholder="Haus oder Raum"
      aria-describedby={`${id}-treffer`}
      data-ohne-schutz
    />
    <span class="sg-field__hint" id={`${id}-treffer`} role="status">
      {suche.trim()
        ? `${zahl(treffer)} von ${zahl(alle.length)} Spielstätten`
        : `${zahl(entwurf.length)} gewählt · keine gewählt: alle`}
    </span>
  </div>

  <div class="liste">
    {#each sichtbar as g (g.name ?? '')}
      {@const werte = g.orte.map((o) => o.wert)}
      {@const drin = werte.filter((w) => entwurf.includes(w)).length}
      <div class="gruppe">
        {#if g.name !== null}
          <div class="gruppe-kopf">
            <button
              type="button"
              class="sg-btn sg-btn--ghost sg-btn--symbol"
              aria-expanded={offen(g)}
              aria-label={`${g.name} ${offen(g) ? 'zuklappen' : 'aufklappen'}`}
              data-tip={offen(g) ? 'Zuklappen' : 'Aufklappen'}
              onclick={() => (auf = { ...auf, [g.name ?? '']: !auf[g.name ?? ''] })}
              disabled={!!suche.trim()}
            >
              <Icon fuer={offen(g) ? 'Zuklappen' : 'Aufklappen'} />
            </button>
            {#if g.name !== EINZELNE}
              <label class="haken">
                <input
                  type="checkbox"
                  checked={drin === werte.length}
                  indeterminate={drin > 0 && drin < werte.length}
                  onchange={() => hausUmschalten(werte)}
                  data-ohne-schutz
                />
                <strong>{g.name}</strong>
              </label>
            {:else}
              <strong class="einzeln">{g.name}</strong>
            {/if}
            <span class="sg-meta zahl">
              {drin === 0
                ? `${zahl(werte.length)} ${werte.length === 1 ? 'Ort' : 'Räume'}`
                : `${zahl(drin)} von ${zahl(werte.length)}`}
            </span>
          </div>
        {/if}
        {#if offen(g)}
          <div class:eingerueckt={g.name !== null}>
            {#each g.orte as o (o.wert)}
              <div class="zeile">
                <label class="haken">
                  <input
                    type="checkbox"
                    checked={entwurf.includes(o.wert)}
                    onchange={() => umschalten(o.wert)}
                    aria-label={g.name && g.name !== EINZELNE ? o.wert : undefined}
                    data-ohne-schutz
                  />
                  <span>{o.name}</span>
                </label>
                {#if termine}<span class="sg-meta zahl">{termineText(o.wert)}</span>{/if}
              </div>
            {/each}
          </div>
        {/if}
      </div>
    {:else}
      <p class="sg-meta">Keine Spielstätte passt zur Suche.</p>
    {/each}
  </div>

  <div class="dlg-fuss">
    <button
      type="button"
      class="sg-btn sg-btn--secondary"
      onclick={() => (entwurf = [])}
      disabled={entwurf.length === 0}
    >
      <Icon fuer="Alle abwählen" />Alle abwählen
    </button>
    <div class="rechts">
      <button type="button" class="sg-btn sg-btn--ghost" onclick={() => dialog?.close()}>
        <Icon fuer="Abbrechen" />Abbrechen
      </button>
      <button type="button" class="sg-btn sg-btn--primary" onclick={uebernehmen}>
        <Icon fuer="Übernehmen" />Übernehmen
      </button>
    </div>
  </div>
</dialog>

<style>
  .wahl {
    display: grid;
    gap: var(--space-2);
  }
  .kopf {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-2) var(--space-3);
  }
  h3 {
    margin: 0;
    font-size: 1rem;
  }
  .pillen {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .pillen li {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    min-height: var(--size-touch);
    padding-left: var(--space-3);
    border-radius: var(--radius-pill);
    background: var(--accent-soft);
    color: var(--accent-strong);
    font-weight: 500;
  }
  .pille-weg {
    color: var(--accent-strong);
  }
  dialog {
    border: 0;
    border-radius: var(--radius-2xl);
    padding: var(--space-5);
    width: min(600px, calc(100vw - 2 * var(--space-4)));
    max-height: calc(100vh - 2 * var(--space-6));
    box-shadow: var(--shadow-menu);
  }
  dialog[open] {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }
  dialog::backdrop {
    background: var(--overlay);
  }
  .dlg-kopf {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .dlg-kopf h2 {
    margin: 0;
  }
  .gruppe {
    border-bottom: 1px solid var(--line);
  }
  .gruppe-kopf {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 52px;
  }
  .gruppe-kopf .haken,
  .einzeln {
    flex: 1;
  }
  .eingerueckt {
    padding: 0 0 var(--space-2) calc(var(--size-touch) + var(--space-2));
  }
  .haken {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--size-touch);
    cursor: pointer;
  }
  .haken input {
    width: 20px;
    height: 20px;
    margin: 0;
    accent-color: var(--accent);
  }
  .zeile {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: 0 var(--space-2);
    border-radius: var(--radius-md);
  }
  .zeile .haken {
    flex: 1;
  }
  .zeile:hover {
    background: var(--surface-subtle);
  }
  .zahl {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .dlg-fuss {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--space-2);
  }
  .rechts {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
