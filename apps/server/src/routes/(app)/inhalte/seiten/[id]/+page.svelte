<script lang="ts">
  import { enhance } from '$app/forms';
  import { page } from '$app/state';
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import LiveVorschau from '#lib/components/LiveVorschau.svelte';
  import RasterBild from '#lib/components/RasterBild.svelte';
  import { toast } from '#lib/toast.svelte.ts';
  import { untrack } from 'svelte';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  interface ZoneForm {
    art: 'medium' | 'text' | 'baustein' | 'fuss';
    medium: string;
    oberzeile: string;
    titel: string;
    text: string;
    hinweis: string;
    baustein: string;
    produktion: string;
    spielstaette: string;
    sparte: string;
    kartenstatus: boolean;
    leer: string;
    woche: string;
    vorstellung: boolean;
    uhr: boolean;
    adresse: boolean;
    logo: boolean;
  }
  const LEER: ZoneForm = {
    art: 'text',
    medium: '',
    oberzeile: '',
    titel: '',
    text: '',
    hinweis: '',
    baustein: 'produktion',
    produktion: '',
    spielstaette: '',
    sparte: '',
    kartenstatus: true,
    leer: 'hinweis',
    woche: 'diese',
    vorstellung: false,
    uhr: true,
    adresse: false,
    logo: true,
  };
  const text = (x: unknown) => (typeof x === 'string' ? x : '');
  function alsForm(z: Record<string, unknown> | undefined): ZoneForm {
    if (!z) return { ...LEER };
    const art =
      (['medium', 'text', 'baustein', 'fuss'] as const).find((a) => a === z.art) ?? 'text';
    return {
      ...LEER,
      art,
      medium: text(z.medium),
      oberzeile: text(z.oberzeile),
      titel: text(z.titel),
      text: text(z.text),
      hinweis: text(z.hinweis),
      baustein: text(z.baustein) || 'produktion',
      produktion: text(z.produktion),
      spielstaette: text(z.spielstaette),
      sparte: text(z.sparte),
      kartenstatus: z.kartenstatus !== false,
      leer: z.leer === 'ueberspringen' ? 'ueberspringen' : 'hinweis',
      woche: z.woche === 'naechste' ? 'naechste' : 'diese',
      vorstellung: z.vorstellung === true,
      uhr: art === 'fuss' ? z.uhr === true : true,
      adresse: z.adresse === true,
      logo: art === 'fuss' ? z.logo === true : true,
    };
  }

  // Values: after a failed save the ones sent, else the stored page.
  const start = untrack(() =>
    form && 'werte' in form && form.werte
      ? (form.werte as {
          name: string;
          raster: string;
          dauer_s: string;
          zonen: Record<string, unknown>[];
        })
      : {
          name: data.seite.name,
          raster: data.seite.raster,
          dauer_s: String(data.seite.dauer_s),
          zonen: data.seite.zonen as Record<string, unknown>[],
        },
  );
  let raster = $state(start.raster);
  let zonen = $state<ZoneForm[]>(start.zonen.map((z) => alsForm(z)));
  const ids = $derived(
    (data.rasterZonen as Record<string, readonly string[]>)[raster] ?? ['haupt'],
  );
  // Changing the grid keeps the contents of the zones by position; the foot gets its own.
  $effect(() => {
    const neu = ids.map((id, i) => {
      const alt = untrack(() => zonen[i]);
      if (id === 'fuss') return alt?.art === 'fuss' ? alt : { ...LEER, art: 'fuss' as const };
      return alt && alt.art !== 'fuss' ? alt : { ...LEER };
    });
    untrack(() => {
      if (neu.length !== zonen.length || neu.some((z, i) => z !== zonen[i])) zonen = neu;
    });
  });

  const feld = $derived(form && 'feld' in form ? form.feld : null);
  const fehler = $derived(form && 'fehler' in form ? form.fehler : null);
  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });
  const neu = $derived(page.url.searchParams.has('neu'));
  const vorschauSchluessel = $derived(
    JSON.stringify([data.seite.raster, data.seite.zonen, data.seite.dauer_s]),
  );
