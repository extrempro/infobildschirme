<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Format from '#lib/components/Format.svelte';
  import Geraet from '#lib/components/Geraet.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import PillenWahl from '#lib/components/PillenWahl.svelte';
  import SpielstaettenWahl from '#lib/components/SpielstaettenWahl.svelte';
  // Templates played through with the real player UI (spec 7.4): settings as a GET form, the
  // frame shows one slide; paging and auto-advance change the address only.
  import { enhance } from '$app/forms';
  import { onDestroy } from 'svelte';
  import { datumZeit } from '#lib/format.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  const TAKT_MS = 8000;
  let automatisch = $state(false);
  let weiterLink = $state<HTMLAnchorElement>();
  let takt: ReturnType<typeof setInterval> | undefined;
  function umschalten() {
    automatisch = !automatisch;
    clearInterval(takt);
    if (automatisch) {
      // The link keeps scroll position and focus (data-sveltekit-*), replacing the history entry.
      takt = setInterval(() => weiterLink?.click(), TAKT_MS);
    }
  }
  onDestroy(() => clearInterval(takt));

  // Hints the player UI measures itself (title step, cast, dates that do not fit).
  let rahmen = $state<HTMLIFrameElement>();
  let gemessen = $state<string[]>([]);
  let messung: ReturnType<typeof setTimeout> | undefined;
  function messen(versuch = 0) {
    clearTimeout(messung);
    const doc = rahmen?.contentDocument;
    const f = doc?.querySelector<HTMLElement>('[data-testid="vorlage-fokus"]');
    if (!f) {
      if (versuch < 20) messung = setTimeout(() => messen(versuch + 1), 250);
      return;
    }
    // Let the slide settle its measurements first.
    messung = setTimeout(() => {
      const h: string[] = [];
      if (f.dataset.titelPx === '72') h.push('Titel in der kleinsten Schriftstufe (72 px).');
      const b = f.querySelector<HTMLElement>('[data-testid="besetzung"]');
      const weg = Number(b?.dataset.weg ?? 0);
      if (b && (b.classList.contains('weg') || weg > 0 || b.scrollHeight > b.clientHeight + 2)) {
        h.push(
          b.classList.contains('weg')
            ? 'Besetzung hat keinen Platz.'
            : weg > 0
              ? `Besetzung gekürzt (${weg.toLocaleString('de-DE')} ${weg === 1 ? 'Name fehlt' : 'Namen fehlen'}).`
              : `Besetzung gekürzt (${b.dataset.zeilen ?? '?'} Zeilen sichtbar).`,
        );
      }
      const mehr = f.querySelector<HTMLElement>('[data-testid="mehr"]');
      if (mehr) h.push(`Nicht alle Termine passen (${mehr.textContent?.trim()}).`);
      gemessen = h;
    }, 600);
  }
  $effect(() => {
    void data.rahmen;
    gemessen = [];
  });
  onDestroy(() => clearTimeout(messung));

  const hinweise = $derived([...(data.blatt?.hinweise ?? []), ...gemessen]);
</script>

<svelte:head>
  <title>Vorlagen – Infobildschirme</title>
</svelte:head>

<div class="mit-hilfe">
  <h1>Vorlagen</h1>
  <Hilfe thema="vorlagen.uebersicht" name="Vorlagen" />
</div>
<p class="einleitung">
  Spiel jede Vorlage mit der echten Player-Oberfläche durch – Produktion für Produktion – und
  übernimm sie in eine Playlist.
</p>

