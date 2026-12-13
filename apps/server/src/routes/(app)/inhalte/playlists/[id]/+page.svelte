<script lang="ts">
  import Format from '#lib/components/Format.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import { invalidateAll, afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import Umzug from '#lib/components/Umzug.svelte';
  import {
    ART_KLASSE,
    ART_TEXT,
    AUSRICHTUNG_TEXT,
    MEDIEN_STATUS,
    dauerText,
    eintragText,
  } from '#lib/inhalte-text.ts';
  import Assistent from '#lib/components/Assistent.svelte';
  import { toast } from '#lib/toast.svelte.ts';
  import type { ActionData, PageData } from './$types';

  const VORLAGEN = [
    ['fokus', 'Produktion im Fokus'],
    ['auswahl', 'Produktionen im Fokus (automatisch)'],
    ['monat', 'Monatsspielplan'],
  ] as const;

  let { data, form }: { data: PageData; form: ActionData } = $props();
  const p = $derived(data.playlist);

  afterNavigate(() => {
    if (page.url.searchParams.has('neu')) toast.show('Playlist angelegt.');
    const v = page.url.searchParams.get('vorlage');
    if (v === 'neu') toast.show('Folie hinzugefügt.');
    if (v === 'geaendert') toast.show('Folie gespeichert.');
  });
  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });
  const fehler = $derived(form && 'fehler' in form ? form.fehler : null);
  const fehlerFolie = $derived(form && 'folie' in form ? form.folie : null);
  const fehlerFeld = $derived(form && 'feld' in form ? form.feld : null);

  const kopfText = $derived(
    `· ${p.folien.length === 1 ? '1 Folie' : `${p.folien.length} Folien`} · ${dauerText(p.dauer_ms)} · ${p.bereich}`,
  );
  const ohneHoch = $derived(
    p.ausrichtung !== 'quer'
      ? p.folien.filter((f) => f.status === 'fertig' && !f.hochformat).length
      : 0,
  );
  const ohneQuer = $derived(
    p.ausrichtung !== 'hoch'
      ? p.folien.filter((f) => f.status === 'fertig' && !f.querformat).length
      : 0,
  );
  const inArbeit = $derived(p.folien.some((f) => f.status === 'neu' || f.status === 'in_arbeit'));
  $effect(() => {
    if (!inArbeit) return;
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void invalidateAll();
    }, 3000);
    return () => clearInterval(t);
  });

  function folienText(n: number) {
    return n === 1 ? '1 Folie hat' : `${n} Folien haben`;
  }
</script>

<svelte:head>
  <title>{p.name} – Playlists – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Inhalte', href: '/inhalte' },
    { text: 'Playlists', href: '/inhalte/playlists' },
    { text: p.name },
  ]}
