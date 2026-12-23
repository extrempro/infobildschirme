<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Geraet from '#lib/components/Geraet.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import { afterNavigate } from '$app/navigation';
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import { datumZeit } from '#lib/format.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();
  // only the field of the chosen option is shown (usability 12/2026)
  let ziel = $state('bereich');
  // svelte-ignore state_referenced_locally
  let textWahl = $state(data.texte[0]?.id ?? 'frei');

  afterNavigate(() => {
    if (data.ausgeloest) toast.show(`Notfall ausgelöst für ${data.ausgeloest} Bildschirme.`);
    if (data.beendet) toast.show('Notfall beendet.');
  });

  const vorschau = $derived(form && 'vorschau' in form ? form.vorschau : null);
  const mehrereBereiche = $derived(data.auswahl.bereiche.length > 1);
  const bereichName = (id: string) => data.auswahl.bereiche.find((b) => b.id === id)?.name ?? '';
</script>

<svelte:head>
  <title>Notfall – Infobildschirme</title>
</svelte:head>

<div class="mit-hilfe">
  <h1>Notfall</h1>
  <Hilfe thema="notfall.ausloesen" name="Notfall" />
</div>
<p class="einleitung">
  Vollflächige Meldung auf den Bildschirmen, bis sie jemand beendet. Sie <strong>ergänzt</strong>
  die Alarmierung und ersetzt sie nie.
</p>

