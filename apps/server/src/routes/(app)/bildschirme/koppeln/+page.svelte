<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Format from '#lib/components/Format.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { MONTAGEN, MONTAGE_WERTE } from '#lib/montage.ts';
  import { enhance } from '$app/forms';
  import { datumZeit } from '#lib/format.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();
  const geraet = $derived(form && 'geraet' in form ? form.geraet : null);
  const feld = $derived(form && 'feld' in form ? form.feld : null);
  const fehlt = $derived(data.gruppen.length === 0 || data.standorte.length === 0);
</script>

<svelte:head>
  <title>Bildschirm koppeln – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Bildschirme', href: '/bildschirme' },
    { text: 'Flotte', href: '/bildschirme/flotte' },
    { text: 'Koppeln' },
  ]}
/>
<div class="mit-hilfe">
  <h1>Bildschirm koppeln</h1>
  <Hilfe thema="bildschirme.koppeln" name="Bildschirm koppeln" />
</div>
<p class="einleitung">
  Ein neuer Player zeigt auf dem Display einen Code mit 6 Zeichen. Gib ihn hier ein, prüfe das Gerät
  und lege fest, wo der Bildschirm hängt.
</p>

{#if !data.eingerichtet}
  <div class="sg-notice sg-notice--warn abstand" role="status">
    <span>
      Koppeln ist noch nicht eingerichtet: Die Zertifikate der eigenen CA fehlen (siehe
      Inbetriebnahme).
    </span>
  </div>
{/if}
{#if fehlt}
  <div class="sg-notice sg-notice--info abstand">
    <span>
      Lege zuerst mindestens eine <a href="/bildschirme/gruppen">Gruppe</a> und einen
      <a href="/verwaltung/standorte">Standort</a> an.
    </span>
  </div>
{/if}
{#if form && 'fehler' in form && form.fehler && !feld}
  <div class="sg-notice sg-notice--error abstand" role="alert" id="koppeln-fehler">
    <span>{form.fehler}</span>
  </div>
{/if}

{#if !geraet}
  <section class="karte" aria-labelledby="code-titel">
    <h2 id="code-titel">1. Code eingeben</h2>
    <form method="POST" action="?/suchen" class="formular-zeile" use:enhance>
      <div class="sg-field">
        <label class="sg-field__label" for="code">Code vom Display</label>
        <input
          class="sg-field__input code"
          id="code"
          name="code"
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          maxlength="9"
          required
          value={form && 'code' in form ? form.code : ''}
          aria-invalid={form && 'fehler' in form && form.fehler ? 'true' : undefined}
          aria-describedby={form && 'fehler' in form && form.fehler
            ? 'koppeln-fehler'
            : 'code-hilfe'}
        />
        <span class="sg-field__hint" id="code-hilfe">
          Groß- und Kleinschreibung egal, Leerzeichen werden ignoriert.
        </span>
      </div>
      <button class="sg-btn sg-btn--primary"><Icon fuer="Gerät suchen" /> Gerät suchen</button>
    </form>
  </section>
{:else}
  <section class="karte" aria-labelledby="geraet-titel">
    <h2 id="geraet-titel">2. Gerät prüfen</h2>
    <dl class="daten">
      <dt>Code</dt>
      <dd><code>{form && 'code' in form ? form.code : ''}</code></dd>
      <dt>Gerätekennung</dt>
      <dd><code>{geraet.kennung}</code></dd>
      <dt>Netz der Anfrage</dt>
      <dd>{geraet.netz ?? 'unbekannt'}</dd>
      <dt>Angefragt</dt>
      <dd>{datumZeit(geraet.angefragt)}</dd>
      <dt>Code gilt bis</dt>
      <dd>{datumZeit(geraet.laeuftAb)}</dd>
    </dl>
  </section>

  <section class="karte" aria-labelledby="angaben-titel">
    <h2 id="angaben-titel">3. Bildschirm anlegen</h2>
    <form
      method="POST"
      action="?/koppeln"
      class="formular"
      use:enhance={() =>
        ({ update }) =>
          update({ reset: false })}
    >
      <input type="hidden" name="kopplung" value={geraet.kopplung} />
      <div class="formular-zeile">
        <div class="sg-field" class:sg-field--error={feld === 'name'}>
          <label class="sg-field__label" for="name">Name</label>
          <input
            class="sg-field__input"
            id="name"
            name="name"
            required
            maxlength="80"
            placeholder="z. B. Foyer links"
          />
        </div>
        <fieldset class="ausrichtung" aria-describedby="montage-hinweis">
          <legend class="sg-field__label">Wie hängt das Display?</legend>
          {#each MONTAGE_WERTE as m (m)}
            <label>
              <input type="radio" name="montage" value={m} checked={m === 'quer'} />
              <Format
                art={MONTAGEN[m].ausrichtung}
                variante="wort"
                gedreht={MONTAGEN[m].ausrichtung === 'hoch'}
                text={MONTAGEN[m].text}
              />
            </label>
          {/each}
          <span class="sg-field__hint" id="montage-hinweis">
            Steht das Bild nach dem Koppeln auf dem Kopf, am Bildschirm die andere
            Hochformat-Variante wählen.
          </span>
        </fieldset>
      </div>
      <div class="formular-zeile">
        <div class="sg-field">
          <label class="sg-field__label" for="standort">Standort</label>
          <select class="sg-field__input" id="standort" name="standort" required>
            {#each data.standorte as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
          </select>
        </div>
        <div class="sg-field">
          <label class="sg-field__label" for="gruppe">Gruppe</label>
          <select class="sg-field__input" id="gruppe" name="gruppe" required>
            {#each data.gruppen as g (g.id)}<option value={g.id}>
                {g.name} ({g.bereich})
              </option>{/each}
          </select>
        </div>
      </div>
      <div class="knoepfe">
        <a data-verwerfen class="sg-btn sg-btn--secondary" href="/bildschirme/koppeln">
          <Icon fuer="Abbrechen" /> Abbrechen
        </a>
        <button class="sg-btn sg-btn--primary" disabled={fehlt}>
          <Icon fuer="Koppeln" /> Koppeln
        </button>
      </div>
    </form>
  </section>
{/if}

<style>
  .abstand {
    margin-bottom: var(--space-4);
  }
  .code {
    font-family: var(--font-mono);
    letter-spacing: 0.15em;
    text-transform: uppercase;
  }
  .daten {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: var(--space-2) var(--space-4);
    margin: 0;
  }
  .daten dt {
    color: var(--ink-muted);
    font-weight: 600;
  }
  .daten dd {
    margin: 0;
  }
  .ausrichtung {
    border: 0;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    align-items: center;
  }
  .ausrichtung legend {
    width: 100%;
    margin-bottom: var(--space-1);
  }
  .ausrichtung label {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--size-touch);
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
