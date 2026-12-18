<script lang="ts">
  // Writing a note (spec 7.4) on one page in four steps – Was, Wo, Wie, Wann – with a live
  // preview beside it. Fields are bound for the preview, so saving keeps them (behalten).
  import HinweisVorschau from '#lib/components/HinweisVorschau.svelte';
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { behalten } from '#lib/behalten.ts';
  import { bildschirmeText } from '#lib/hinweis-text.ts';
  import { enhance } from '$app/forms';

  interface Ort {
    id: string;
    name: string;
    quer: number;
    hoch: number;
  }
  let {
    werte,
    feld,
    fehler,
    bereiche,
    symbole,
    titelMax,
    textMax,
    endeTexte,
    heute,
    laeuftSeit = null,
    knopf,
    action = undefined,
    abbrechen,
  }: {
    werte: {
      titel: string;
      text: string;
      symbol: string;
      art: string;
      gruppen: string[];
      start: string;
      ab_datum: string;
      ab_zeit: string;
      ende: string;
      bis_datum: string;
    };
    feld: string | null;
    fehler: string | null;
    bereiche: { id: string; name: string; gruppen: Ort[] }[];
    symbole: Record<string, string>;
    titelMax: number;
    textMax: number;
    /** End choices: label („Morgen (Di 15.12.)“) and words for the summary („morgen 24 Uhr“). */
    endeTexte: Record<string, { label: string; wort: string }>;
    heute: string;
    /** A running note: its start stays („Läuft seit …“). */
    laeuftSeit?: string | null;
    knopf: string;
    /** Named action (a page with several actions); default: the page's only one. */
    action?: string;
    abbrechen: string;
  } = $props();

  // svelte-ignore state_referenced_locally
  const w = werte;
  let titel = $state(w.titel);
  let text = $state(w.text);
  let symbol = $state(w.symbol);
  let art = $state(w.art);
  let gruppen = $state<string[]>([...w.gruppen]);
  let start = $state(w.start);
  let abDatum = $state(w.ab_datum);
  let abZeit = $state(w.ab_zeit);
  let ende = $state(w.ende);
  let bisDatum = $state(w.bis_datum);
  let format = $state<'quer' | 'hoch'>('quer');

  const alle = $derived(bereiche.flatMap((b) => b.gruppen));
  const gewaehlt = $derived(alle.filter((g) => gruppen.includes(g.id)));
  const anzahl = $derived(gewaehlt.reduce((s, g) => s + g.quer + g.hoch, 0));
  const fehlerVon = (f: string) => (feld === f ? fehler : null);
  const invalid = (f: string) => (feld === f ? 'true' : undefined);
  const bisWort = $derived(
    ende === 'datum'
      ? bisDatum
        ? `bis einschließlich ${bisDatum.split('-').reverse().join('.')}`
        : 'bis zum gewählten Tag'
      : `bis ${endeTexte[ende]?.wort ?? ''}`,
  );
  const ortWort = $derived(gewaehlt.map((g) => g.name).join(', '));
</script>

