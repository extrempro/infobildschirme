<script lang="ts">
  import { enhance } from '$app/forms';
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import { EINTRAG_ART_TEXT, kalenderText, tageText, zeitText } from '#lib/inhalte-text.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });

  type Fehler = { form: string; gruppe: string; feld: string; fehler: string };
  const f = $derived(
    form && 'form' in form && 'gruppe' in form && 'fehler' in form
      ? (form as unknown as Fehler)
      : null,
  );
  const listenFehler = $derived(
    form && 'form' in form && form.form === 'liste' && 'fehler' in form
      ? String(form.fehler)
      : null,
  );
  const warnung = $derived(
    form && 'warnung' in form && form.warnung
      ? { gruppe: String(form.gruppe), text: String(form.warnung) }
      : null,
  );
  type Werte = { art: string; playlist: string; von: string; bis: string; datum: string };
  const werte = $derived(form && 'werte' in form && form.werte ? (form.werte as Werte) : null);

  type Art = 'fest' | 'spielplan' | 'sonder';
  /** Chosen kind of a new entry per group. */
  let artWahl: Record<string, Art> = $state({});
  $effect(() => {
    if (f?.form === 'eintrag' && werte && ['fest', 'spielplan', 'sonder'].includes(werte.art)) {
      artWahl[f.gruppe] = werte.art as Art;
    }
  });
  const art = (gruppe: string): Art => artWahl[gruppe] ?? 'fest';
  const HINWEIS: Record<Art, string> = {
    fest: 'Täglich. Ein Ende vor dem Beginn läuft über Mitternacht, 00:00 ist Mitternacht.',
    spielplan:
      'An jedem Tag mit Vorstellung der Anzeigegruppen dieser Gruppe: ab Einlass bis zum Vorstellungsende. Ohne Vorstellung gilt der übrige Zeitplan.',
    sonder:
      'Nur an diesem Datum, auch in der Abschaltzeit. Geht vor allen anderen Einträgen. 00:00 als Ende ist Mitternacht.',
  };
  const heute = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());

  function fehlerBei(gruppe: string, formular: string, feld?: string) {
    return f && f.gruppe === gruppe && f.form === formular && (!feld || f.feld === feld)
      ? f.fehler
      : null;
  }
</script>

<svelte:head>
  <title>Zeitpläne – Infobildschirme</title>
</svelte:head>

<h1>Zeitpläne</h1>
<p class="einleitung">
  Je Gruppe: wann welche Playlist läuft und wann die Bildschirme aus sind. Außerhalb der Einträge
  zeigen die Bildschirme Logo, Uhr und Datum.
</p>

