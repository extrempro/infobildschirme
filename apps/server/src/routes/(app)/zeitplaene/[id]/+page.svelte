<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import { kalenderText } from '#lib/inhalte-text.ts';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  type Ebene = keyof typeof data.ebenen;
  const LEGENDE: Ebene[] = ['sonder', 'ausnahme', 'abschaltzeit', 'spielplan', 'fest', 'rueckfall'];
  const breite = (von: number, bis: number, laenge: number) =>
    `left: ${(von / laenge) * 100}%; width: ${((bis - von) / laenge) * 100}%`;
  const kurz = (datum: string) => {
    const [, m, d] = datum.split('-').map(Number);
    return `${d}.${m}.`;
  };
  const sonntag = $derived(data.woche[6]!.datum);
  const r = $derived(data.reise.ergebnis);
</script>

<svelte:head>
  <title>Zeitplan {data.gruppe.name} – Infobildschirme</title>
</svelte:head>

<p class="zurueck"><a href="/zeitplaene">Zurück zu den Zeitplänen</a></p>
<h1>Zeitplan: {data.gruppe.name}</h1>
<p class="einleitung">
  {data.bildschirme.length === 0
    ? 'Noch kein Bildschirm in dieser Gruppe.'
    : data.bildschirme.map((b) => `${b.name} (${b.kuerzel})`).join(', ')}
</p>

