<script lang="ts">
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
  const auswahlGewaehlt = (liste: string[], wert: string) => liste.includes(wert);
</script>

<svelte:head>
  <title>Vorlagen – Infobildschirme</title>
</svelte:head>

<h1>Vorlagen</h1>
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
      <div class="felder">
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
                {z.name}{z.ohneAnzeigegruppen ? ' (keine Anzeigegruppen)' : ''}
              </option>
            {/each}
          </select>
          <span class="sg-field__hint" id="z-hinweis">Bestimmt, welche Termine erscheinen.</span>
        </div>
        <fieldset class="gruppe">
          <legend class="sg-field__label">Format</legend>
          <label class="haken">
            <input type="radio" name="f" value="quer" checked={data.format === 'quer'} /> Querformat
          </label>
          <label class="haken">
            <input type="radio" name="f" value="hoch" checked={data.format === 'hoch'} /> Hochformat
          </label>
        </fieldset>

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

        {#if data.art === 'auswahl'}
          <fieldset class="gruppe">
            <legend class="sg-field__label">Spielstätten</legend>
            <span class="sg-meta">Keine gewählt = alle.</span>
            {#each data.orte as o (o)}
              <label class="haken">
                <input
                  type="checkbox"
                  name="so"
                  value={o}
                  checked={auswahlGewaehlt(data.werte.auswahl.spielstaetten, o)}
                />
                {o}
              </label>
            {/each}
          </fieldset>
          {#if data.sparten.length > 0}
            <fieldset class="gruppe">
              <legend class="sg-field__label">Sparten</legend>
              <span class="sg-meta">Keine gewählt = alle.</span>
              {#each data.sparten as s (s)}
                <label class="haken">
                  <input
                    type="checkbox"
                    name="sp"
                    value={s}
                    checked={auswahlGewaehlt(data.werte.auswahl.sparten, s)}
                  />
                  {s}
                </label>
              {/each}
            </fieldset>
          {/if}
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

        {#if data.art === 'heute'}
          <div class="sg-field">
            <label class="sg-field__label" for="o">Spielstätte</label>
            <select class="sg-field__input" id="o" name="o" value={data.werte.ort}>
              <option value="">Alle</option>
              {#each data.orte as o (o)}<option value={o}>{o}</option>{/each}
            </select>
          </div>
        {:else if data.art !== 'monat'}
          <div class="sg-field">
            <label class="sg-field__label" for="t">Termine</label>
            <select class="sg-field__input" id="t" name="t" value={String(data.werte.termine)}>
              <option value={String(data.termineAlle)}>alle, die passen</option>
              {#each [0, 1, 2, 3, 4, 5] as n (n)}<option value={String(n)}>{n}</option>{/each}
            </select>
          </div>
          <fieldset class="gruppe">
            <legend class="sg-field__label">Zeigen</legend>
            <label class="haken">
              <input type="checkbox" name="b" value="1" checked={data.werte.bild} /> Bild
            </label>
            <label class="haken">
              <input type="checkbox" name="s" value="1" checked={data.werte.besetzung} /> Besetzung
            </label>
          </fieldset>
          {#if data.art === 'fokus'}
            <fieldset class="gruppe">
              <legend class="sg-field__label">Filter</legend>
              <label class="haken">
                <input type="checkbox" name="nur" value="1" checked={data.werte.nurHinweise} />
                Nur Produktionen mit Hinweisen (Bild, Nachweis, Termine)
              </label>
            </fieldset>
          {/if}
        {/if}
      </div>
      <div class="knoepfe">
        <button class="sg-btn sg-btn--primary">Anzeigen</button>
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
                ‹ Vorherige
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
                Nächste ›
              </a>
              <button
                type="button"
                class="sg-btn sg-btn--secondary"
                aria-pressed={automatisch}
                onclick={umschalten}
              >
                {automatisch ? 'Anhalten' : 'Automatisch weiter'}
              </button>
            {/if}
          </div>
        {/if}
      {/if}

      {#if data.rahmen}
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
            In diesem Bereich gibt es noch keine Playlist. <a href="/inhalte/playlists/neu">
              Playlist anlegen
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
            {#if data.art === 'heute'}
              <input type="hidden" name="spielstaette" value={data.werte.ort} />
              <input type="hidden" name="leer" value="hinweis" />
            {:else if data.art === 'monat'}
              <input type="hidden" name="leer" value="hinweis" />
            {:else}
              <input type="hidden" name="termine" value={String(data.werte.termine)} />
              {#if data.werte.bild}<input type="hidden" name="bild" value="ja" />{/if}
              {#if data.werte.besetzung}<input type="hidden" name="besetzung" value="ja" />{/if}
            {/if}
            {#if data.art === 'auswahl'}
              {#each data.werte.auswahl.spielstaetten as o (o)}<input
                  type="hidden"
                  name="spielstaetten"
                  value={o}
                />{/each}
              {#each data.werte.auswahl.sparten as s (s)}<input
                  type="hidden"
                  name="sparten"
                  value={s}
                />{/each}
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
              {data.art === 'fokus' ? `„${data.blatt?.titel}“ übernehmen` : 'Übernehmen'}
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
  .felder {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3) var(--space-5);
    align-items: flex-start;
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
  .knoepfe {
    margin-top: var(--space-4);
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