{#if listenFehler}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{listenFehler}</span></div>
{/if}

{#if data.gruppen.length === 0}
  <div class="sg-notice sg-notice--info">
    <span>Noch keine Gruppen. Gruppen legt die IT unter „Bildschirme → Gruppen“ an.</span>
  </div>
{/if}

{#each data.gruppen as g (g.id)}
  {@const playlists = data.playlists.filter((p) => p.bereich_id === g.bereich_id)}
  {@const afehler = fehlerBei(g.id, 'abschaltzeit')}
  <section class="karte" aria-labelledby={`gruppe-${g.id}`}>
    <h2 id={`gruppe-${g.id}`}>{g.name}</h2>
    <p class="sg-meta unter-titel">
      {data.mehrereBereiche ? `${g.bereich} · ` : ''}{g.bildschirme === 0
        ? 'Noch kein Bildschirm in dieser Gruppe'
        : `${g.bildschirme === 1 ? '1 Bildschirm' : `${g.bildschirme} Bildschirme`}: ${g.bildschirmNamen.join(', ')}`}
    </p>

    {#if warnung && warnung.gruppe === g.id}
      <div class="sg-notice sg-notice--warn abstand"><span>{warnung.text}</span></div>
    {/if}

    <h3>Einträge</h3>
    {#if g.eintraege.length === 0}
      <p class="sg-meta">Keine Einträge – die Bildschirme zeigen Logo, Uhr und Datum.</p>
    {:else}
      <div class="tabelle-rahmen innen">
        <table>
          <caption class="vh">Einträge im Zeitplan der Gruppe {g.name}</caption>
          <thead>
            <tr>
              <th scope="col">Playlist</th>
              <th scope="col">Art</th>
              <th scope="col">Wann</th>
              <th scope="col">Uhrzeit</th>
              <th scope="col"><span class="vh">Aktion</span></th>
            </tr>
          </thead>
          <tbody>
            {#each g.eintraege as e (e.id)}
              <tr>
                <th scope="row">
                  <a href={`/inhalte/playlists/${e.playlist_id}`}>{e.playlist}</a>
                </th>
                <td data-label="Art">{EINTRAG_ART_TEXT[e.art]}</td>
                <td data-label="Wann">
                  {e.art === 'sonder' && e.datum
                    ? kalenderText(e.datum)
                    : e.art === 'spielplan'
                      ? `${tageText(e.tage ?? [])} mit Vorstellung`
                      : tageText(e.tage ?? [])}
                </td>
                <td data-label="Uhrzeit">
                  {e.von && e.bis ? zeitText(e.von, e.bis) : 'Einlass bis Vorstellungsende'}
                </td>
                <td>
                  <Bestaetigen
                    knopf="Beenden"
                    titel="Eintrag beenden?"
                    text={`„${e.playlist}“ läuft dann nicht mehr auf „${g.name}“.`}
                    bestaetigen="Beenden"
                    action="?/beenden"
                  >
                    <input type="hidden" name="eintrag" value={e.id} />
                  </Bestaetigen>
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}

    {#if playlists.length === 0}
      <p class="sg-meta">
        Für neue Einträge brauchst du eine Playlist. <a href="/inhalte/playlists">
          Playlist anlegen
        </a>
      </p>
    {:else}
      {@const fehler = fehlerBei(g.id, 'eintrag')}
      {@const gewaehlt = art(g.id)}
      <!-- No reset after saving: a reset would clear the chosen kind (radio state). -->
      <form
        method="POST"
        action="?/eintrag"
        class="formular-zeile"
        use:enhance={() =>
          ({ update }) =>
            update({ reset: false })}
        novalidate
      >
        <input type="hidden" name="gruppe" value={g.id} />
        <fieldset class="arten">
          <legend class="sg-field__label">Wann läuft der Eintrag?</legend>
          {#each ['fest', 'spielplan', 'sonder'] as const as a (a)}
            <label class="haken">
              <input
                type="radio"
                name="art"
                value={a}
                checked={gewaehlt === a}
                onchange={() => (artWahl[g.id] = a)}
              />
              {EINTRAG_ART_TEXT[a]}
            </label>
          {/each}
        </fieldset>
        <div class="sg-field" class:sg-field--error={fehlerBei(g.id, 'eintrag', 'playlist')}>
          <label class="sg-field__label" for={`playlist-${g.id}`}>Playlist</label>
          <select
            class="sg-field__input"
            id={`playlist-${g.id}`}
            name="playlist"
            value={(f?.gruppe === g.id ? werte?.playlist : null) ??
              data.vorwahl ??
              playlists[0]?.id}
          >
            {#each playlists as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
          </select>
        </div>
        {#if gewaehlt === 'sonder'}
          <div class="sg-field" class:sg-field--error={fehlerBei(g.id, 'eintrag', 'datum')}>
            <label class="sg-field__label" for={`datum-${g.id}`}>Datum</label>
            <input
              class="sg-field__input"
              id={`datum-${g.id}`}
              name="datum"
              type="date"
              required
              min={heute}
              value={(f?.gruppe === g.id ? werte?.datum : null) || heute}
              aria-invalid={fehlerBei(g.id, 'eintrag', 'datum') ? 'true' : undefined}
              aria-describedby={fehler ? `eintrag-fehler-${g.id}` : `eintrag-hinweis-${g.id}`}
            />
          </div>
        {/if}
        {#if gewaehlt !== 'spielplan'}
          <div class="sg-field" class:sg-field--error={fehlerBei(g.id, 'eintrag', 'von')}>
            <label class="sg-field__label" for={`von-${g.id}`}>Von</label>
            <input
              class="sg-field__input"
              id={`von-${g.id}`}
              name="von"
              type="time"
              required
              value={(f?.gruppe === g.id ? werte?.von : null) ?? '07:00'}
              aria-invalid={fehlerBei(g.id, 'eintrag', 'von') ? 'true' : undefined}
              aria-describedby={fehler ? `eintrag-fehler-${g.id}` : `eintrag-hinweis-${g.id}`}
            />
          </div>
          <div class="sg-field" class:sg-field--error={fehlerBei(g.id, 'eintrag', 'bis')}>
            <label class="sg-field__label" for={`bis-${g.id}`}>Bis</label>
            <input
              class="sg-field__input"
              id={`bis-${g.id}`}
              name="bis"
              type="time"
              required
              value={(f?.gruppe === g.id ? werte?.bis : null) ?? '22:00'}
              aria-invalid={fehlerBei(g.id, 'eintrag', 'bis') ? 'true' : undefined}
              aria-describedby={fehler ? `eintrag-fehler-${g.id}` : `eintrag-hinweis-${g.id}`}
            />
          </div>
        {/if}
        <button class="sg-btn sg-btn--primary">Eintrag anlegen</button>
      </form>
      <p class="sg-meta" id={`eintrag-hinweis-${g.id}`}>
        {HINWEIS[gewaehlt]}
        {#if gewaehlt === 'spielplan' && g.anzeigegruppen.length === 0}
          Diese Gruppe zeigt noch keine Anzeigegruppe der Spielplan-API.
        {/if}
      </p>
      {#if fehler}
        <div class="sg-notice sg-notice--error" role="alert" id={`eintrag-fehler-${g.id}`}>
          <span>{fehler}</span>
        </div>
      {/if}
    {/if}

    <h3>Abschaltzeit</h3>
    <form method="POST" action="?/abschaltzeit" class="formular-zeile" use:enhance novalidate>
      <input type="hidden" name="gruppe" value={g.id} />
      <div class="sg-field" class:sg-field--error={fehlerBei(g.id, 'abschaltzeit', 'aus_ab')}>
        <label class="sg-field__label" for={`aus-${g.id}`}>Aus ab</label>
        <input
          class="sg-field__input"
          id={`aus-${g.id}`}
          name="aus_ab"
          type="time"
          value={g.abschaltzeit?.aus_ab ?? ''}
          aria-invalid={fehlerBei(g.id, 'abschaltzeit', 'aus_ab') ? 'true' : undefined}
          aria-describedby={afehler ? `abschalt-fehler-${g.id}` : `abschalt-hinweis-${g.id}`}
        />
      </div>
      <div class="sg-field" class:sg-field--error={fehlerBei(g.id, 'abschaltzeit', 'an_um')}>
        <label class="sg-field__label" for={`an-${g.id}`}>An um</label>
        <input
          class="sg-field__input"
          id={`an-${g.id}`}
          name="an_um"
          type="time"
          value={g.abschaltzeit?.an_um ?? ''}
          aria-invalid={fehlerBei(g.id, 'abschaltzeit', 'an_um') ? 'true' : undefined}
          aria-describedby={afehler ? `abschalt-fehler-${g.id}` : `abschalt-hinweis-${g.id}`}
        />
      </div>
      <label class="haken">
        <input type="checkbox" name="wochenende" checked={g.abschaltzeit?.wochenende ?? false} />
        Am Wochenende aus
      </label>
      <label class="haken">
        <input type="checkbox" name="verlaengern" checked={g.abschaltzeit?.verlaengern ?? false} />
        Bei Vorstellungen an
      </label>
      <button class="sg-btn sg-btn--secondary">Abschaltzeit speichern</button>
    </form>
    <p class="sg-meta" id={`abschalt-hinweis-${g.id}`}>
      In der Abschaltzeit sind die Bildschirme aus. Beide Felder leer: keine Abschaltzeit. „Bei
      Vorstellungen an“: ab Einlass bis 30 Minuten nach Vorstellungsende bleiben sie an.
    </p>
    {#if afehler}
      <div class="sg-notice sg-notice--error" role="alert" id={`abschalt-fehler-${g.id}`}>
        <span>{afehler}</span>
      </div>
    {/if}
  </section>
{/each}

<style>
  .abstand {
    margin-bottom: var(--space-4);
  }
  .unter-titel {
    margin: calc(-1 * var(--space-2)) 0 var(--space-3);
  }
  h3 {
    margin: var(--space-4) 0 var(--space-2);
    font-size: var(--type-card-title-size);
    line-height: var(--type-card-title-line);
  }
  .innen {
    padding: 0;
    margin-bottom: var(--space-3);
  }
  .haken {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--size-touch);
  }
  .arten {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-4);
    border: 0;
    margin: 0;
    padding: 0;
    flex-basis: 100%;
  }
  .haken input {
    width: 20px;
    height: 20px;
    accent-color: var(--accent);
  }
</style>