<div class="aufbau">
  <nav aria-label="Vorlagen" class="vorlagen">
    <ul>
      {#each data.vorlagen as v (v.art)}
        <li>
          <a href={v.href} aria-current={v.art === data.art ? 'page' : undefined}>
            <span class="name">{v.name}</span>
            <span class="sg-meta">{v.beschreibung}</span>
          </a>
        </li>
      {/each}
    </ul>
  </nav>

  <div class="haupt">
    <form
      method="GET"
      data-sveltekit-replacestate
      class="karte einstellungen"
      data-sveltekit-keepfocus
      data-sveltekit-noscroll
    >
      <h2>{data.name}: Einstellungen</h2>
      <input type="hidden" name="v" value={data.art} />
      <input type="hidden" name="e" value="1" />
      <div class="abschnitt raster2">
        <div class="sg-field">
          <label class="sg-field__label" for="z">Ansicht</label>
          <select
            class="sg-field__input"
            id="z"
            name="z"
            value={data.ziel?.id ?? ''}
            aria-describedby="z-hinweis"
          >
            {#each data.ziele as z (z.id)}
              <option value={z.id}>
                {z.name}
              </option>
            {/each}
          </select>
          <span class="sg-field__hint" id="z-hinweis">
            Bestimmt den Bereich (Playlists, Darstellung).
          </span>
        </div>
        {#if data.art === 'fokus' && data.liste.length > 0}
          <div class="sg-field">
            <label class="sg-field__label" for="p">Produktion</label>
            <select class="sg-field__input" id="p" name="p" value={data.blatt?.id ?? ''}>
              {#each data.liste as b (b.id)}
                <option value={b.id}>{b.titel}{b.untertitel ? ` – ${b.untertitel}` : ''}</option>
              {/each}
            </select>
          </div>
        {:else if data.blatt}
          <input type="hidden" name="p" value={data.blatt.id} />
        {/if}
      </div>

      <div class="abschnitt">
        <SpielstaettenWahl
          name="so"
          orte={data.orte}
          gewaehlt={data.werte.auswahl.spielstaetten}
          termine={data.jeOrt}
        />
        {#if data.art !== 'fokus' && data.sparten.length > 0}
          <PillenWahl
            name="sp"
            legende="Sparten"
            werte={data.sparten}
            gewaehlt={data.werte.auswahl.sparten}
            hinweis="Keine gewählt: alle Sparten."
          />
          <p class="und">
            Gezeigt wird, was in einer gewählten Spielstätte liegt <strong>und</strong> zu einer gewählten
            Sparte gehört.
          </p>
        {/if}
      </div>

      <div class="abschnitt raster3">
        <fieldset class="gruppe">
          <legend class="sg-field__label">Format</legend>
          <div class="segmente">
            <label class="segment">
              <input type="radio" name="f" value="quer" checked={data.format === 'quer'} />
              <Format art="quer" variante="wort" lang />
            </label>
            <label class="segment">
              <input type="radio" name="f" value="hoch" checked={data.format === 'hoch'} />
              <Format art="hoch" variante="wort" lang />
            </label>
          </div>
        </fieldset>
        {#if data.art === 'auswahl'}
          <div class="sg-field">
            <label class="sg-field__label" for="n">Höchstens Produktionen</label>
            <input
              class="sg-field__input schmal"
              id="n"
              name="n"
              type="number"
              min="1"
              max={data.auswahlMax}
              value={data.werte.auswahl.anzahl}
            />
          </div>
          <div class="sg-field">
            <label class="sg-field__label" for="d">Nächste Vorstellung innerhalb von</label>
            <select class="sg-field__input" id="d" name="d" value={String(data.werte.auswahl.tage)}>
              {#each data.auswahlTage as t (t)}<option value={String(t)}>{t} Tagen</option>{/each}
            </select>
          </div>
        {/if}
        {#if data.art !== 'monat'}
          <div class="sg-field">
            <label class="sg-field__label" for="t">Termine</label>
            <select class="sg-field__input" id="t" name="t" value={String(data.werte.termine)}>
              <option value={String(data.termineAlle)}>alle, die passen</option>
              {#each [0, 1, 2, 3, 4, 5] as n (n)}<option value={String(n)}>{n}</option>{/each}
            </select>
          </div>
          <fieldset class="gruppe">
            <legend class="sg-field__label">Zeigen</legend>
            <div class="nebeneinander">
              <label class="haken">
                <input type="checkbox" name="b" value="1" checked={data.werte.bild} /> Bild
              </label>
              <label class="haken">
                <input type="checkbox" name="s" value="1" checked={data.werte.besetzung} /> Besetzung
              </label>
            </div>
          </fieldset>
        {/if}
      </div>

      <div class="abschnitt fuss">
        {#if data.art === 'fokus'}
          <label class="haken">
            <input type="checkbox" name="nur" value="1" checked={data.werte.nurHinweise} />
            Nur Produktionen mit Hinweisen (Bild, Nachweis, Termine)
          </label>
        {/if}
        <button class="sg-btn sg-btn--primary"><Icon fuer="Anzeigen" /> Anzeigen</button>
      </div>
    </form>

    <section class="karte" aria-labelledby="vorschau-titel">
      <h2 id="vorschau-titel">Vorschau</h2>
      {#if data.art === 'monat'}
        <p class="sg-meta">
          Die Termine der Ansicht bis zum Monatsende (in der letzten Woche bis zum Ende des nächsten
          Monats); die Seiten wechseln von selbst.
        </p>
      {/if}
      {#if data.art === 'fokus' || data.art === 'auswahl'}
        {#if data.liste.length === 0}
          <div class="sg-notice sg-notice--info" role="status">
            <span>
              {data.art === 'auswahl'
                ? 'Die Auswahl findet in dieser Ansicht keine Produktion.'
                : data.werte.nurHinweise && data.anzahlGesamt > 0
                  ? 'Keine Produktion mit Hinweisen.'
                  : 'Keine Produktion mit kommenden Vorstellungen.'}
            </span>
          </div>
        {:else}
          <div class="blaettern">
            {#if data.zurueck}
              <a
                class="sg-btn sg-btn--secondary"
                href={data.zurueck}
                data-sveltekit-noscroll
                data-sveltekit-keepfocus
              >
                <Icon fuer="Vorherige" />Vorherige
              </a>
            {/if}
            <p class="stelle" aria-live="polite">
              <strong>{data.index + 1} von {data.liste.length}:</strong>
              {data.blatt?.titel}
              {#if data.blatt?.naechste}<span class="sg-meta block">
                  nächste Vorstellung {datumZeit(data.blatt.naechste)}
                </span>{/if}
            </p>
            {#if data.weiter}
              <a
                class="sg-btn sg-btn--secondary"
                href={data.weiter}
                bind:this={weiterLink}
                data-sveltekit-noscroll
                data-sveltekit-keepfocus
                data-sveltekit-replacestate={automatisch ? '' : 'off'}
              >
                <Icon fuer="Nächste" />Nächste
              </a>
              <button
                type="button"
                class="sg-btn sg-btn--secondary"
                aria-pressed={automatisch}
                onclick={umschalten}
              >
                <Icon fuer={automatisch ? 'Anhalten' : 'Automatisch weiter'} />{automatisch
                  ? 'Anhalten'
                  : 'Automatisch weiter'}
              </button>
            {/if}
          </div>
        {/if}
      {/if}

      {#if data.rahmen}
        <Geraet passend>
          <div class={`vorschau vorschau--${data.format}`}>
            {#key data.rahmen}
              <iframe
                bind:this={rahmen}
                title={`Vorschau ${data.format === 'quer' ? 'Querformat' : 'Hochformat'}: ${data.blatt?.titel ?? data.name}`}
                src={data.rahmen}
                tabindex="-1"
                onload={() => messen()}
              ></iframe>
            {/key}
          </div>
        </Geraet>
      {/if}

      {#if (data.art === 'fokus' || data.art === 'auswahl') && data.blatt}
        <h3 class="unter">Hinweise</h3>
        <div role="status">
          <ul class="hinweise">
            {#each hinweise as h (h)}
              <li>{h}</li>
            {:else}
              <li>Keine Auffälligkeiten.</li>
            {/each}
          </ul>
        </div>
      {/if}
    </section>

    {#if data.rahmen}
      <section class="karte" aria-labelledby="uebernehmen-titel">
        <h2 id="uebernehmen-titel">In Playlist übernehmen</h2>
        {#if form?.fehler}
          <div class="sg-notice sg-notice--error abstand" role="alert">
            <span>{form.fehler}</span>
          </div>
        {/if}
        {#if data.playlists.length === 0}
          <p>
            In diesem Bereich gibt es noch keine Playlist.
            <a class="sg-btn sg-btn--secondary" href="/inhalte/playlists/neu">
              <Icon fuer="Playlist anlegen" />Playlist anlegen
            </a>
          </p>
        {:else}
          <form method="POST" action="?/uebernehmen" use:enhance class="uebernehmen">
            <input type="hidden" name="art" value={data.art} />
            {#if data.art === 'fokus'}
              <input type="hidden" name="produktion" value={data.blatt?.id ?? ''} />
              <input type="hidden" name="leer" value="ueberspringen" />
              <input type="hidden" name="titel" value="" />
              <input type="hidden" name="untertitel" value="" />
            {/if}
            {#if data.art === 'monat'}
              <input type="hidden" name="leer" value="hinweis" />
            {:else}
              <input type="hidden" name="termine" value={String(data.werte.termine)} />
              {#if data.werte.bild}<input type="hidden" name="bild" value="ja" />{/if}
              {#if data.werte.besetzung}<input type="hidden" name="besetzung" value="ja" />{/if}
            {/if}
            {#each data.werte.auswahl.spielstaetten as o (o)}<input
                type="hidden"
                name="spielstaetten"
                value={o}
              />{/each}
            {#if data.art !== 'fokus'}
              {#each data.werte.auswahl.sparten as s (s)}<input
                  type="hidden"
                  name="sparten"
                  value={s}
                />{/each}
            {/if}
            {#if data.art === 'auswahl'}
              <input type="hidden" name="anzahl" value={String(data.werte.auswahl.anzahl)} />
              <input type="hidden" name="tage" value={String(data.werte.auswahl.tage)} />
            {/if}
            <div class="sg-field">
              <label class="sg-field__label" for="playlist">Playlist</label>
              <select class="sg-field__input" id="playlist" name="playlist">
                {#each data.playlists as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
              </select>
            </div>
            <button class="sg-btn sg-btn--primary">
              <Icon fuer={data.art === 'fokus' ? `„$“ übernehmen` : 'Übernehmen'} />{data.art ===
              'fokus'
                ? `„${data.blatt?.titel}“ übernehmen`
                : 'Übernehmen'}
            </button>
          </form>
        {/if}
      </section>
    {/if}
  </div>
</div>

<style>
  .einleitung {
    margin-bottom: var(--space-4);
  }
  .aufbau {
    display: grid;
    grid-template-columns: minmax(12rem, 16rem) minmax(0, 1fr);
    gap: var(--space-5);
    align-items: start;
  }
  @media (max-width: 900px) {
    .aufbau {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  .vorlagen ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--space-2);
  }
  .vorlagen a {
    display: grid;
    gap: var(--space-1);
    min-height: 44px;
    padding: var(--space-3);
    border-radius: var(--radius-md);
    border: 1px solid var(--line);
    text-decoration: none;
    color: inherit;
  }
  .vorlagen a[aria-current='page'] {
    border-color: var(--accent);
    box-shadow: inset 3px 0 0 var(--accent);
  }
  .name {
    font-weight: 600;
  }
  .haupt {
    display: grid;
    gap: var(--space-4);
    min-width: 0;
  }
  .einstellungen {
    display: grid;
    gap: var(--space-5);
  }
  .einstellungen h2 {
    margin: 0;
  }
  .abschnitt {
    display: grid;
    gap: var(--space-4);
  }
  .abschnitt + .abschnitt {
    border-top: 1px solid var(--line);
    padding-top: var(--space-5);
  }
  .raster2 {
    grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
    gap: var(--space-4) var(--space-5);
  }
  /* Flex statt Raster: Die Formatwahl (Icon und Wort je Knopf) ist breiter als eine
     13rem-Spalte und lief sonst in das Feld daneben. Sie behält ihre Breite, die Felder
     teilen sich den Rest und brechen um, wenn es eng wird. */
  .raster3 {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: var(--space-4) var(--space-5);
  }
  .raster3 > * {
    flex: 1 1 13rem;
    min-width: 0;
  }
  .raster3 > .gruppe:has(.segmente) {
    flex: 0 0 auto;
  }
  .fuss {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-3);
  }
  .fuss .sg-btn {
    margin-left: auto;
  }
  .und {
    margin: 0;
    padding: var(--space-3);
    border-radius: var(--radius-md);
    background: var(--surface-subtle);
    color: var(--ink-secondary);
  }
  .nebeneinander {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-4);
  }
  .segmente {
    display: inline-flex;
    justify-self: start;
    width: fit-content;
    gap: var(--space-1);
    padding: var(--space-1);
    border-radius: var(--radius-pill);
    background: var(--surface-page);
  }
  .segment {
    position: relative;
    display: inline-flex;
    align-items: center;
    min-height: 36px;
    padding: 0 var(--space-4);
    border-radius: var(--radius-pill);
    color: var(--ink-secondary);
    font-weight: 500;
    cursor: pointer;
  }
  .segment input {
    position: absolute;
    inset: 0;
    margin: 0;
    opacity: 0;
    cursor: pointer;
  }
  .segment:has(input:checked) {
    background: var(--ink);
    color: var(--ink-inverse);
  }
  .segment:has(input:focus-visible) {
    outline: var(--size-focus) solid var(--accent);
    outline-offset: 2px;
  }
  .gruppe {
    border: 0;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--space-1);
  }
  .haken {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    min-height: 44px;
  }
  .schmal {
    max-width: 8rem;
  }
  .blaettern {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-3);
    align-items: center;
    margin-bottom: var(--space-3);
  }
  .stelle {
    margin: 0;
    flex: 1 1 14rem;
  }
  .block {
    display: block;
  }
  .vorschau {
    position: relative;
    overflow: hidden;
    background: var(--preview-ground);
    border-radius: var(--radius-md);
  }
  .vorschau iframe {
    position: absolute;
    top: 0;
    left: 0;
    border: 0;
    transform-origin: 0 0;
  }
  .vorschau--quer {
    width: 768px;
    height: 432px;
  }
  .vorschau--quer iframe {
    width: 1920px;
    height: 1080px;
    transform: scale(0.4);
  }
  .vorschau--hoch {
    width: 324px;
    height: 576px;
  }
  .vorschau--hoch iframe {
    width: 1080px;
    height: 1920px;
    transform: scale(0.3);
  }
  @media (max-width: 1100px) {
    .vorschau--quer {
      width: 480px;
      height: 270px;
    }
    .vorschau--quer iframe {
      transform: scale(0.25);
    }
  }
  @media (max-width: 560px) {
    .vorschau--quer {
      width: 288px;
      height: 162px;
    }
    .vorschau--quer iframe {
      transform: scale(0.15);
    }
    .vorschau--hoch {
      width: 216px;
      height: 384px;
    }
    .vorschau--hoch iframe {
      transform: scale(0.2);
    }
  }
  .unter {
    margin-top: var(--space-4);
  }
  .hinweise {
    margin: var(--space-2) 0 0;
    padding-left: var(--space-5);
  }
  .uebernehmen {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    align-items: flex-end;
  }
  .abstand {
    margin-bottom: var(--space-3);
  }
</style>