{#if form && 'fehler' in form && form.fehler}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{form.fehler}</span></div>
{/if}

<section class="karte" aria-labelledby="aktiv-titel">
  <h2 id="aktiv-titel">Aktive Notfälle</h2>
  {#if data.aktive.length === 0}
    <p class="sg-meta">Kein Notfall aktiv.</p>
  {:else}
    <ul class="aktive">
      {#each data.aktive as n (n.id)}
        <li>
          <p class="text"><strong>Notfall aktiv:</strong> {n.text}</p>
          <p class="sg-meta">
            {n.ziel} · {n.anzahl} Bildschirme · seit {datumZeit(
              n.ausgeloestAm,
            )}{#if n.ausgeloestVon}
              · ausgelöst von {n.ausgeloestVon}{/if}
          </p>
          {#if n.darfBeenden}
            <Bestaetigen
              knopf="Notfall beenden"
              titel="Notfall beenden?"
              text={`Die Meldung verschwindet auf ${n.anzahl} Bildschirmen, sie zeigen wieder ihren Zeitplan.`}
              bestaetigen="Beenden"
              action="?/beenden"
            >
              <input type="hidden" name="id" value={n.id} />
            </Bestaetigen>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</section>

<section class="karte" aria-labelledby="ausloesen-titel">
  <h2 id="ausloesen-titel">Notfall auslösen</h2>
  {#if vorschau}
    <p>So erscheint die Meldung auf den Bildschirmen:</p>
    <div class="vorschau-rahmen">
      <Geraet>
        <div class="vorschau" role="img" aria-label={`Vorschau der Meldung: ${vorschau.text}`}>
          <p>{vorschau.text}</p>
        </div>
      </Geraet>
    </div>
    <div class="sg-notice sg-notice--warn abstand" role="status">
      <span>
        <strong>{vorschau.anzahl} Bildschirme:</strong>
        {vorschau.namen.slice(0, 12).join(', ')}{#if vorschau.namen.length > 12}
          und {vorschau.namen.length - 12} weitere{/if}.
        {#if vorschau.offline > 0}
          {vorschau.offline} davon sind gerade nicht verbunden und zeigen die Meldung erst, wenn sie sich
          wieder melden.
        {/if}
      </span>
    </div>
    <form method="POST" action="?/ausloesen" class="knoepfe" use:enhance>
      <input type="hidden" name="bereich" value={vorschau.eingabe.bereich} />
      <input type="hidden" name="ziel" value={vorschau.eingabe.ziel} />
      <input type="hidden" name="standort" value={vorschau.eingabe.standort ?? ''} />
      <input type="hidden" name="gruppe" value={vorschau.eingabe.gruppe ?? ''} />
      <input type="hidden" name="vorlage" value={vorschau.eingabe.vorlage} />
      <input type="hidden" name="freitext" value={vorschau.eingabe.freitext ?? ''} />
      <a class="sg-btn sg-btn--secondary" href="/notfall"><Icon fuer="Zurück" /> Zurück</a>
      <button class="sg-btn sg-btn--danger">
        <Icon fuer="Notfall jetzt auslösen" /> Notfall jetzt auslösen
      </button>
    </form>
  {:else if data.auswahl.bereiche.length === 0}
    <p class="sg-meta">Kein Bereich, in dem du einen Notfall auslösen darfst.</p>
  {:else}
    <form
      method="POST"
      action="?/pruefen"
      class="formular"
      use:enhance={() =>
        ({ update }) =>
          update({ reset: false })}
    >
      {#if mehrereBereiche}
        <div class="sg-field">
          <label class="sg-field__label" for="bereich">Bereich</label>
          <select class="sg-field__input" id="bereich" name="bereich">
            {#each data.auswahl.bereiche as b (b.id)}
              <option value={b.id}>{b.name}</option>
            {/each}
          </select>
        </div>
      {:else}
        <input type="hidden" name="bereich" value={data.auswahl.bereiche[0]?.id} />
        <p><strong>Bereich:</strong> {data.auswahl.bereiche[0]?.name}</p>
      {/if}

      <fieldset class="gruppe">
        <legend class="sg-field__label">Ziel</legend>
        <label class="haken">
          <input type="radio" name="ziel" value="bereich" bind:group={ziel} />
          Alle Bildschirme des Bereichs
        </label>
        <label class="haken">
          <input type="radio" name="ziel" value="standort" bind:group={ziel} />
          Ein Standort
        </label>
        {#if ziel === 'standort'}
          <div class="sg-field einzug">
            <label class="sg-field__label" for="standort">Standort</label>
            <select class="sg-field__input" id="standort" name="standort">
              {#each data.auswahl.standorte as s (s.id)}
                <option value={s.id}>{s.name}</option>
              {/each}
            </select>
          </div>
        {/if}
        <label class="haken">
          <input type="radio" name="ziel" value="gruppe" bind:group={ziel} />
          Eine Gruppe
        </label>
        {#if ziel === 'gruppe'}
          <div class="sg-field einzug">
            <label class="sg-field__label" for="gruppe">Gruppe</label>
            <select class="sg-field__input" id="gruppe" name="gruppe">
              {#each data.auswahl.gruppen as g (g.id)}
                <option value={g.id}>
                  {g.name}{mehrereBereiche ? ` (${bereichName(g.bereichId)})` : ''}
                </option>
              {/each}
            </select>
          </div>
        {/if}
      </fieldset>

      <fieldset class="gruppe">
        <legend class="sg-field__label">Text</legend>
        {#each data.texte as t (t.id)}
          <label class="haken text-wahl">
            <input type="radio" name="vorlage" value={t.id} bind:group={textWahl} />
            <span><strong>{t.titel}</strong><span class="sg-meta block">{t.text}</span></span>
          </label>
        {/each}
        <label class="haken">
          <input type="radio" name="vorlage" value="frei" bind:group={textWahl} />
          Eigener Text
        </label>
        {#if textWahl === 'frei'}
          <div class="sg-field einzug">
            <label class="sg-field__label" for="freitext">Text der Meldung</label>
            <textarea
              class="sg-field__input"
              id="freitext"
              name="freitext"
              rows="3"
              maxlength={data.maxText}
              aria-describedby="freitext-hinweis"></textarea>
            <span class="sg-field__hint" id="freitext-hinweis">
              Höchstens {data.maxText} Zeichen. Kurz und eindeutig – was sollen die Menschen tun?
            </span>
          </div>
        {/if}
      </fieldset>
      <div>
        <button class="sg-btn sg-btn--primary">
          <Icon fuer="Weiter zur Prüfung" /> Weiter zur Prüfung
        </button>
      </div>
    </form>
  {/if}
</section>

<style>
  .abstand {
    margin: var(--space-3) 0;
  }
  .aktive {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }
  .aktive li {
    border-left: 4px solid var(--danger);
    padding-left: var(--space-3);
  }
  .aktive p {
    margin: 0 0 var(--space-2);
  }
  .text {
    white-space: pre-line;
  }
  .gruppe {
    border: 0;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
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
    flex: none;
  }
  .text-wahl {
    align-items: flex-start;
  }
  .text-wahl input {
    margin-top: 2px;
  }
  .einzug {
    margin-left: calc(var(--space-5) + var(--space-2));
  }
  .vorschau-rahmen {
    max-width: 560px;
    margin: var(--space-4) var(--space-2);
  }
  .vorschau {
    aspect-ratio: 16 / 9;
    background: var(--screen-emergency);
    color: var(--ink-inverse);
    border-radius: var(--radius-md);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 5%;
  }
  .vorschau p {
    margin: 0;
    font-family: var(--type-screen-subtitle-family);
    font-weight: 700;
    font-size: clamp(16px, 3vw, 28px);
    text-align: center;
    white-space: pre-line;
    overflow-wrap: anywhere;
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
