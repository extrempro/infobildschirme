<script lang="ts">
  // „Folien hinzufügen“ on a playlist: media and pages of the area as tiles with
  // preview, several at once, search and filters, and where they go. Templates open their own
  // form. Adding takes effect at once (not part of „Speichern“ for order and duration).
  import Icon from '#lib/components/Icon.svelte';
  import Format from '#lib/components/Format.svelte';
  import { ART_TEXT, dauerText } from '#lib/inhalte-text.ts';
  import { enhance } from '$app/forms';

  interface Medium {
    id: string;
    name: string;
    kuerzel: string;
    art: 'bild' | 'video';
    status: string;
    vorschau: boolean;
    quer: boolean;
    hoch: boolean;
    dauer_ms: number | null;
  }

  let {
    playlistId,
    ausrichtung,
    medien,
    seiten,
    vorlagen,
    folien,
    onfertig,
  }: {
    playlistId: string;
    ausrichtung: 'quer' | 'hoch' | 'beides';
    medien: Medium[];
    /** Empty when the area has no pages. */
    seiten: { id: string; name: string; kuerzel: string; raster: string }[] | null;
    vorlagen: { art: string; name: string }[];
    /** Names of the slides in order (for „nach Folie …“). */
    folien: string[];
    onfertig: () => void;
  } = $props();

  let art = $state<'medien' | 'seiten' | 'vorlagen'>('medien');
  let suche = $state('');
  let nurBild = $state(false);
  let nurVideo = $state(false);
  let passend = $state(true);
  /** In the order they were picked: so they are added. */
  let gewaehlt = $state<string[]>([]);
  const seitenIds = $derived(new Set((seiten ?? []).map((s) => s.id)));

  const passt = (m: Medium) =>
    ausrichtung === 'quer' ? m.quer : ausrichtung === 'hoch' ? m.hoch : m.quer && m.hoch;
  const q = $derived(suche.trim().toLocaleLowerCase('de'));
  const sichtbareMedien = $derived(
    medien.filter(
      (m) =>
        (!q || `${m.name} ${m.kuerzel}`.toLocaleLowerCase('de').includes(q)) &&
        (!nurBild || m.art === 'bild') &&
        (!nurVideo || m.art === 'video') &&
        (!passend || m.status !== 'fertig' || passt(m)),
    ),
  );
  const sichtbareSeiten = $derived(
    (seiten ?? []).filter(
      (s) => !q || `${s.name} ${s.kuerzel}`.toLocaleLowerCase('de').includes(q),
    ),
  );
  const anzahl = $derived(gewaehlt.length);
  const knopf = $derived(
    anzahl === 0
      ? 'Folien hinzufügen'
      : anzahl === 1
        ? '1 Folie hinzufügen'
        : `${anzahl} Folien hinzufügen`,
  );
  function umschalten(id: string) {
    gewaehlt = gewaehlt.includes(id) ? gewaehlt.filter((x) => x !== id) : [...gewaehlt, id];
  }
  const formatText = (m: Medium) =>
    m.quer && m.hoch ? 'Quer und hoch' : m.quer ? 'Quer' : m.hoch ? 'Hoch' : '';
</script>

<form
  method="POST"
  action="?/hinzufuegen"
  class="panel"
  data-ohne-schutz
  data-testid="folien-hinzufuegen"
  use:enhance={() =>
    async ({ result, update }) => {
      await update({ reset: false });
      if (result.type === 'success') {
        gewaehlt = [];
        onfertig();
      }
    }}