<form method="POST" {action} class="raster" use:enhance={behalten} novalidate>
  <div class="schritte">
    <fieldset class="karte schritt">
      <legend><span class="nr" aria-hidden="true">1</span>Was</legend>
      <div class="sg-field" class:sg-field--error={feld === 'titel'}>
        <label class="sg-field__label" for="titel">Titel</label>
        <input
          class="sg-field__input"
          id="titel"
          name="titel"
          required
          maxlength={titelMax}
          bind:value={titel}
          aria-invalid={invalid('titel')}
          aria-describedby="titel-hinweis"
        />
        <span class="sg-field__hint" id="titel-hinweis">
          {fehlerVon('titel') ?? `Kurz und klar · ${titel.length} von ${titelMax} Zeichen`}
        </span>
      </div>
      <div class="sg-field" class:sg-field--error={feld === 'text'}>
        <label class="sg-field__label" for="text">Text (freiwillig)</label>
        <textarea
          class="sg-field__input"
          id="text"
          name="text"
          rows="3"
          maxlength={textMax}
          bind:value={text}
          aria-invalid={invalid('text')}
          aria-describedby="text-hinweis"></textarea>
        <span class="sg-field__hint" id="text-hinweis">
          {fehlerVon('text') ?? `${text.length} von ${textMax} Zeichen`}
        </span>
      </div>
      <fieldset class="wahl" aria-describedby={feld === 'symbol' ? 'symbol-fehler' : undefined}>
        <legend class="sg-field__label">Symbol</legend>
        <label class="haken">
          <input type="radio" name="symbol" value="" bind:group={symbol} />
          Kein Symbol
        </label>
        {#each Object.entries(symbole) as [wert, name] (wert)}
          <label class="haken">
            <input type="radio" name="symbol" value={wert} bind:group={symbol} />
            {name}
          </label>
        {/each}
        {#if fehlerVon('symbol')}<p class="fehlertext" id="symbol-fehler">{fehler}</p>{/if}
      </fieldset>
    </fieldset>

    <fieldset class="karte schritt" aria-describedby="gruppen-hinweis">
      <legend><span class="nr" aria-hidden="true">2</span>Wo</legend>
      {#each bereiche as b, bi (b.id)}
        <fieldset class="wahl spalte">
          {#if bereiche.length > 1}<legend class="sg-field__label">{b.name}</legend>{/if}
          {#each b.gruppen as g, gi (g.id)}
            <label class="haken ort">
              <input
                type="checkbox"
                name="gruppe"
                value={g.id}
                bind:group={gruppen}
                aria-invalid={bi === 0 && gi === 0 ? invalid('gruppen') : undefined}
              />
              <span>
                <b>{g.name}</b>
                <small class="sg-meta">
                  {bildschirmeText(g.quer + g.hoch)}{g.quer && g.hoch
                    ? ` (${g.quer} quer, ${g.hoch} hoch)`
                    : ''}
                </small>
              </span>
            </label>
          {/each}
        </fieldset>
      {/each}
      <p class={feld === 'gruppen' ? 'fehlertext' : 'sg-meta'} id="gruppen-hinweis">
        {fehlerVon('gruppen') ?? 'Der Hinweis erscheint auf allen Bildschirmen dieser Orte.'}
      </p>
    </fieldset>

    <fieldset class="karte schritt">
      <legend><span class="nr" aria-hidden="true">3</span>Wie</legend>
      <label class="haken ort">
        <input type="radio" name="art" value="band" bind:group={art} />
        <span>
          <b>Band unten</b>
          <small class="sg-meta">Läuft über jeder Folie, direkt über der Fußleiste.</small>
        </span>
      </label>
      <label class="haken ort">
        <input type="radio" name="art" value="folie" bind:group={art} />
        <span>
          <b>Eigene Folie</b>
          <small class="sg-meta">
            Erscheint nach jeder dritten Folie für 10 Sekunden, egal welche Playlist läuft.
          </small>
        </span>
      </label>
      {#if fehlerVon('art')}<p class="fehlertext">{fehler}</p>{/if}
    </fieldset>

    <fieldset class="karte schritt">
      <legend><span class="nr" aria-hidden="true">4</span>Wann</legend>
      {#if laeuftSeit}
        <p class="sg-meta">Läuft seit {laeuftSeit}.</p>
      {:else}
        <fieldset class="wahl">
          <legend class="sg-field__label">Ab</legend>
          <label class="haken">
            <input type="radio" name="start" value="sofort" bind:group={start} />
            Ab sofort
          </label>
          <label class="haken">
            <input type="radio" name="start" value="zeit" bind:group={start} />
            Ab Zeitpunkt
          </label>
        </fieldset>
        {#if start === 'zeit'}
          <div class="zeile">
            <div class="sg-field" class:sg-field--error={feld === 'ab_datum'}>
              <label class="sg-field__label" for="ab_datum">Tag</label>
              <input
                class="sg-field__input datum"
                id="ab_datum"
                name="ab_datum"
                type="date"
                min={heute}
                bind:value={abDatum}
                aria-invalid={invalid('ab_datum')}
                aria-describedby={feld === 'ab_datum' ? 'ab-fehler' : undefined}
              />
            </div>
            <div class="sg-field" class:sg-field--error={feld === 'ab_datum'}>
              <label class="sg-field__label" for="ab_zeit">Uhrzeit</label>
              <input
                class="sg-field__input zeit"
                id="ab_zeit"
                name="ab_zeit"
                type="time"
                bind:value={abZeit}
              />
            </div>
          </div>
          {#if fehlerVon('ab_datum')}<p class="fehlertext" id="ab-fehler">{fehler}</p>{/if}
        {/if}
      {/if}
      <fieldset class="wahl">
        <legend class="sg-field__label">Bis</legend>
        {#each Object.entries(endeTexte) as [wert, e] (wert)}
          <label class="haken">
            <input type="radio" name="ende" value={wert} bind:group={ende} />
            {e.label}
          </label>
        {/each}
      </fieldset>
      {#if ende === 'datum'}
        <div class="sg-field" class:sg-field--error={feld === 'bis_datum'}>
          <label class="sg-field__label" for="bis_datum">Letzter Tag</label>
          <input
            class="sg-field__input datum"
            id="bis_datum"
            name="bis_datum"
            type="date"
            min={heute}
            bind:value={bisDatum}
            aria-invalid={invalid('bis_datum')}
            aria-describedby="bis-hinweis"
          />
          <span class="sg-field__hint" id="bis-hinweis">
            {fehlerVon('bis_datum') ?? 'Der Hinweis läuft bis zum Ende dieses Tages.'}
          </span>
        </div>
      {:else if fehlerVon('bis_datum')}
        <p class="fehlertext">{fehler}</p>
      {/if}
    </fieldset>

    <div class="knoepfe">
      <button
        class={`sg-btn ${knopf.startsWith('Speichern') ? 'sg-btn--confirm' : 'sg-btn--primary'}`}
      >
        <Icon fuer={knopf} />{knopf}
      </button>
      <a class="sg-btn sg-btn--ghost" href={abbrechen} data-verwerfen>
        <Icon fuer="Abbrechen" />Abbrechen
      </a>
    </div>
  </div>

  <aside class="karte vorschau" aria-labelledby="vorschau-titel">
    <div class="mit-hilfe">
      <h2 id="vorschau-titel">So sieht es aus</h2>
      <Hilfe thema="hinweise.schreiben" name="Hinweis schreiben" />
    </div>
    <div class="pillen" role="group" aria-label="Format der Vorschau">
      <button
        type="button"
        class="sg-pill"
        aria-pressed={format === 'quer'}
        onclick={() => (format = 'quer')}
      >
        <Icon name="formatquer" />Quer
      </button>
      <button
        type="button"
        class="sg-pill"
        aria-pressed={format === 'hoch'}
        onclick={() => (format = 'hoch')}
      >
        <Icon name="formathoch" />Hoch
      </button>
    </div>
    <HinweisVorschau {titel} {text} {symbol} {art} hoch={format === 'hoch'} />
    <p class="zusammenfassung" role="status" data-testid="hinweis-zusammenfassung">
      {#if gewaehlt.length === 0}
        Wähle unter „Wo“, an welchen Orten der Hinweis erscheint.
      {:else if anzahl === 0}
        In {ortWort} hängt noch kein Bildschirm – der Hinweis erscheint dort, sobald einer hängt, {bisWort}.
      {:else}
        Erscheint auf {anzahl === 1
          ? '1 Bildschirm'
          : `${anzahl.toLocaleString('de-DE')} Bildschirmen`}
        ({ortWort}) {bisWort}.
      {/if}
    </p>
  </aside>
</form>

<style>
  .raster {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(16rem, 24rem);
    gap: var(--space-4);
    align-items: start;
  }
  @media (max-width: 960px) {
    .raster {
      grid-template-columns: 1fr;
    }
    .vorschau {
      order: -1;
    }
  }
  .schritte {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    min-width: 0;
  }
  .schritt {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    margin: 0;
    min-width: 0;
  }
  .schritt > legend {
    float: left;
    width: 100%;
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin-bottom: var(--space-2);
    font-family: var(--type-card-title-family);
    font-size: var(--type-card-title-size);
    font-weight: var(--type-card-title-weight);
    line-height: var(--type-card-title-line);
  }
  .nr {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    border-radius: var(--radius-pill);
    background: var(--ink);
    color: var(--ink-inverse);
    font-size: 14px;
  }
  .wahl {
    border: 0;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-4);
  }
  .wahl.spalte {
    flex-direction: column;
  }
  .wahl legend {
    margin-bottom: var(--space-2);
  }
  .haken {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--size-touch);
  }
  .haken.ort {
    align-items: flex-start;
    padding: var(--space-1) 0;
  }
  .haken.ort > span {
    display: flex;
    flex-direction: column;
  }
  .haken input {
    flex: none;
    width: 20px;
    height: 20px;
    margin-top: 2px;
    accent-color: var(--accent);
  }
  .zeile {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
  }
  .datum {
    max-width: 14rem;
  }
  .zeit {
    max-width: 9rem;
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .fehlertext {
    margin: 0;
    color: var(--danger-ink);
    font-weight: 600;
  }
  .vorschau {
    position: sticky;
    top: var(--space-4);
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .vorschau h2 {
    margin: 0;
  }
  .pillen {
    display: flex;
    gap: var(--space-2);
  }
  .zusammenfassung {
    margin: 0;
  }
</style>
