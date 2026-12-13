<script lang="ts">
  // Form of a note (from 0.76.0): title, text, symbol, last day. Plain fields (no bind), so
  // the values after saving come from the server.
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import AusrichtungWahl from '#lib/components/AusrichtungWahl.svelte';
  import { QUER_OPTIONEN, SENKRECHT_OPTIONEN } from '#lib/ausrichtung.ts';

  let {
    werte,
    feld,
    fehler,
    symbole,
    heute,
    bisMax,
    titelMax,
    textMax,
    knopf,
    abbrechen,
  }: {
    werte: {
      titel: string;
      text: string;
      symbol: string;
      bis: string;
      ausrichtung: string;
      senkrecht: string;
    };
    feld: string | null;
    fehler: string | null;
    symbole: Record<string, string>;
    heute: string;
    bisMax: string;
    titelMax: number;
    textMax: number;
    knopf: string;
    abbrechen: string;
  } = $props();

  const fehlerVon = (f: string) => (feld === f ? fehler : null);
  // alignment (from 0.86.0): follows the values from the server after saving
  let ausrichtung = $derived(werte.ausrichtung || 'links');
  let senkrecht = $derived(werte.senkrecht || 'mitte');
</script>

<form method="POST" class="karte formular" use:enhance novalidate>
  <div class="sg-field" class:sg-field--error={feld === 'titel'}>
    <label class="sg-field__label" for="titel">Titel</label>
    <input
      class="sg-field__input"
      id="titel"
      name="titel"
      required
      maxlength={titelMax}
      value={werte.titel}
      aria-invalid={feld === 'titel' ? 'true' : undefined}
      aria-describedby={feld === 'titel' ? 'titel-fehler' : 'titel-hinweis'}
    />
    {#if fehlerVon('titel')}
      <span class="sg-field__hint" id="titel-fehler">{fehler}</span>
    {:else}
      <span class="sg-field__hint" id="titel-hinweis">
        Kurz und klar, höchstens {titelMax} Zeichen.
      </span>
    {/if}
  </div>
  <div class="sg-field" class:sg-field--error={feld === 'text'}>
    <label class="sg-field__label" for="text">Text (freiwillig)</label>
    <textarea
      class="sg-field__input"
      id="text"
      name="text"
      rows="4"
      maxlength={textMax}
      aria-invalid={feld === 'text' ? 'true' : undefined}
      aria-describedby={feld === 'text' ? 'text-fehler' : 'text-hinweis'}>{werte.text}</textarea
    >
    {#if fehlerVon('text')}
      <span class="sg-field__hint" id="text-fehler">{fehler}</span>
    {:else}
      <span class="sg-field__hint" id="text-hinweis">Höchstens {textMax} Zeichen.</span>
    {/if}
  </div>
  <fieldset class="symbole" aria-describedby={feld === 'symbol' ? 'symbol-fehler' : undefined}>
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
    {#if fehlerVon('symbol')}<p class="fehlertext" id="symbol-fehler">{fehler}</p>{/if}
  </fieldset>
  <div class="ausrichtung">
    <AusrichtungWahl
      name="ausrichtung"
      legende="Ausrichtung"
      optionen={QUER_OPTIONEN}
      bind:wert={ausrichtung}
    />
    <AusrichtungWahl
      name="senkrecht"
      legende="Senkrecht"
      optionen={SENKRECHT_OPTIONEN}
      bind:wert={senkrecht}
    />
  </div>
  <div class="sg-field" class:sg-field--error={feld === 'bis'}>
    <label class="sg-field__label" for="bis">Gilt bis</label>
    <input
      class="sg-field__input datum"
      id="bis"
      name="bis"
      type="date"
      required
      min={heute}
      max={bisMax}
      value={werte.bis}
      aria-invalid={feld === 'bis' ? 'true' : undefined}
      aria-describedby={feld === 'bis' ? 'bis-fehler' : 'bis-hinweis'}
    />
    {#if fehlerVon('bis')}
      <span class="sg-field__hint" id="bis-fehler">{fehler}</span>
    {:else}
      <span class="sg-field__hint" id="bis-hinweis">
        Der Hinweis läuft bis einschließlich diesem Tag, höchstens ein Jahr.
      </span>
    {/if}
  </div>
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
  .datum {
    max-width: 14rem;
  }
  .ausrichtung {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3) var(--space-6);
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