<section class="karte" aria-labelledby="pruefung-titel">
  <h2 id="pruefung-titel">Prüfung</h2>
  <p class="sg-meta unter-titel">
    Heute bis {kalenderText(data.ende)}. Ausgewertet wie auf dem Player.
  </p>
  {#if data.hinweise.length === 0}
    <div class="sg-notice sg-notice--ok">
      <span>Alles klar: keine Lücken und keine Hinweise.</span>
    </div>
  {:else}
    <ul class="hinweise">
      {#each data.hinweise as h, i (i)}
        <li class={`sg-notice ${h.schwere === 'warnung' ? 'sg-notice--warn' : 'sg-notice--info'}`}>
          <span><strong>{h.schwere === 'warnung' ? 'Achtung:' : 'Hinweis:'}</strong> {h.text}</span>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<section class="karte" aria-labelledby="woche-titel">
  <h2 id="woche-titel">Woche {kurz(data.montag)}–{kurz(sonntag)}</h2>
  <nav class="blaettern" aria-label="Woche wählen">
    {#if data.vorher}
      <a class="sg-btn sg-btn--secondary" href={`?woche=${data.vorher}`}>
        <Icon fuer="Vorherige Woche" /> Vorherige Woche
      </a>
    {/if}
    {#if data.nachher}
      <a class="sg-btn sg-btn--secondary" href={`?woche=${data.nachher}`}>
        <Icon fuer="Nächste Woche" /> Nächste Woche
      </a>
    {/if}
  </nav>
  <ul class="legende" aria-label="Legende">
    {#each LEGENDE as e (e)}
      <li><span class={`farbe ebene-${e}`} aria-hidden="true"></span>{data.ebenen[e]}</li>
    {/each}
  </ul>

  <div class="skala" aria-hidden="true">
    {#each [0, 6, 12, 18, 24] as h (h)}<span style={`left: ${(h / 24) * 100}%`}>{h}</span>{/each}
  </div>
  <ol class="tage">
    {#each data.woche as tag (tag.datum)}
      <li class="tag" class:heute={tag.datum === data.heute}>
        <h3 class="tag-name">
          {tag.text}{#if tag.datum === data.heute}<span class="vh"> (heute)</span>{/if}
        </h3>
        <div class="balken" aria-hidden="true">
          {#each tag.balken as s (s.von)}
            <span
              class={`stueck ebene-${s.ebene}`}
              style={breite(s.von, s.bis, tag.laenge)}
              title={`${s.vonZeit}–${s.bisZeit} ${s.text} (${data.ebenen[s.ebene]})`}
            >
              {s.bis - s.von >= 150 ? s.text : ''}
            </span>
          {/each}
        </div>
        <ul class="vh">
          {#each tag.balken as s (s.von)}
            <li>{s.vonZeit}–{s.bisZeit}: {s.text} ({data.ebenen[s.ebene]})</li>
          {/each}
        </ul>
        <details>
          <summary>Ebenen</summary>
          {#each tag.spuren as spur (spur.ebene)}
            <div class="spur">
              <span class="spur-name">{data.ebenen[spur.ebene]}</span>
              <div class="balken schmal" aria-hidden="true">
                {#each spur.stuecke as s (s.von)}
                  <span
                    class={`stueck ebene-${s.ebene}`}
                    style={breite(s.von, s.bis, tag.laenge)}
                    title={`${s.vonZeit}–${s.bisZeit} ${s.text}`}
                  ></span>
                {/each}
              </div>
              <p class="vh">
                {spur.stuecke.length === 0
                  ? 'nichts'
                  : spur.stuecke.map((s) => `${s.vonZeit}–${s.bisZeit} ${s.text}`).join('; ')}
              </p>
            </div>
          {/each}
        </details>
      </li>
    {/each}
  </ol>
</section>

<section class="karte" aria-labelledby="reise-titel">
  <h2 id="reise-titel">Zeitreise</h2>
  <p class="sg-meta unter-titel">Was läuft zu einem Zeitpunkt – und welche Ebene entscheidet.</p>
  <form method="GET" data-sveltekit-replacestate class="formular-zeile">
    <input type="hidden" name="woche" value={data.montag} />
    <div class="sg-field" class:sg-field--error={!!data.reise.fehler}>
      <label class="sg-field__label" for="reise-datum">Datum</label>
      <input
        class="sg-field__input"
        id="reise-datum"
        name="datum"
        type="date"
        min={data.heute}
        max={data.ende}
        value={data.reise.datum}
        aria-invalid={data.reise.fehler ? 'true' : undefined}
        aria-describedby={data.reise.fehler ? 'reise-fehler' : undefined}
      />
    </div>
    <div class="sg-field">
      <label class="sg-field__label" for="reise-uhrzeit">Uhrzeit</label>
      <input
        class="sg-field__input"
        id="reise-uhrzeit"
        name="uhrzeit"
        type="time"
        value={data.reise.uhrzeit}
      />
    </div>
    <fieldset class="formate">
      <legend class="sg-field__label">Format</legend>
      {#each ['quer', 'hoch'] as const as f (f)}
        <label class="haken">
          <input type="radio" name="format" value={f} checked={data.reise.format === f} />
          {f === 'quer' ? 'Querformat' : 'Hochformat'}
        </label>
      {/each}
    </fieldset>
    <button class="sg-btn sg-btn--primary"><Icon fuer="Anzeigen" /> Anzeigen</button>
  </form>
  {#if data.reise.fehler}
    <div class="sg-notice sg-notice--error" role="alert" id="reise-fehler">
      <span>{data.reise.fehler}</span>
    </div>
  {/if}
  <div class="ergebnis" role="status">
    <p>
      <strong>{kalenderText(r.datum)}, {r.uhrzeit} Uhr:</strong>
      {r.text}
      <span class={`chip ebene-${r.ebene}`}>{r.ebeneText}</span>
    </p>
  </div>
  {#if data.vorschau}
    <div class={`vorschau vorschau--${data.reise.format}`}>
      {#key `${data.reise.zeitpunkt}|${data.reise.format}`}
        <iframe
          title={`Vorschau der Player-Oberfläche am ${kalenderText(r.datum)} um ${r.uhrzeit} Uhr`}
          src={`/vorschau/player/${data.gruppe.id}/${data.reise.format}/index.html?zeit=${encodeURIComponent(data.reise.zeitpunkt)}`}
          tabindex="-1"
        ></iframe>
      {/key}
    </div>
    <p class="sg-meta">
      Die echte Player-Oberfläche mit den Inhalten dieser Gruppe; sie läuft ab dem gewählten
      Zeitpunkt weiter. Ohne Ton, ohne Notfall.
    </p>
  {/if}
  <table class="ebenen-tabelle">
    <caption class="vh">Was jede Ebene zu diesem Zeitpunkt sagt</caption>
    <thead>
      <tr><th scope="col">Ebene</th><th scope="col">Sagt</th></tr>
    </thead>
    <tbody>
      {#each r.spuren as s (s.ebene)}
        <tr class:entscheidet={s.ebene === r.ebene}>
          <th scope="row">{s.ebeneText}</th>
          <td>{s.text ?? '–'}{s.ebene === r.ebene ? ' (entscheidet)' : ''}</td>
        </tr>
      {/each}
    </tbody>
  </table>
</section>

<style>
  .zurueck {
    margin: 0 0 var(--space-2);
  }
  .unter-titel {
    margin: calc(-1 * var(--space-2)) 0 var(--space-3);
  }
  .hinweise {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: var(--space-2);
  }
  .blaettern {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-bottom: var(--space-3);
  }
  .legende {
    list-style: none;
    padding: 0;
    margin: 0 0 var(--space-3);
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-4);
    font-size: var(--type-meta-size);
    line-height: var(--type-meta-line);
    color: var(--ink-secondary);
  }
  .legende li {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .farbe {
    display: inline-block;
    width: 16px;
    height: 16px;
    border-radius: var(--radius-sm);
  }
  .tage {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .tag {
    padding: var(--space-2) 0;
    border-top: 1px solid var(--line);
  }
  .tag.heute .tag-name {
    color: var(--accent-strong);
  }
  .tag-name {
    margin: 0 0 var(--space-1);
    font-size: var(--type-label-size);
    line-height: var(--type-label-line);
    font-weight: var(--type-label-weight);
  }
  .skala {
    position: relative;
    height: 20px;
    font-size: var(--type-meta-size);
    color: var(--ink-muted);
  }
  .skala span {
    position: absolute;
    transform: translateX(-50%);
  }
  .skala span:first-child {
    transform: none;
  }
  .skala span:last-child {
    transform: translateX(-100%);
  }
  .balken {
    position: relative;
    height: 32px;
    border-radius: var(--radius-sm);
    background: var(--surface-subtle);
    overflow: hidden;
  }
  .balken.schmal {
    height: 12px;
  }
  .stueck {
    position: absolute;
    top: 0;
    bottom: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    padding: 0 var(--space-1);
    font-size: var(--type-meta-size);
    line-height: 32px;
    border-right: 2px solid var(--surface-card);
  }
  details {
    margin-top: var(--space-1);
  }
  summary {
    cursor: pointer;
    min-height: var(--size-touch);
    display: flex;
    align-items: center;
    color: var(--accent);
    font-size: var(--type-meta-size);
  }
  .spur {
    display: grid;
    grid-template-columns: minmax(6rem, 10rem) 1fr;
    gap: 0 var(--space-2);
    align-items: center;
    margin-bottom: var(--space-1);
  }
  .spur-name {
    font-size: var(--type-meta-size);
    color: var(--ink-secondary);
  }
  .ebene-fest {
    background: var(--accent-soft);
    color: var(--accent-strong);
  }
  .ebene-spielplan {
    background: var(--success-soft);
    color: var(--success);
  }
  .ebene-sonder {
    background: var(--kind-image-soft);
    color: var(--kind-image);
  }
  .ebene-ausnahme {
    background: var(--warning-soft);
    color: var(--warning);
  }
  .ebene-abschaltzeit {
    background: var(--ink-muted);
    color: var(--ink-inverse);
  }
  .ebene-rueckfall {
    background: var(--surface-card);
    color: var(--ink-muted);
    box-shadow: inset 0 0 0 1px var(--line-field);
  }
  .ebene-notfall {
    background: var(--danger);
    color: var(--ink-inverse);
  }
  .ergebnis {
    margin: var(--space-3) 0;
  }
  .chip {
    display: inline-block;
    margin-left: var(--space-2);
    padding: 0 var(--space-2);
    border-radius: var(--radius-pill);
    font-size: var(--type-chip-size);
    line-height: var(--type-chip-line);
  }
  .formate {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-4);
    border: 0;
    margin: 0;
    padding: 0;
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
  }
  /* The UI renders at the screen's size and is scaled down (1920 × 1080 or 1080 × 1920). */
  .vorschau {
    position: relative;
    overflow: hidden;
    background: var(--preview-ground);
    border-radius: var(--radius-md);
    margin-bottom: var(--space-2);
  }
  .vorschau iframe {
    position: absolute;
    top: 0;
    left: 0;
    border: 0;
    transform-origin: 0 0;
  }
  .vorschau--quer {
    width: 480px;
    height: 270px;
  }
  .vorschau--quer iframe {
    width: 1920px;
    height: 1080px;
    transform: scale(0.25);
  }
  .vorschau--hoch {
    width: 216px;
    height: 384px;
  }
  .vorschau--hoch iframe {
    width: 1080px;
    height: 1920px;
    transform: scale(0.2);
  }
  @media (max-width: 560px) {
    .vorschau--quer {
      width: 288px;
      height: 162px;
    }
    .vorschau--quer iframe {
      transform: scale(0.15);
    }
  }
  .ebenen-tabelle {
    width: 100%;
    border-collapse: collapse;
  }
  .ebenen-tabelle th,
  .ebenen-tabelle td {
    text-align: left;
    padding: var(--space-2);
    border-top: 1px solid var(--line);
  }
  .entscheidet {
    background: var(--surface-selected);
  }
</style>
