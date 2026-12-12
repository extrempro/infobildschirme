<script lang="ts">
  // Template „Produktion im Fokus“ (spec 7.4, decision 12/2026, after the printed boards):
  // landscape: image left over the full height, beside it the head (logo between two words),
  // the text (title, subtitle, leading team, cast) and a column with venue and dates, the web
  // address at the foot. Portrait: image on top, dates in two columns below the text.
  // Never text on the image; the title steps down (112 → 92 → 72 px) instead of being cut;
  // dates: as many as fit, then „+ N“. Series above the title, „Störer“ as a badge at the top
  // of the dates column (in the text when there is no column).
  import { tick } from 'svelte';
  import {
    besetzungKurz,
    besetzungNamen,
    groessteAnzahl,
    titelStufe,
    titelText,
    type FokusDaten,
  } from '../../lib/vorlagen.ts';
  import WebAdresse from './WebAdresse.svelte';

  let { daten, hoch, logo }: { daten: FokusDaten; hoch: boolean; logo: string | null } = $props();

  let titelEl = $state<HTMLElement>();
  let listeEl = $state<HTMLElement>();
  let textEl = $state<HTMLElement>();
  let besetzungEl = $state<HTMLElement>();
  /** Lines of the cast that fit below title and leading team (landscape all, portrait 2). */
  let besetzungZeilen = $state(2);
  /** Cast as shown (cut after whole names) and how many names it leaves out. */
  let besetzungText = $state('');
  let besetzungWeg = $state(0);
  let titelPx = $state(112);
  let sichtbar = $state(Number.POSITIVE_INFINITY);
  /** URL of a logo that failed to load (a new one is tried again) */
  let logoDefekt = $state<string | null>(null);

  /** Words of the head; „|“ separates items set apart (e.g. a list of sections). */
  const teile = (text: string) =>
    text
      .split('|')
      .map((x) => x.trim())
      .filter(Boolean);

  const titel = $derived(daten.titel);
  // Measure after every change of the title: lines = height / line height.
  $effect(() => {
    void titel;
    const el = titelEl;
    if (!el) return;
    void (async () => {
      // Measured without breaks inside words: a word wider than the box makes it scroll.
      const messen = (px: number) => {
        el.style.fontSize = `calc(${px} * var(--px))`;
        el.classList.add('messen');
        const zeile = parseFloat(getComputedStyle(el).lineHeight) || 1;
        const woerter = el.scrollWidth <= el.clientWidth + 1;
        el.classList.remove('messen');
        return { zeilen: Math.round(el.getBoundingClientRect().height / zeile), woerter };
      };
      await tick();
      // Own fonts arrive later than the slide: measured with a fallback font, a long word
      // would fit too easily and break later.
      if (document.fonts) await document.fonts.ready;
      titelPx = titelStufe(messen);
      el.style.fontSize = `calc(${titelPx} * var(--px))`;
    })();
  });

  // Dates: all are rendered, then only those that lie fully inside the list stay. When some
  // do not fit, the line „+ N“ takes its place below the list and the list is measured again.
  const termine = $derived(daten.termine);
  let knapp = $state(false);
  function ersterDraussen(): number {
    const liste = listeEl;
    if (!liste) return -1;
    const rahmen = liste.getBoundingClientRect();
    return [...liste.querySelectorAll<HTMLElement>('[data-termin]')].findIndex((g) => {
      const r = g.getBoundingClientRect();
      return r.bottom > rahmen.bottom + 0.5 || r.right > rahmen.right + 0.5;
    });
  }
  $effect(() => {
    void termine;
    void titelPx;
    sichtbar = Number.POSITIVE_INFINITY;
    knapp = false;
    void (async () => {
      await tick();
      if (ersterDraussen() === -1) return;
      knapp = true;
      await tick();
      sichtbar = Math.max(ersterDraussen(), 0);
    })();
  });
  // Cast: as many lines as are left in the text column (it is the last item there; decision
  // 12/2026: landscape without a fixed limit, portrait at most 2 lines so the dates keep their
  // room). Cut after whole names with „u. a.“, never inside a name; hidden only when not even
  // one line fits. Measured on a hidden copy of the paragraph with the same width and style.
  $effect(() => {
    const voll = daten.besetzung ?? '';
    void titelPx;
    const hoechstens = hoch ? 2 : Number.POSITIVE_INFINITY;
    besetzungText = voll;
    besetzungWeg = 0;
    besetzungZeilen = hoch ? 2 : 99;
    if (!voll) return;
    void (async () => {
      await tick();
      const text = textEl;
      const el = besetzungEl;
      if (!text || !el) return;
      const zeile = parseFloat(getComputedStyle(el).lineHeight) || 1;
      const frei = text.getBoundingClientRect().bottom - el.getBoundingClientRect().top;
      const platz = Math.min(hoechstens, Math.floor((frei + 0.5) / zeile));
      if (platz < 1) {
        besetzungZeilen = 0;
        return;
      }
      const probe = el.cloneNode() as HTMLElement;
      probe.removeAttribute('data-testid');
      probe.setAttribute('aria-hidden', 'true');
      probe.style.cssText = `position:absolute;visibility:hidden;display:block;width:${el.clientWidth}px`;
      text.appendChild(probe);
      const zeilenVon = (s: string) => {
        probe.textContent = s;
        return Math.round(probe.getBoundingClientRect().height / zeile);
      };
      const namen = besetzungNamen(voll);
      let gezeigt = besetzungKurz(namen, namen.length);
      let weg = 0;
      if (zeilenVon(gezeigt) > platz && namen.length > 1) {
        const n = groessteAnzahl(
          namen.length - 1,
          (k) => zeilenVon(besetzungKurz(namen, k)) <= platz,
        );
        gezeigt = besetzungKurz(namen, n);
        weg = namen.length - Math.max(n, 1);
      }
      // still too long (no commas, or one very long name): the line clamp cuts with „…“
      besetzungZeilen = Math.min(platz, zeilenVon(gezeigt));
      probe.remove();
      besetzungText = gezeigt;
      besetzungWeg = weg;
    })();
  });
  const gezeigt = $derived(termine.slice(0, sichtbar));
  const mehr = $derived(knapp ? termine.length - Math.min(sichtbar, termine.length) : 0);