>
  <fieldset class="seg">
    <legend class="vh">Was hinzufügen</legend>
    <label><input type="radio" value="medien" bind:group={art} />Medien</label>
    {#if seiten}<label><input type="radio" value="seiten" bind:group={art} />Seiten</label>{/if}
    {#if vorlagen.length}
      <label><input type="radio" value="vorlagen" bind:group={art} />Vorlagen</label>
    {/if}
  </fieldset>

  {#each gewaehlt as id (id)}
    <input type="hidden" name="neu" value={`${seitenIds.has(id) ? 'seite' : 'medium'}:${id}`} />
  {/each}

  {#if art !== 'vorlagen'}
    <div class="filter">
      <div class="sg-field suche">
        <label class="sg-field__label" for="folien-suche">Suchen</label>
        <input
          class="sg-field__input"
          id="folien-suche"
          type="search"
          bind:value={suche}
          placeholder="Name oder Kürzel"
        />
      </div>
      {#if art === 'medien'}
        <div class="chips" role="group" aria-label="Filter">
          <button
            type="button"
            class="sg-pill"
            aria-pressed={nurBild}
            onclick={() => (nurBild = !nurBild)}
          >
            <Icon fuer="Bild" />Bild
          </button>
          <button
            type="button"
            class="sg-pill"
            aria-pressed={nurVideo}
            onclick={() => (nurVideo = !nurVideo)}
          >
            <Icon fuer="Video" />Video
          </button>
          {#if ausrichtung !== 'beides'}
            <button
              type="button"
              class="sg-pill"
              aria-pressed={passend}
              onclick={() => (passend = !passend)}
            >
              <Format art={ausrichtung} variante="symbol" />Passt zum Format
            </button>
          {:else}
            <button
              type="button"
              class="sg-pill"
              aria-pressed={passend}
              onclick={() => (passend = !passend)}
            >
              <Format art="beides" variante="symbol" />Quer und hoch
            </button>
          {/if}
        </div>
      {/if}
    </div>
  {/if}

  <div hidden={art !== 'medien'}>
    {#if medien.length === 0}
      <p class="sg-meta leer">
        Noch keine Medien in diesem Bereich.
        <a class="sg-btn sg-btn--secondary" href="/inhalte/medien">
          <Icon fuer="Medien hochladen" />Medien hochladen
        </a>
      </p>
    {:else if sichtbareMedien.length === 0}
      <p class="sg-meta">Keine Medien zu dieser Suche.</p>
    {/if}
    <ul class="kacheln" aria-label="Medien">
      {#each medien as m (m.id)}
        <li hidden={!sichtbareMedien.includes(m)}>
          <label class="kachel" class:kachel--an={gewaehlt.includes(m.id)}>
            <input
              type="checkbox"
              checked={gewaehlt.includes(m.id)}
              onchange={() => umschalten(m.id)}
            />
            {#if m.vorschau}
              <img
                src={`/inhalte/medien/${m.id}/vorschau`}
                alt=""
                loading="lazy"
                width="160"
                height="90"
              />
            {:else}
              <span class="bild-leer" aria-hidden="true"></span>
            {/if}
            <span class="name">{m.name}</span>
            <span class="sg-meta">
              {ART_TEXT[m.art]}{m.art === 'video' && m.dauer_ms
                ? ` · ${dauerText(m.dauer_ms)}`
                : ''}
              {formatText(m) ? ` · ${formatText(m)}` : ''}{m.status !== 'fertig'
                ? ' · wird umgerechnet'
                : ''}
            </span>
          </label>
        </li>
      {/each}
    </ul>
  </div>

  {#if seiten}
    <div hidden={art !== 'seiten'}>
      {#if seiten.length === 0}
        <p class="sg-meta leer">
          Noch keine Seiten in diesem Bereich.
          <a class="sg-btn sg-btn--secondary" href="/inhalte/seiten/neu">
            <Icon fuer="Seite anlegen" />Seite anlegen
          </a>
        </p>
      {/if}
      <ul class="kacheln" aria-label="Seiten">
        {#each seiten as s (s.id)}
          <li hidden={!sichtbareSeiten.includes(s)}>
            <label class="kachel" class:kachel--an={gewaehlt.includes(s.id)}>
              <input
                type="checkbox"
                checked={gewaehlt.includes(s.id)}
                onchange={() => umschalten(s.id)}
              />
              <span class="bild-leer bild-leer--seite" aria-hidden="true"></span>
              <span class="name">{s.name}</span>
              <span class="sg-meta">Seite · {s.raster} · {s.kuerzel}</span>
            </label>
          </li>
        {/each}
      </ul>
    </div>
  {/if}

  {#if art === 'vorlagen'}
    <p class="sg-meta">Folien mit Daten aus dem Spielplan; sie haben eigene Einstellungen.</p>
    <div class="knoepfe">
      {#each vorlagen as v (v.art)}
        <a
          class="sg-btn sg-btn--secondary"
          href={`/inhalte/playlists/${playlistId}/vorlage?art=${v.art}`}
        >
          <Icon fuer={v.name} />{v.name} …
        </a>
      {/each}
    </div>
  {:else}
    <div class="unten">
      <div class="sg-field">
        <label class="sg-field__label" for="folien-nach">Einfügen</label>
        <select class="sg-field__input" id="folien-nach" name="nach">
          <option value="-1">Am Ende</option>
          {#if folien.length > 0}<option value="0">Am Anfang</option>{/if}
          {#each folien.slice(0, -1) as name, i (i)}
            <option value={i + 1}>Nach Folie {i + 1}: {name}</option>
          {/each}
        </select>
      </div>
      <button class="sg-btn sg-btn--primary" disabled={anzahl === 0}>
        <Icon fuer="Hinzufügen" />{knopf}
      </button>
      <button type="button" class="sg-btn sg-btn--ghost" onclick={onfertig}>
        <Icon fuer="Schließen" />Schließen
      </button>
    </div>
  {/if}
</form>

<style>
  .panel {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-3);
    border: 1px solid var(--line-control);
    border-radius: var(--radius-md);
    background: var(--surface-subtle);
  }
  .seg {
    display: inline-flex;
    align-self: flex-start;
    flex-wrap: wrap;
    gap: var(--space-1);
    margin: 0;
    padding: var(--space-1);
    border: 0;
    border-radius: 999px;
    background: var(--line);
  }
  .seg label {
    display: inline-flex;
    align-items: center;
    min-height: 40px;
    padding: 0 var(--space-3);
    border-radius: 999px;
    cursor: pointer;
  }
  .seg input {
    position: absolute;
    opacity: 0;
    width: 1px;
    height: 1px;
  }
  .seg label:has(input:checked) {
    background: var(--surface-card);
    font-weight: 600;
  }
  .seg label:has(input:focus-visible) {
    outline: 3px solid var(--accent);
    outline-offset: 2px;
  }
  .filter {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--space-2) var(--space-3);
  }
  .suche {
    flex: 1 1 14rem;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .kacheln {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr));
    gap: var(--space-3);
  }
  .kacheln li[hidden] {
    display: none;
  }
  .kachel {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    height: 100%;
    padding-bottom: var(--space-2);
    border-radius: var(--radius-md);
    background: var(--surface-card);
    box-shadow: 0 0 0 1px var(--line-control);
    overflow: hidden;
    cursor: pointer;
  }
  .kachel--an {
    box-shadow: 0 0 0 3px var(--accent);
  }
  .kachel:has(input:focus-visible) {
    outline: 3px solid var(--accent);
    outline-offset: 2px;
  }
  .kachel input {
    position: absolute;
    top: var(--space-2);
    left: var(--space-2);
    width: 22px;
    height: 22px;
    accent-color: var(--accent);
  }
  .kachel img,
  .bild-leer {
    display: block;
    width: 100%;
    height: auto;
    aspect-ratio: 16 / 9;
    object-fit: cover;
    background: var(--line);
  }
  .bild-leer--seite {
    background: var(--success-soft);
  }
  .name {
    padding: 0 var(--space-2);
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .kachel .sg-meta {
    padding: 0 var(--space-2);
  }
  .unten,
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--space-2) var(--space-3);
  }
  .leer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
  }
</style>
