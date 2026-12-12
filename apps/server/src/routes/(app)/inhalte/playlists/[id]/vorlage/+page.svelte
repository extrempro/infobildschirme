<script lang="ts">
  import Pfad from '#lib/components/Pfad.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();
  const w = $derived(data.werte);
  const fehler = $derived(form?.fehler ?? null);
  const feld = $derived(form?.feld ?? '');
  const neu = $derived(data.folie === null);
  const titel = $derived(`${neu ? 'Neue Folie' : 'Folie bearbeiten'}: ${data.name}`);

  function produktionText(p: { titel: string; untertitel: string | null; termine: number }) {
    const t = p.termine === 1 ? '1 Termin' : `${p.termine} Termine`;
    return `${p.titel}${p.untertitel ? ` – ${p.untertitel}` : ''} (${t})`;
  }
  const fehlerVon = (n: string) => (feld === n && fehler ? `${n}-fehler` : undefined);
</script>

<svelte:head>
  <title>{titel} – {data.playlist.name} – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Inhalte', href: '/inhalte' },
    { text: 'Playlists', href: '/inhalte/playlists' },
    { text: data.playlist.name, href: `/inhalte/playlists/${data.playlist.id}` },
    { text: 'Vorlage' },
  ]}
/>
<h1>{titel}</h1>
<p class="einleitung">
  {#if data.art === 'fokus'}
    Eine Produktion mit Bild, Leitungsteam und den nächsten Terminen. Daten und Bild kommen aus der
    Spielplan-API; vergangene Termine fallen von selbst weg.
  {:else if data.art === 'auswahl'}
    Zeigt je Bildschirm die nächsten Produktionen als eigene Fokus-Folien – nach Spielstätte, Sparte
    und Zeitraum, sortiert nach der nächsten Vorstellung. Die Auswahl erneuert sich mit dem
    Spielplan von selbst.
  {:else if data.art === 'monat'}
    Alle Vorstellungen von heute bis zum Monatsende in Spalten – mit Sparte, Preis, Spielstätte und
    Einführung; in der letzten Woche eines Monats bis zum Ende des nächsten. Passt nicht alles auf
    eine Seite, blättert die Folie; die Dauer der Folie gilt je Seite.
  {:else}
    Die Vorstellungen des Tages als Liste. Was begonnen hat, fällt weg; bei vielen Vorstellungen
    blättert die Folie seitenweise.
  {/if}
  Welche Termine die Folie zeigt, wählst du unten nach Spielstätte{data.art === 'fokus'
    ? ''
    : ' und Sparte'}.
</p>

{#if fehler && !fehlerVon(feld)}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{fehler}</span></div>
{/if}

<form method="POST" class="karte formular" use:enhance novalidate>
  <input type="hidden" name="art" value={data.art} />
  {#if w.pruefen}
    <div class="sg-notice sg-notice--warn abstand" role="note">
      <span>
        <strong>Bitte prüfen:</strong> Die Spielstätten wurden beim Umstieg aus den früheren Anzeigegruppen
        der Gruppen übernommen, in denen die Playlist läuft. Speichern bestätigt die Auswahl.
      </span>
    </div>
  {/if}
  <fieldset class="auswahl">
    <legend class="sg-field__label">Spielstätten</legend>
    <p class="sg-meta" id="orte-hinweis">
      Keine gewählt: alle Spielstätten. In Klammern die Termine der nächsten 30 Tage.
    </p>
    <div class="spalten">
      {#each [...new Set([...data.spielstaetten, ...w.spielstaetten])] as s (s)}
        <label class="haken">
          <input
            type="checkbox"
            name="spielstaetten"
            value={s}
            checked={w.spielstaetten.includes(s)}
            aria-describedby="orte-hinweis"
          />
          {s} ({(data.jeOrt[s] ?? 0).toLocaleString('de-DE')})
        </label>
      {/each}
    </div>
  </fieldset>
  {#if data.art !== 'fokus'}
    {#if data.sparten.length > 0 || w.sparten.length > 0}
      <fieldset class="auswahl">
        <legend class="sg-field__label">Sparten</legend>
        <p class="sg-meta" id="sparten-hinweis">Keine gewählt: alle Sparten.</p>
        <div class="spalten">
          {#each [...new Set([...data.sparten, ...w.sparten])] as s (s)}
            <label class="haken">
              <input
                type="checkbox"
                name="sparten"
                value={s}
                checked={w.sparten.includes(s)}
                aria-describedby="sparten-hinweis"
              />
              {s}
            </label>
          {/each}
        </div>
      </fieldset>
    {/if}
  {/if}
  {#if data.art === 'auswahl'}
    <div class="sg-field" class:sg-field--error={feld === 'anzahl'}>
      <label class="sg-field__label" for="anzahl">Höchstens so viele Produktionen</label>
      <input
        class="sg-field__input schmal"
        id="anzahl"
        name="anzahl"
        type="number"
        inputmode="numeric"
        min="1"
        max={data.auswahlMax}
        value={w.anzahl}
        aria-invalid={feld === 'anzahl' ? 'true' : undefined}
        aria-describedby={fehlerVon('anzahl') ?? 'anzahl-hinweis'}
      />
      {#if fehlerVon('anzahl')}
        <span class="sg-field__hint" id="anzahl-fehler">{fehler}</span>
      {:else}
        <span class="sg-field__hint" id="anzahl-hinweis">
          1 bis {data.auswahlMax}. Jede Produktion wird eine eigene Folie.
        </span>
      {/if}
    </div>
    <div class="sg-field">
      <label class="sg-field__label" for="tage">Nächste Vorstellung innerhalb von</label>
      <select class="sg-field__input schmal" id="tage" name="tage" value={String(w.tage)}>
        {#each data.auswahlTage as t (t)}<option value={String(t)}>{t} Tagen</option>{/each}
      </select>
    </div>
    {#if data.produktionen.length > 0}
      <details class="ausschluss" open={w.ausschliessen.length > 0}>
        <summary>
          Produktionen ausschließen{w.ausschliessen.length ? ` (${w.ausschliessen.length})` : ''}
        </summary>
        <fieldset class="auswahl">
          <legend class="vh">Diese Produktionen nie zeigen</legend>
          {#each data.produktionen as p (p.id)}
            <label class="haken">
              <input
                type="checkbox"
                name="ausschliessen"
                value={p.id}
                checked={w.ausschliessen.includes(p.id)}
              />
              {produktionText(p)}
            </label>
          {/each}
        </fieldset>
      </details>
    {/if}
  {/if}
  {#if data.art === 'fokus' || data.art === 'auswahl'}
    {#if data.art === 'fokus' && data.produktionen.length === 0}
      <div class="sg-notice sg-notice--warn" role="status">
        <span>
          Im Spielplan ist noch keine Produktion. Prüfe unter Verwaltung › Datenquelle, ob die API
          abgerufen wird.
        </span>
      </div>
    {:else if data.art === 'fokus'}
      <div class="sg-field" class:sg-field--error={feld === 'produktion'}>
        <label class="sg-field__label" for="produktion">Produktion</label>
        <select
          class="sg-field__input"
          id="produktion"
          name="produktion"
          required
          value={w.produktion}
          aria-invalid={feld === 'produktion' ? 'true' : undefined}
          aria-describedby={fehlerVon('produktion')}
        >
          <option value="" disabled selected={w.produktion === ''}>Bitte wählen</option>
          {#each data.produktionen as p (p.id)}
            <option value={p.id}>{produktionText(p)}</option>
          {/each}
        </select>
        {#if fehlerVon('produktion')}
          <span class="sg-field__hint" id="produktion-fehler">{fehler}</span>
        {/if}
      </div>
    {/if}

    <div class="sg-field">
      <label class="sg-field__label" for="termine">Anzahl der Termine je Folie</label>
      <select
        class="sg-field__input schmal"
        id="termine"
        name="termine"
        value={String(w.termine)}
        aria-describedby="termine-hinweis"
      >
        <option value="60">alle kommenden</option>
        {#each [0, 1, 2, 3, 4, 5] as n (n)}
          <option value={String(n)}>{n === 0 ? 'keine' : n}</option>
        {/each}
      </select>
      <span class="sg-field__hint" id="termine-hinweis">
        Bei „alle“ zeigt der Bildschirm so viele, wie passen, und dann „+ Anzahl“.
      </span>
    </div>

    <label class="haken">
      <input type="checkbox" name="bild" value="ja" checked={w.bild} />
      Bild der Produktion zeigen
    </label>
    <label class="haken">
      <input type="checkbox" name="besetzung" value="ja" checked={w.besetzung} />
      Besetzung zeigen (höchstens 4 Zeilen)
    </label>

    {#if data.art === 'fokus'}
      <fieldset class="auswahl">
        <legend class="sg-field__label">Wenn keine Termine mehr kommen</legend>
        <label class="haken">
          <input
            type="radio"
            name="leer"
            value="ueberspringen"
            checked={w.leer === 'ueberspringen'}
          />
          Folie überspringen
        </label>
        <label class="haken">
          <input type="radio" name="leer" value="zeigen" checked={w.leer === 'zeigen'} />
          Folie ohne Termine zeigen
        </label>
      </fieldset>

      <div class="sg-field" class:sg-field--error={feld === 'titel'}>
        <label class="sg-field__label" for="titel">Eigener Titel (optional)</label>
        <input
          class="sg-field__input"
          id="titel"
          name="titel"
          maxlength="120"
          value={w.titel}
          aria-invalid={feld === 'titel' ? 'true' : undefined}
          aria-describedby={fehlerVon('titel') ?? 'titel-hinweis'}
        />
        {#if fehlerVon('titel')}
          <span class="sg-field__hint" id="titel-fehler">{fehler}</span>
        {:else}
          <span class="sg-field__hint" id="titel-hinweis">Leer: Titel aus dem Spielplan.</span>
        {/if}
      </div>
      <div class="sg-field" class:sg-field--error={feld === 'untertitel'}>
        <label class="sg-field__label" for="untertitel">Eigener Untertitel (optional)</label>
        <input
          class="sg-field__input"
          id="untertitel"
          name="untertitel"
          maxlength="120"
          value={w.untertitel}
          aria-invalid={feld === 'untertitel' ? 'true' : undefined}
          aria-describedby={fehlerVon('untertitel') ?? 'untertitel-hinweis'}
        />
        {#if fehlerVon('untertitel')}
          <span class="sg-field__hint" id="untertitel-fehler">{fehler}</span>
        {:else}
          <span class="sg-field__hint" id="untertitel-hinweis">
            Leer: Untertitel aus dem Spielplan.
          </span>
        {/if}
      </div>
    {/if}
  {:else if data.art === 'monat'}
    <fieldset class="auswahl">
      <legend class="sg-field__label">Wenn bis zum Monatsende keine Vorstellung kommt</legend>
      <label class="haken">
        <input type="radio" name="leer" value="hinweis" checked={w.leer === 'hinweis'} />
        Hinweis „Keine Vorstellungen in diesem Zeitraum.“ zeigen
      </label>
      <label class="haken">
        <input
          type="radio"
          name="leer"
          value="ueberspringen"
          checked={w.leer === 'ueberspringen'}
        />
        Folie überspringen
      </label>
    </fieldset>
  {:else}
    <div class="sg-field">
      <label class="sg-field__label" for="spielstaette">Spielstätte</label>
      <select class="sg-field__input" id="spielstaette" name="spielstaette" value={w.spielstaette}>
        <option value="">Alle Spielstätten</option>
        {#each data.spielstaetten as s (s)}
          <option value={s}>{s}</option>
        {/each}
        {#if w.spielstaette && !data.spielstaetten.includes(w.spielstaette)}
          <option value={w.spielstaette}>{w.spielstaette} (keine kommenden Termine)</option>
        {/if}
      </select>
    </div>
    <fieldset class="auswahl">
      <legend class="sg-field__label">Wenn heute keine Vorstellung mehr kommt</legend>
      <label class="haken">
        <input type="radio" name="leer" value="hinweis" checked={w.leer === 'hinweis'} />
        Hinweis „Heute keine weiteren Vorstellungen.“ zeigen
      </label>
      <label class="haken">
        <input
          type="radio"
          name="leer"
          value="ueberspringen"
          checked={w.leer === 'ueberspringen'}
        />
        Folie überspringen
      </label>
    </fieldset>
  {/if}

  <div class="knoepfe">
    <button class="sg-btn sg-btn--primary">
      <Icon fuer={neu ? 'Hinzufügen' : 'Speichern'} />
      {neu ? 'Hinzufügen' : 'Speichern'}
    </button>
    <a class="sg-btn sg-btn--secondary" href={`/inhalte/playlists/${data.playlist.id}`}>
      <Icon fuer="Abbrechen" />Abbrechen
    </a>
  </div>
</form>

<style>
  .abstand {
    margin-bottom: var(--space-4);
  }
  .formular {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    max-width: 720px;
  }
  .schmal {
    max-width: 12em;
  }
  .auswahl {
    margin: 0;
    padding: 0;
    border: 0;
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
  .spalten {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
    column-gap: var(--space-4);
  }
  .ausschluss summary {
    min-height: var(--size-touch);
    display: flex;
    align-items: center;
    cursor: pointer;
    font-weight: 600;
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