/>
<h1>{p.name}</h1>
{#if p.eintraege.length === 0}
  <Assistent schritt={2} playlistId={p.id} />
{/if}
<p class="einleitung">
  {p.kuerzel}
  <Format art={p.ausrichtung} />
  <span>{kopfText}</span>
</p>

{#if fehler && !fehlerFolie && !fehlerFeld}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{fehler}</span></div>
{/if}
{#if ohneHoch > 0}
  <div class="sg-notice sg-notice--warn abstand">
    <span>
      {folienText(ohneHoch)} kein Hochformat und werden auf Hochformat-Bildschirmen übersprungen.
    </span>
  </div>
{/if}
{#if ohneQuer > 0}
  <div class="sg-notice sg-notice--warn abstand">
    <span>
      {folienText(ohneQuer)} kein Querformat und werden auf Querformat-Bildschirmen übersprungen.
    </span>
  </div>
{/if}
{#each data.gruppenHinweise as h (h)}
  <div class="sg-notice sg-notice--warn abstand"><span>{h}</span></div>
{/each}
{#if data.versionHinweise.length}
  <div class="sg-notice sg-notice--warn abstand">
    <span>
      <strong>Ältere Player:</strong>
      {#if data.versionHinweise.length === 1}{data.versionHinweise[0]}.{:else}
        <ul>
          {#each data.versionHinweise as h (h)}<li>{h}</li>{/each}
        </ul>
      {/if}
      Das Update kommt im Nacht-Fenster; sofort geht es in der Diagnose des Bildschirms.
    </span>
  </div>
{/if}
<div role="status" class:vh={!inArbeit}>
  {#if inArbeit}
    <div class="sg-notice sg-notice--info abstand">
      <span>Einige Medien werden noch umgerechnet. Sie laufen, sobald sie fertig sind.</span>
    </div>
  {/if}
</div>

<section class="karte" aria-labelledby="folien-titel">
  <h2 id="folien-titel">Folien</h2>
  {#if p.folien.length === 0}
    <p class="sg-meta">Noch keine Folien. Füge unten ein Medium hinzu.</p>
  {:else}
    <div class="tabelle-rahmen innen">
      <table>
        <caption class="vh">Folien in der Reihenfolge, in der sie laufen</caption>
        <thead>
          <tr>
            <th scope="col">Nr.</th>
            <th scope="col"><span class="vh">Vorschau</span></th>
            <th scope="col">Folie</th>
            <th scope="col">Dauer</th>
            <th scope="col">Reihenfolge</th>
            <th scope="col"><span class="vh">Entfernen</span></th>
          </tr>
        </thead>
        <tbody>
          {#each p.folien as f, i (f.id)}
            <tr>
              <td data-label="Nr.">{i + 1}</td>
              <td class="bild-zelle">
                {#if f.vorschau}
                  <img
                    src={`/inhalte/medien/${f.medium_id}/vorschau`}
                    alt=""
                    width="96"
                    height="54"
                  />
                {:else}
                  <span class="platzhalter" aria-hidden="true"></span>
                {/if}
              </td>
              <th scope="row">
                {#if f.art === 'vorlage' && f.vorlage === 'hinweis'}
                  <a href={`/inhalte/hinweise/${f.id}`}>{f.medium}</a>
                {:else if f.art === 'vorlage'}
                  <a href={`/inhalte/playlists/${p.id}/vorlage?folie=${f.id}`}>{f.medium}</a>
                {:else if f.art === 'seite'}
                  <a href={`/inhalte/seiten/${f.seite_id}`}>{f.medium}</a>
                {:else}
                  <a href={`/inhalte/medien/${f.medium_id}`}>{f.medium}</a>
                {/if}
                <span class="sg-meta block">
                  <span class={`sg-kind ${ART_KLASSE[f.art]}`}>{ART_TEXT[f.art]}</span>
                  {f.medium_kuerzel ?? ''}
                </span>
                {#each f.hinweise as h (h)}
                  <span class="sg-meta block warnung"><strong>Hinweis:</strong> {h}</span>
                {/each}
                {#if f.status !== 'fertig'}
                  <span class={`sg-chip ${MEDIEN_STATUS[f.status].klasse}`}>
                    {MEDIEN_STATUS[f.status].text}
                  </span>
                {/if}
              </th>
              <td data-label="Dauer">
                {#if f.einstellbar}
                  <form method="POST" action="?/dauer" class="dauer" use:enhance novalidate>
                    <input type="hidden" name="folie" value={f.id} />
                    <label class="vh" for={`dauer-${f.id}`}>Dauer in Sekunden, Folie {i + 1}</label>
                    <input
                      class="sg-field__input zahl"
                      id={`dauer-${f.id}`}
                      name="sekunden"
                      type="number"
                      min="3"
                      max="600"
                      step="1"
                      inputmode="numeric"
                      value={Math.round((f.dauer_ms ?? 10000) / 1000)}
                      aria-invalid={fehlerFolie === f.id ? 'true' : undefined}
                      aria-describedby={fehlerFolie === f.id ? `dauer-fehler-${f.id}` : undefined}
                    />
                    <span aria-hidden="true">s</span>
                    <button
                      class="sg-btn sg-btn--ghost"
                      aria-label={`Dauer speichern, Folie ${i + 1}`}
                    >
                      <Icon fuer="Speichern" />Speichern
                    </button>
                  </form>
                  {#if fehlerFolie === f.id && fehler}
                    <span class="sg-field__hint fehlertext" id={`dauer-fehler-${f.id}`}>
                      {fehler}
                    </span>
                  {/if}
                {:else if f.art === 'seite'}
                  {dauerText(f.dauer_ms)}
                  <span class="sg-meta">(an der Seite)</span>
                {:else}
                  {dauerText(f.dauer_ms)}
                  <span class="sg-meta">(Länge des Videos)</span>
                {/if}
              </td>
              <td data-label="Reihenfolge">
                <form method="POST" action="?/verschieben" class="pfeile" use:enhance>
                  <input type="hidden" name="folie" value={f.id} />
                  {#if i > 0}
                    <button
                      class="sg-btn sg-btn--ghost sg-btn--symbol"
                      name="richtung"
                      value="hoch"
                      aria-label={`Folie ${i + 1} „${f.medium}“ nach oben`}
                      data-tip="Nach oben"
                    >
                      <Icon fuer="Nach oben" />
                    </button>
                  {/if}
                  {#if i < p.folien.length - 1}
                    <button
                      class="sg-btn sg-btn--ghost sg-btn--symbol"
                      name="richtung"
                      value="runter"
                      aria-label={`Folie ${i + 1} „${f.medium}“ nach unten`}
                      data-tip="Nach unten"
                    >
                      <Icon fuer="Nach unten" />
                    </button>
                  {/if}
                </form>
              </td>
              <td>
                <form method="POST" action="?/entfernen" use:enhance>
                  <input type="hidden" name="folie" value={f.id} />
                  <button
                    class="sg-btn sg-btn--ghost sg-btn--symbol"
                    aria-label={`Folie ${i + 1} „${f.medium}“ entfernen`}
                    data-tip="Entfernen"
                  >
                    <Icon fuer="Entfernen" />
                  </button>
                </form>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}

  <h3>Folie hinzufügen</h3>
  {#if data.medien.length === 0}
    <p class="sg-meta">
      Noch keine Medien in diesem Bereich. <a href="/inhalte/medien">Medien hochladen</a>
    </p>
  {:else}
    <form method="POST" action="?/hinzufuegen" class="formular-zeile" use:enhance>
      <div class="sg-field">
        <label class="sg-field__label" for="medium">Medium</label>
        <select class="sg-field__input" id="medium" name="medium">
          {#each data.medien as m (m.id)}
            <option value={m.id}>{m.name} ({ART_TEXT[m.art]}, {m.kuerzel})</option>
          {/each}
        </select>
      </div>
      <button class="sg-btn sg-btn--primary"><Icon fuer="Hinzufügen" /> Hinzufügen</button>
    </form>
  {/if}

  {#if data.funktionen.includes('seiten')}
    <h3>Seite hinzufügen</h3>
    <p class="sg-meta">Seiten mit Zonen für Bild, Text und Infos aus dem Spielplan.</p>
    {#if data.seiten.length === 0}
      <p class="sg-meta">
        Noch keine Seiten in diesem Bereich. <a href="/inhalte/seiten/neu">Seite anlegen</a>
      </p>
    {:else}
      <form method="POST" action="?/seite" class="formular-zeile" use:enhance>
        <div class="sg-field">
          <label class="sg-field__label" for="seite">Seite</label>
          <select class="sg-field__input" id="seite" name="seite">
            {#each data.seiten as s (s.id)}
              <option value={s.id}>{s.name} ({s.raster}, {s.kuerzel})</option>
            {/each}
          </select>
        </div>
        <button class="sg-btn sg-btn--primary">
          <Icon fuer="Seite hinzufügen" /> Seite hinzufügen
        </button>
      </form>
    {/if}
  {/if}

  {#if VORLAGEN.some(([art]) => data.funktionen.includes(art))}
    <h3>Vorlage hinzufügen</h3>
    <p class="sg-meta">Folien mit Daten aus dem Spielplan, für Quer- und Hochformat.</p>
    <div class="knoepfe">
      {#each VORLAGEN.filter(([art]) => data.funktionen.includes(art)) as [art, name] (art)}
        <a class="sg-btn sg-btn--secondary" href={`/inhalte/playlists/${p.id}/vorlage?art=${art}`}>
          <Icon fuer={name} />{name}
        </a>
      {/each}
    </div>
  {/if}
</section>

{#if data.mitnutzung.length > 0}
  <section class="karte" aria-labelledby="mitnutzung-titel">
    <h2 id="mitnutzung-titel">Läuft auch auf Bildschirmen anderer Bereiche</h2>
    <p class="sg-meta">
      Die IT hat diese Playlist dort freigegeben; sie läuft zwischen den Folien des Bildschirms.
    </p>
    <ul>
      {#each data.mitnutzung as m, i (i)}
        <li><strong>{m.bildschirm}</strong>: {m.text}</li>
      {/each}
    </ul>
  </section>
{/if}

<section class="karte" aria-labelledby="zeitplan-titel">
  <h2 id="zeitplan-titel">Zeitplan</h2>
  {#if p.eintraege.length === 0}
    <p class="sg-meta">Noch keiner Gruppe zugewiesen (Entwurf).</p>
  {:else}
    <ul>
      {#each p.eintraege as e (e.id)}
        <li>{e.gruppe}: {eintragText(e)}</li>
      {/each}
    </ul>
  {/if}
  <div class="knoepfe">
    <a class="sg-btn sg-btn--primary" href={`/inhalte/playlists/${p.id}/zuweisen`}>
      <Icon fuer={p.eintraege.length === 0 ? 'Weiter: Zuweisen' : 'Weiteren Gruppen zuweisen'} />{p
        .eintraege.length === 0
        ? 'Weiter: Zuweisen'
        : 'Weiteren Gruppen zuweisen'}
    </a>
    <a class="sg-btn sg-btn--secondary" href={`/zeitplaene?playlist=${p.id}`}>
      <Icon fuer="Im Zeitplan zuweisen" />Im Zeitplan zuweisen
    </a>
  </div>
</section>

<section class="karte" aria-labelledby="einstellungen-titel">
  <h2 id="einstellungen-titel">Einstellungen</h2>
  {#if p.fussleistePruefen}
    <div class="sg-notice sg-notice--warn pruefen" role="status">
      <span>
        <strong>Bitte Fußleiste prüfen.</strong> Beim Update von den Seiten dieser Playlist übernommen;
        sie hatten verschiedene Fußleisten. Wähle unten eine andere oder bestätige die Wahl.
      </span>
      <form method="POST" action="?/fussleiste_passt" use:enhance data-ohne-schutz>
        <button class="sg-btn sg-btn--secondary"><Icon fuer="Bestätigen" />Passt so</button>
      </form>
    </div>
  {/if}
  <form method="POST" action="?/speichern" class="formular-zeile" use:enhance novalidate>
    <div class="sg-field">
      <label class="sg-field__label" for="name">Name</label>
      <input class="sg-field__input" id="name" name="name" required maxlength="80" value={p.name} />
    </div>
    <div class="sg-field">
      <label class="sg-field__label" for="ausrichtung">Ausrichtung</label>
      <select class="sg-field__input" id="ausrichtung" name="ausrichtung" value={p.ausrichtung}>
        {#each Object.entries(AUSRICHTUNG_TEXT) as [wert, text] (wert)}
          <option value={wert}>{text}</option>
        {/each}
      </select>
    </div>
    <input type="hidden" name="fussleiste_feld" value="1" />
    <div class="sg-field">
      <label class="sg-field__label" for="fussleiste">Fußleiste</label>
      <select
        class="sg-field__input"
        id="fussleiste"
        name="fussleiste"
        value={p.fussleiste ?? ''}
        aria-describedby="fussleiste-hinweis"
      >
        <option value="">Keine Fußleiste</option>
        {#each data.fussleisten as f (f.id)}
          <option value={f.id}>{f.name} ({f.plaetze})</option>
        {/each}
      </select>
      <span class="sg-meta" id="fussleiste-hinweis">
        Steht unter allen Folien und bleibt beim Wechsel stehen.
        <a href="/inhalte/fussleisten">Fußleisten verwalten</a>
      </span>
    </div>
    {#if data.funktionen.includes('hinweise')}
      <input type="hidden" name="hinweise_feld" value="1" />
      <label class="haken-hinweise">
        <input
          type="checkbox"
          name="hinweise"
          checked={p.hinweise}
          aria-describedby="hinweise-hinweis"
        />
        Für Hinweise freigeben
      </label>
      <span class="sg-meta" id="hinweise-hinweis">
        Wer die Rolle „Hinweise schreiben“ hat, kann hier eigene Hinweise einstellen – sie laufen
        zwischen den anderen Folien.
      </span>
    {/if}
    <button class="sg-btn sg-btn--primary"><Icon fuer="Speichern" /> Speichern</button>
  </form>
  {#if p.eintraege.length === 0}
    <div class="oben">
      <Bestaetigen
        knopf="Playlist löschen"
        titel="Playlist löschen?"
        text={`„${p.name}“ und ihre Folien werden gelöscht. Die Medien bleiben erhalten.`}
        bestaetigen="Löschen"
        action="?/loeschen"
      />
    </div>
  {/if}
</section>

{#if data.umzug}
  <Umzug daten={data.umzug} name={p.name} art="die Playlist" {form} />
{/if}

<style>
  .abstand {
    margin-bottom: var(--space-4);
  }
  .oben {
    margin-top: var(--space-4);
  }
  .innen {
    padding: 0;
    margin-bottom: var(--space-4);
  }
  h3 {
    margin: var(--space-4) 0 var(--space-2);
    font-size: var(--type-card-title-size);
    line-height: var(--type-card-title-line);
  }
  .bild-zelle {
    width: 112px;
  }
  img,
  .platzhalter {
    display: block;
    width: 96px;
    height: 54px;
    object-fit: cover;
    border-radius: var(--radius-sm);
    background: var(--surface-subtle);
  }
  .dauer,
  .pfeile {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }
  .zahl {
    width: 6em;
  }
  .fehlertext {
    color: var(--danger-ink);
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .warnung {
    color: var(--warning);
  }
  .liste {
    margin: 0 0 var(--space-3);
    padding-left: var(--space-5);
  }
  .haken-hinweise {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--size-touch);
  }
  .haken-hinweise input {
    width: 20px;
    height: 20px;
    accent-color: var(--accent);
  }
  .pruefen {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2) var(--space-3);
    margin-bottom: var(--space-3);
  }
</style>
