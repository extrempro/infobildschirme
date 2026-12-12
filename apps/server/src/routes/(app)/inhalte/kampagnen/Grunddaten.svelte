<script lang="ts">
  import { behalten } from '#lib/behalten.ts';
  import Icon from '#lib/components/Icon.svelte';
  // Step 1 of the campaign assistant (spec 7.5): production and period.
  import { enhance } from '$app/forms';
  import { datum } from '#lib/format.ts';

  interface Produktion {
    id: string;
    titel: string;
    untertitel: string | null;
    termine: number;
    letzte: string | null;
    nur_heute: boolean;
    kampagnen: number;
  }
  let {
    produktionen,
    bereiche = [],
    werte,
    feld,
    fehler,
    knopf,
  }: {
    produktionen: Produktion[];
    bereiche?: { id: string; name: string }[];
    werte: { produktion: string; start: string; ende: string; bereich?: string };
    feld: string;
    fehler: string | null;
    knopf: string;
  } = $props();

  let produktion = $derived(werte.produktion);
  const gewaehlt = $derived(produktionen.find((p) => p.id === produktion) ?? null);
  const tag = (d: string) => datum(`${d}T12:00:00Z`);
  const fehlerVon = (n: string) => (feld === n && fehler ? `${n}-fehler` : undefined);
  function text(p: Produktion) {
    const t = p.termine === 1 ? '1 Termin' : `${p.termine} Termine`;
    return `${p.titel}${p.untertitel ? ` – ${p.untertitel}` : ''} (${t})`;
  }
</script>

{#if fehler && !fehlerVon(feld)}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{fehler}</span></div>
{/if}

<form method="POST" class="karte formular" use:enhance={behalten} novalidate>
  {#if bereiche.length > 1}
    <div class="sg-field">
      <label class="sg-field__label" for="bereich">Bereich</label>
      <select class="sg-field__input" id="bereich" name="bereich" value={werte.bereich}>
        {#each bereiche as b (b.id)}<option value={b.id}>{b.name}</option>{/each}
      </select>
    </div>
  {:else if bereiche.length === 1}
    <input type="hidden" name="bereich" value={bereiche[0]!.id} />
  {/if}

  {#if produktionen.length === 0}
    <div class="sg-notice sg-notice--warn" role="status">
      <span>
        Keine Produktion mit kommenden Vorstellungen. Prüfe unter Verwaltung › Datenquelle, ob die
        API abgerufen wird.
      </span>
    </div>
  {:else}
    <div class="sg-field" class:sg-field--error={feld === 'produktion'}>
      <label class="sg-field__label" for="produktion">Produktion</label>
      <select
        class="sg-field__input"
        id="produktion"
        name="produktion"
        bind:value={produktion}
        aria-invalid={feld === 'produktion' ? 'true' : undefined}
        aria-describedby={fehlerVon('produktion') ?? 'produktion-hinweis'}
      >
        <option value="" disabled>Bitte wählen</option>
        {#each produktionen as p (p.id)}<option value={p.id}>{text(p)}</option>{/each}
      </select>
      {#if fehlerVon('produktion')}
        <span class="sg-field__hint" id="produktion-fehler">{fehler}</span>
      {:else}
        <span class="sg-field__hint" id="produktion-hinweis" role="status">
          {#if gewaehlt?.nur_heute}
            Hinweis: Diese Produktion wird nur noch heute gespielt.
          {:else if gewaehlt && gewaehlt.kampagnen > 0}
            Hinweis: Für diese Produktion gibt es schon {gewaehlt.kampagnen === 1
              ? 'eine Kampagne'
              : `${gewaehlt.kampagnen} Kampagnen`}.
          {:else if gewaehlt?.letzte}
            Letzte Vorstellung am {tag(gewaehlt.letzte)}.
          {/if}
        </span>
      {/if}
    </div>
  {/if}

  <div class="zeile">
    <div class="sg-field" class:sg-field--error={feld === 'start'}>
      <label class="sg-field__label" for="start">Start</label>
      <input
        class="sg-field__input"
        id="start"
        name="start"
        type="date"
        value={werte.start}
        aria-invalid={feld === 'start' ? 'true' : undefined}
        aria-describedby={fehlerVon('start')}
      />
      {#if fehlerVon('start')}<span class="sg-field__hint" id="start-fehler">{fehler}</span>{/if}
    </div>
    <div class="sg-field" class:sg-field--error={feld === 'ende'}>
      <label class="sg-field__label" for="ende">Ende (optional)</label>
      <input
        class="sg-field__input"
        id="ende"
        name="ende"
        type="date"
        value={werte.ende}
        aria-invalid={feld === 'ende' ? 'true' : undefined}
        aria-describedby={fehlerVon('ende') ?? 'ende-hinweis'}
      />
      {#if fehlerVon('ende')}
        <span class="sg-field__hint" id="ende-fehler">{fehler}</span>
      {:else}
        <span class="sg-field__hint" id="ende-hinweis">
          Leer: bis zur letzten Vorstellung – verlängert sich, wenn Termine dazukommen.
        </span>
      {/if}
    </div>
  </div>

  <div class="knoepfe">
    <button class="sg-btn sg-btn--primary"><Icon fuer={knopf} /> {knopf}</button>
    <a data-verwerfen class="sg-btn sg-btn--secondary" href="/inhalte/kampagnen">
      <Icon fuer="Abbrechen" /> Abbrechen
    </a>
  </div>
</form>

<style>
  .abstand {
    margin-bottom: var(--space-4);
  }
  .formular {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    max-width: 720px;
  }
  .zeile {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4);
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