</script>

<svelte:head>
  <title>{data.seite.name} – Seiten – Infobildschirme</title>
</svelte:head>

<p class="zurueck"><a href="/inhalte/seiten">Alle Seiten</a></p>
<h1>{data.seite.name}</h1>
<p class="sg-meta kopf">{data.seite.kuerzel} · {data.seite.bereich}</p>

{#if neu}
  <div class="sg-notice sg-notice--info abstand" role="status">
    <span>Seite angelegt. Fülle jetzt die Zonen und speichere.</span>
  </div>
{/if}
{#if fehler && !feld?.startsWith('zone') && feld !== 'name' && feld !== 'dauer_s'}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{fehler}</span></div>
{/if}

<div class="raster-seite">
  <section class="karte haupt" aria-labelledby="inhalt-titel">
    <h2 id="inhalt-titel" class="vh">Inhalt der Seite</h2>
    <form
      method="POST"
      action="?/speichern"
      use:enhance={() =>
        async ({ update }) =>
          update({ reset: false })}
      novalidate
      class="spalte"
    >
      <div class="sg-field" class:sg-field--error={feld === 'name'}>
        <label class="sg-field__label" for="name">Name</label>
        <input
          class="sg-field__input"
          id="name"
          name="name"
          maxlength="80"
          value={start.name}
          aria-invalid={feld === 'name' ? 'true' : undefined}
          aria-describedby={feld === 'name' ? 'fehler-name' : undefined}
        />
        {#if feld === 'name'}<span class="sg-field__hint" id="fehler-name">{fehler}</span>{/if}
      </div>

      <fieldset class="raster-wahl">
        <legend class="sg-field__label">Raster</legend>
        {#each data.raster as r (r.wert)}
          <label class="karte-wahl">
            <input type="radio" name="raster" value={r.wert} bind:group={raster} />
            <span class="bild"><RasterBild raster={r.wert} /></span>
            <span>{r.text}</span>
          </label>
        {/each}
      </fieldset>

      <h2>Zonen</h2>
      {#each zonen as z, i (i)}
        {@const id = ids[i] ?? 'haupt'}
        {@const zfehler = feld === `zone${i}` ? fehler : null}
        <fieldset class="zone" class:sg-field--error={!!zfehler} data-testid={`zone-${id}`}>
          <legend>{data.zonenText[id]}</legend>
          {#if zfehler}
            <p class="zfehler" id={`fehler-zone${i}`} role="alert">{zfehler}</p>
          {/if}
          {#if id === 'fuss'}
            <input type="hidden" name={`z${i}_art`} value="fuss" />
            <div class="haken-reihe" role="group" aria-label="Inhalte der Fußleiste">
              <label class="haken">
                <input
                  type="checkbox"
                  name={`z${i}_vorstellung`}
                  value="ja"
                  bind:checked={z.vorstellung}
                />
                Nächste Vorstellung
              </label>
              <label class="haken">
                <input type="checkbox" name={`z${i}_uhr`} value="ja" bind:checked={z.uhr} /> Uhr und Datum
              </label>
              <label class="haken">
                <input type="checkbox" name={`z${i}_adresse`} value="ja" bind:checked={z.adresse} />
                Adresse mit QR-Code
              </label>
              <label class="haken">
                <input type="checkbox" name={`z${i}_logo`} value="ja" bind:checked={z.logo} /> Logo
              </label>
            </div>
          {:else}
            <div class="haken-reihe" role="radiogroup" aria-label={`Inhalt: ${data.zonenText[id]}`}>
              <label class="haken">
                <input type="radio" name={`z${i}_art`} value="medium" bind:group={z.art} /> Medium
              </label>
              <label class="haken">
                <input type="radio" name={`z${i}_art`} value="text" bind:group={z.art} /> Text
              </label>
              <label class="haken">
                <input type="radio" name={`z${i}_art`} value="baustein" bind:group={z.art} /> Baustein
              </label>
            </div>
            {#if z.art === 'medium'}
              <div class="sg-field">
                <label class="sg-field__label" for={`z${i}_medium`}>Medium</label>
                <select
                  class="sg-field__input"
                  id={`z${i}_medium`}
                  name={`z${i}_medium`}
                  bind:value={z.medium}
                >
                  <option value="">Bitte wählen</option>
                  {#each data.medien as m (m.id)}<option value={m.id}>{m.name}</option>{/each}
                </select>
                {#if data.medien.length === 0}
                  <span class="sg-field__hint">
                    In diesem Bereich gibt es noch keine fertigen Medien. <a href="/inhalte/medien">
                      Medien hochladen
                    </a>
                  </span>
                {/if}
              </div>
            {:else if z.art === 'text'}
              <div class="sg-field">
                <label class="sg-field__label" for={`z${i}_oberzeile`}>Oberzeile (optional)</label>
                <input
                  class="sg-field__input"
                  id={`z${i}_oberzeile`}
                  name={`z${i}_oberzeile`}
                  maxlength="60"
                  bind:value={z.oberzeile}
                />
              </div>
              <div class="sg-field">
                <label class="sg-field__label" for={`z${i}_titel`}>Titel</label>
                <input
                  class="sg-field__input"
                  id={`z${i}_titel`}
                  name={`z${i}_titel`}
                  maxlength="120"
                  bind:value={z.titel}
                  aria-describedby={`hilfe-titel${i}`}
                />
                <span class="sg-field__hint" id={`hilfe-titel${i}`}>
                  Lange Titel werden kleiner, nie abgeschnitten.
                </span>
              </div>
              <div class="sg-field">
                <label class="sg-field__label" for={`z${i}_text`}>Text (optional)</label>
                <textarea
                  class="sg-field__input"
                  id={`z${i}_text`}
                  name={`z${i}_text`}
                  maxlength="400"
                  rows="3"
                  bind:value={z.text}
                  aria-describedby={`zeichen${i}`}></textarea>
                <span class="sg-field__hint" id={`zeichen${i}`}>
                  {z.text.length} von 400 Zeichen
                </span>
              </div>
              <div class="sg-field">
                <label class="sg-field__label" for={`z${i}_hinweis`}>Hinweiszeile (optional)</label>
                <input
                  class="sg-field__input"
                  id={`z${i}_hinweis`}
                  name={`z${i}_hinweis`}
                  maxlength="120"
                  bind:value={z.hinweis}
                />
              </div>
            {:else}
              <div class="sg-field">
                <label class="sg-field__label" for={`z${i}_baustein`}>Baustein</label>
                <select
                  class="sg-field__input"
                  id={`z${i}_baustein`}
                  name={`z${i}_baustein`}
                  bind:value={z.baustein}
                >
                  {#each data.bausteine as b (b.wert)}<option value={b.wert}>
                      {b.text}
                    </option>{/each}
                </select>
              </div>
              {#if z.baustein === 'produktion' || z.baustein === 'termine'}
                <div class="sg-field">
                  <label class="sg-field__label" for={`z${i}_produktion`}>
                    Produktion{z.baustein === 'termine' ? ' (optional)' : ''}
                  </label>
                  <select
                    class="sg-field__input"
                    id={`z${i}_produktion`}
                    name={`z${i}_produktion`}
                    bind:value={z.produktion}
                  >
                    <option value="">{z.baustein === 'termine' ? 'Alle' : 'Bitte wählen'}</option>
                    {#each data.produktionen as p (p.id)}<option value={p.id}>
                        {p.name}
                      </option>{/each}
                  </select>
                </div>
              {/if}
              {#if z.baustein === 'termine' || z.baustein === 'heute'}
                <div class="sg-field">
                  <label class="sg-field__label" for={`z${i}_spielstaette`}>Spielstätte</label>
                  <select
                    class="sg-field__input"
                    id={`z${i}_spielstaette`}
                    name={`z${i}_spielstaette`}
                    bind:value={z.spielstaette}
                  >
                    <option value="">Alle</option>
                    {#each data.spielstaetten as s (s)}<option value={s}>{s}</option>{/each}
                  </select>
                </div>
              {/if}
              {#if z.baustein === 'termine' || z.baustein === 'premiere'}
                <div class="sg-field">
                  <label class="sg-field__label" for={`z${i}_sparte`}>Sparte</label>
                  <select
                    class="sg-field__input"
                    id={`z${i}_sparte`}
                    name={`z${i}_sparte`}
                    bind:value={z.sparte}
                  >
                    <option value="">Alle</option>
                    {#each data.sparten as s (s)}<option value={s}>{s}</option>{/each}
                  </select>
                </div>
              {/if}
              {#if z.baustein === 'termine'}
                <label class="haken">
                  <input
                    type="checkbox"
                    name={`z${i}_kartenstatus`}
                    value="ja"
                    bind:checked={z.kartenstatus}
                  />
                  Kartenstatus zeigen („Restkarten“, „ausverkauft“)
                </label>
              {/if}
              {#if z.baustein === 'heute'}
                <fieldset class="haken-reihe innen">
                  <legend class="sg-field__label">Heute nichts mehr</legend>
                  <label class="haken">
                    <input type="radio" name={`z${i}_leer`} value="hinweis" bind:group={z.leer} /> Hinweis
                    zeigen
                  </label>
                  <label class="haken">
                    <input
                      type="radio"
                      name={`z${i}_leer`}
                      value="ueberspringen"
                      bind:group={z.leer}
                    /> Seite überspringen
                  </label>
                </fieldset>
              {/if}
              {#if z.baustein === 'woche'}
                <div class="sg-field">
                  <label class="sg-field__label" for={`z${i}_woche`}>Woche</label>
                  <select
                    class="sg-field__input"
                    id={`z${i}_woche`}
                    name={`z${i}_woche`}
                    bind:value={z.woche}
                  >
                    <option value="diese">Diese Woche (ab heute)</option>
                    <option value="naechste">Nächste Woche</option>
                  </select>
                </div>
              {/if}
              {#if z.baustein === 'premiere'}
                <p class="sg-meta">
                  Zeigt automatisch die nächste Premiere und zählt die Tage bis dahin.
                </p>
              {/if}
            {/if}
          {/if}
        </fieldset>
      {/each}

      <div class="sg-field dauer" class:sg-field--error={feld === 'dauer_s'}>
        <label class="sg-field__label" for="dauer_s">Dauer in Sekunden</label>
        <input
          class="sg-field__input"
          id="dauer_s"
          name="dauer_s"
          type="number"
          min="3"
          max="600"
          value={start.dauer_s}
          aria-invalid={feld === 'dauer_s' ? 'true' : undefined}
          aria-describedby={feld === 'dauer_s' ? 'fehler-dauer' : 'hilfe-dauer'}
        />
        {#if feld === 'dauer_s'}<span class="sg-field__hint" id="fehler-dauer">
            {fehler}
          </span>{:else}
          <span class="sg-field__hint" id="hilfe-dauer">
            Mit einem Video in einer Zone: so lang wie das Video.
          </span>{/if}
      </div>

      <div class="aktionen">
        <p class="sg-meta">
          {#if data.seite.playlists.length === 0}In keiner Playlist.
          {:else}In {data.seite.playlists.map((p) => `„${p.name}“`).join(', ')} – Änderungen wirken dort
            sofort.{/if}
        </p>
        <button class="sg-btn sg-btn--primary">Speichern</button>
      </div>
    </form>
  </section>

  <aside class="seitlich">
    <section class="karte" aria-labelledby="vorschau-titel">
      <h2 id="vorschau-titel">Vorschau</h2>
      <p class="sg-meta">Gespeicherter Stand, echte Player-Oberfläche.</p>
      {#if data.vorschau}
        {#key vorschauSchluessel}
          <div class="vorschau-quer">
            <LiveVorschau
              id={data.seite.id}
              ausrichtung="quer"
              name={`${data.seite.name}, quer`}
              quelle="seite"
            />
          </div>
          <div class="vorschau-hoch">
            <LiveVorschau
              id={data.seite.id}
              ausrichtung="hoch"
              name={`${data.seite.name}, hochkant`}
              quelle="seite"
            />
          </div>
        {/key}
      {:else}
        <p class="sg-meta">Die Vorschau ist auf diesem Server nicht eingerichtet.</p>
      {/if}
    </section>
    <section class="karte" aria-labelledby="pruefung-titel">
      <h2 id="pruefung-titel">Prüfung</h2>
      {#if data.hinweise.length === 0}
        <p class="ok">
          <span class="sg-chip sg-chip--ok">OK</span> Alle Medien haben passende Fassungen.
        </p>
      {:else}
        <ul class="hinweise" data-testid="seite-hinweise">
          {#each data.hinweise as h (h)}<li>
              <span class="sg-chip sg-chip--warn">Fassung</span>
              {h}
            </li>{/each}
        </ul>
      {/if}
    </section>
    {#if data.seite.playlists.length === 0}
      <section class="karte" aria-labelledby="loeschen-titel">
        <h2 id="loeschen-titel">Seite löschen</h2>
        <Bestaetigen
          knopf="Löschen"
          titel={`„${data.seite.name}“ löschen?`}
          text="Die Seite wird endgültig gelöscht."
          bestaetigen="Löschen"
          action="?/loeschen"
        />
      </section>
    {/if}
  </aside>
</div>

<style>
  .zurueck {
    margin: 0 0 var(--space-2);
  }
  .kopf {
    margin: 0 0 var(--space-4);
  }
  .abstand {
    margin-bottom: var(--space-4);
  }
  .raster-seite {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4);
    align-items: flex-start;
  }
  .haupt {
    flex: 999 1 36rem;
    min-width: 0;
  }
  .seitlich {
    flex: 1 1 20rem;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }
  .karte {
    background: var(--surface-card);
    border: 1px solid var(--line);
    border-radius: var(--radius-xl);
    padding: var(--space-5);
  }
  h2 {
    margin: 0 0 var(--space-3);
    font-family: var(--type-card-title-family);
    font-size: var(--type-card-title-size);
    line-height: var(--type-card-title-line);
    font-weight: var(--type-card-title-weight);
  }
  .spalte {
    display: grid;
    gap: var(--space-3);
  }
  .raster-wahl {
    border: 0;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(8.5rem, 1fr));
    gap: var(--space-2);
  }
  .raster-wahl legend {
    margin-bottom: var(--space-2);
  }
  .karte-wahl {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--line-control);
    border-radius: var(--radius-md);
    font-weight: 600;
    font-size: var(--type-meta-size);
    cursor: pointer;
  }
  .karte-wahl:has(input:checked) {
    border-color: var(--accent);
    background: var(--surface-selected);
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  .karte-wahl input,
  .haken input {
    width: 20px;
    height: 20px;
    accent-color: var(--accent);
  }
  .zone {
    border: 1px solid var(--line-control);
    border-radius: var(--radius-lg);
    margin: 0;
    padding: var(--space-3) var(--space-4) var(--space-4);
    display: grid;
    gap: var(--space-3);
  }
  .zone legend {
    padding: 0 var(--space-1);
    font-weight: 700;
  }
  .zone.sg-field--error {
    border-color: var(--danger);
  }
  .zfehler {
    margin: 0;
    color: var(--danger-ink);
  }
  .haken-reihe {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-4);
  }
  .haken-reihe.innen {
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
  .dauer {
    max-width: 14rem;
  }
  .aktionen {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-4);
    align-items: center;
    justify-content: space-between;
  }
  .aktionen p {
    margin: 0;
  }
  .vorschau-quer {
    margin-top: var(--space-2);
  }
  .vorschau-hoch {
    margin-top: var(--space-3);
    width: 45%;
  }
  .hinweise {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--space-2);
  }
  .ok {
    margin: 0;
    display: flex;
    gap: var(--space-2);
    align-items: center;
  }
</style>