</script>

<div
  class="fokus"
  class:hoch
  class:ohne-bild={!daten.bild}
  data-testid="vorlage-fokus"
  data-titel-px={titelPx}
  style:--akzent={daten.farbe}
>
  {#if daten.bild}
    <div class="bildbereich">
      <img class="bild" src={daten.bild.url} alt={daten.bild.alt} decoding="async" />
      {#if daten.bild.nachweis}
        <p class="nachweis" data-testid="nachweis">{daten.bild.nachweis}</p>
      {/if}
    </div>
  {/if}
  <div class="inhalt">
    {#if (logo && logoDefekt !== logo) || daten.kopf}
      <div class="kopf" class:nur-logo={!daten.kopf} data-testid="kopf">
        {#if daten.kopf}
          <span class="wort links">
            {#each teile(daten.kopf.links) as w, i (i)}<span>{w}</span>{/each}
          </span>
        {/if}
        {#if logo && logoDefekt !== logo}
          <img class="logo" src={logo} alt="" onerror={() => (logoDefekt = logo)} />
        {/if}
        {#if daten.kopf}
          <span class="wort rechts">
            {#each teile(daten.kopf.rechts) as w, i (i)}<span>{w}</span>{/each}
          </span>
        {/if}
      </div>
    {/if}
    <div class="mitte">
      <div class="text" bind:this={textEl}>
        {#if daten.reihe}
          <p class="reihe" data-testid="reihe">{daten.reihe}</p>
        {/if}
        {#if daten.stoerer && !(termine.length > 0 || daten.spielstaette)}
          <p class="stoerer" data-testid="stoerer">{daten.stoerer}</p>
        {/if}
        <h1 class="titel" bind:this={titelEl} style:font-size="calc({titelPx} * var(--px))">
          {titelText(daten.titel)}
        </h1>
        {#if daten.untertitel}
          <p class="untertitel">{daten.untertitel}</p>
        {/if}
        {#if daten.leitung.length > 0}
          <dl class="leitung">
            {#each daten.leitung as l, i (i)}
              <div>
                <dt>{l.rolle}</dt>
                <dd>{l.namen}</dd>
              </div>
            {/each}
          </dl>
        {/if}
        {#if daten.besetzung}
          <p
            class="besetzung"
            class:weg={besetzungZeilen < 1}
            data-testid="besetzung"
            data-zeilen={besetzungZeilen}
            data-weg={besetzungWeg}
            bind:this={besetzungEl}
            style:--zeilen={besetzungZeilen}
          >
            {besetzungText}
          </p>
        {/if}
      </div>
      {#if termine.length > 0 || daten.spielstaette}
        <div class="spalte">
          {#if daten.stoerer}
            <p class="stoerer" data-testid="stoerer">{daten.stoerer}</p>
          {/if}
          {#if daten.spielstaette}
            <p class="ort">{daten.spielstaette}</p>
          {/if}
          {#if termine.length > 0}
            <div class="liste" bind:this={listeEl}>
              <table class="termine">
                <caption class="unsichtbar">Termine</caption>
                {#each gezeigt as t (t.id)}
                  <tbody data-termin={t.id}>
                    {#if t.hinweis || t.ort}
                      <tr class="notiz">
                        <td colspan="3">{[t.ort, t.hinweis].filter(Boolean).join(' · ')}</td>
                      </tr>
                    {/if}
                    <tr class="zeile">
                      <td class="tag">{t.wochentag}</td>
                      <td class="datum">{t.datum}</td>
                      <td class="zeit">{t.uhrzeit}</td>
                    </tr>
                  </tbody>
                {/each}
              </table>
            </div>
            {#if knapp}
              <p class="mehr" data-testid="mehr">
                +&#8239;{mehr}<span class="unsichtbar"> weitere Termine</span>
              </p>
            {/if}
          {/if}
        </div>
      {/if}
    </div>
    {#if daten.fuss}
      <WebAdresse adresse={daten.fuss} qr={daten.qr} klein />
    {/if}
  </div>
</div>

<style>
  .fokus {
    --farbe: var(--akzent, var(--screen-accent));
    --schrift-titel: var(--fokus-schrift-titel, var(--type-screen-title-family));
    --schrift-text: var(--fokus-schrift-text, var(--type-screen-body-family));
    position: absolute;
    inset: 0;
    display: grid;
    grid-template-columns: 37.5% 1fr;
    background: var(--screen-ground);
    color: var(--screen-ink);
    font-family: var(--schrift-text);
  }
  .fokus.hoch {
    grid-template-columns: 1fr;
    grid-template-rows: 32% 1fr;
  }
  .fokus.ohne-bild {
    grid-template-columns: 1fr;
    grid-template-rows: 1fr;
  }
  p,
  h1,
  dl,
  dd {
    margin: 0;
  }
  .bildbereich {
    position: relative;
    display: flex;
    min-width: 0;
    min-height: 0;
  }
  .bild {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  /* Credit beside the image, never on it: vertical in the margin, below it in portrait. */
  .nachweis {
    position: absolute;
    left: 100%;
    bottom: 5cqh;
    padding-left: calc(8 * var(--px));
    writing-mode: vertical-rl;
    transform: rotate(180deg);
    font-size: calc(22 * var(--px));
    line-height: 1.2;
    color: var(--ink-muted);
    white-space: nowrap;
  }
  .hoch .nachweis {
    left: auto;
    right: 5cqw;
    bottom: auto;
    top: 100%;
    padding: calc(6 * var(--px)) 0 0;
    writing-mode: horizontal-tb;
    transform: none;
  }
  .inhalt {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    padding: calc(56 * var(--px)) 5cqw 5cqh calc(44 * var(--px));
    gap: calc(40 * var(--px));
  }
  .hoch .inhalt {
    padding: calc(56 * var(--px)) 5cqw 5cqh;
  }
  .ohne-bild .inhalt {
    padding-left: 5cqw;
  }

  .kopf {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: calc(40 * var(--px));
    min-height: calc(68 * var(--px));
    font-size: calc(30 * var(--px));
    line-height: 1.2;
    text-transform: uppercase;
    letter-spacing: 0.02em;
  }
  .wort {
    flex: 1;
    display: flex;
    flex-wrap: wrap;
    gap: 0 calc(44 * var(--px));
  }
  .links {
    justify-content: flex-end;
    text-align: right;
  }
  .logo {
    /* from 0.66.0 the height follows the image (at most 100 px): a wide logo no longer leaves
       an empty strip; without head words it may use more width */
    height: auto;
    max-height: calc(100 * var(--px));
    max-width: 30%;
    object-fit: contain;
  }
  .nur-logo .logo {
    max-width: 60%;
  }

  .mitte {
    flex: 1;
    display: flex;
    gap: calc(40 * var(--px));
    min-height: 0;
  }
  .hoch .mitte {
    flex-direction: column;
  }
  .text {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: calc(28 * var(--px));
    min-width: 0;
    /* clip instead of hidden, with a margin: accents of capitals (Ä, Ö, Ü) stand above the
       line box of the title and were cut off (from 0.66.0); the layout stays the same */
    overflow: clip;
    overflow-clip-margin: 1em;
    color: var(--farbe);
  }
  .hoch .text {
    flex: 0 0 auto;
    max-height: 60%;
  }
  .titel {
    font-family: var(--schrift-titel);
    font-weight: var(--type-screen-title-weight);
    line-height: var(--type-screen-title-line);
    text-transform: uppercase;
    /* Never hyphenate (design rule: step the title down instead); only a word that does not
       fit even at the smallest step breaks, without a hyphen. */
    overflow-wrap: break-word;
    hyphens: manual;
  }
  .titel:global(.messen) {
    overflow-wrap: normal;
  }
  .reihe {
    margin-bottom: calc(-12 * var(--px));
    font-size: calc(34 * var(--px));
    font-weight: 600;
    line-height: 1.2;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  /* „Störer“: white on the production's colour (contrast ≥ 4.5 : 1 is checked for the colours). */
  .stoerer {
    align-self: flex-start;
    max-width: calc(420 * var(--px));
    padding: calc(8 * var(--px)) calc(16 * var(--px));
    background: var(--farbe);
    color: var(--screen-ground);
    font-size: calc(30 * var(--px));
    font-weight: 600;
    line-height: 1.2;
    text-transform: uppercase;
  }
  .hoch .stoerer {
    max-width: none;
  }
  .untertitel {
    margin-top: calc(-12 * var(--px));
    font-weight: var(--type-screen-subtitle-weight);
    font-size: calc(44 * var(--px));
    line-height: var(--type-screen-subtitle-line);
    text-transform: uppercase;
  }
  .leitung {
    display: flex;
    flex-direction: column;
    gap: calc(16 * var(--px));
    font-size: calc(34 * var(--px));
    line-height: var(--type-screen-body-line);
  }
  .besetzung {
    font-size: calc(34 * var(--px));
    line-height: var(--type-screen-body-line);
    /* as many lines as the column has room for (measured, cut after whole names); portrait
       at most 2: the line is twice as wide and leaves room for the dates. The clamp is only
       the safety net for a cast without commas. Without flex-shrink: 0 the flex column would
       squeeze the clamped box to zero height. */
    flex-shrink: 0;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: var(--zeilen, 2);
    line-clamp: var(--zeilen, 2);
    overflow: hidden;
  }
  .besetzung.weg {
    display: none;
  }

  .spalte {
    flex: 0 0 auto;
    display: flex;
    flex-direction: column;
    gap: calc(20 * var(--px));
    min-height: 0;
  }
  .hoch .spalte {
    flex: 1 1 0;
  }
  .ort {
    max-width: calc(300 * var(--px));
    font-size: calc(34 * var(--px));
    font-weight: 600;
    line-height: 1.2;
  }
  .hoch .ort {
    max-width: none;
  }
  .liste {
    flex: 1;
    min-height: 0;
    overflow: hidden;
  }
  .hoch .liste {
    columns: 2;
    column-gap: calc(64 * var(--px));
    column-fill: auto;
  }
  .termine {
    border-collapse: collapse;
    font-size: calc(40 * var(--px));
    line-height: var(--type-screen-dates-line);
    font-variant-numeric: tabular-nums;
  }
  .hoch .termine {
    width: 100%;
  }
  .termine tbody {
    break-inside: avoid;
  }
  .zeile td {
    padding: calc(4 * var(--px)) calc(24 * var(--px)) calc(6 * var(--px)) 0;
    border-bottom: calc(2 * var(--px)) solid var(--screen-ink);
    white-space: nowrap;
  }
  .zeile td:last-child {
    padding-right: 0;
  }
  .datum,
  .zeit {
    text-align: right;
  }
  .notiz td {
    padding-top: calc(8 * var(--px));
    max-width: calc(300 * var(--px));
    font-size: calc(30 * var(--px));
    line-height: 1.2;
    color: var(--farbe);
  }
  .mehr {
    align-self: flex-start;
    padding: calc(2 * var(--px)) calc(10 * var(--px));
    font-size: calc(30 * var(--px));
    background: var(--surface-subtle);
  }

  .unsichtbar {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
