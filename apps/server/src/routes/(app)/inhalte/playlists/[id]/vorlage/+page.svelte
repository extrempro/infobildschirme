<script lang="ts">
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

<p class="zurueck">
  <a href={`/inhalte/playlists/${data.playlist.id}`}>Zurück zur Playlist „{data.playlist.name}“</a>
</p>
<h1>{titel}</h1>
<p class="einleitung">
  {#if data.art === 'fokus'}
    Eine Produktion mit Bild, Leitungsteam und den nächsten Terminen. Daten und Bild kommen aus der
    Spielplan-API; vergangene Termine fallen von selbst weg.
  {:else}
    Die Vorstellungen des Tages als Liste. Was begonnen hat, fällt weg; bei vielen Vorstellungen
    blättert die Folie seitenweise.
  {/if}
  Termine erscheinen nur auf Bildschirmen, deren Gruppe die passenden Anzeigegruppen zeigt.
</p>

{#if fehler && !fehlerVon(feld)}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{fehler}</span></div>
{/if}

<form method="POST" class="karte formular" use:enhance novalidate>
  <input type="hidden" name="art" value={data.art} />
  {#if data.art === 'fokus'}
    {#if data.produktionen.length === 0}
      <div class="sg-notice sg-notice--warn" role="status">
        <span>
          Im Spielplan ist noch keine Produktion. Prüfe unter Verwaltung › Datenquelle, ob die API
          abgerufen wird.
        </span>
      </div>
    {:else}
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
      <label class="sg-field__label" for="termine">Anzahl der Termine</label>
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
    <button class="sg-btn sg-btn--primary">{neu ? 'Hinzufügen' : 'Speichern'}</button>
    <a class="sg-btn sg-btn--secondary" href={`/inhalte/playlists/${data.playlist.id}`}>
      Abbrechen
    </a>
  </div>
</form>

<style>
  .zurueck {
    margin: 0 0 var(--space-2);
  }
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
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
