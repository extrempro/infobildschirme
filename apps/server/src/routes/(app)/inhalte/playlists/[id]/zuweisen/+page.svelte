<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import Assistent from '#lib/components/Assistent.svelte';
  import TageWahl from '#lib/components/TageWahl.svelte';
  import OrteWahl from '#lib/components/OrteWahl.svelte';
  import { EINTRAG_ART_TEXT, eintragText } from '#lib/inhalte-text.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();
  type Art = 'fest' | 'spielplan' | 'sonder';
  const p = $derived(data.playlist);
  const feld = $derived(form && 'feld' in form ? form.feld : null);
  const fehler = $derived(form && 'fehler' in form ? form.fehler : null);
  const werte = $derived(form && 'werte' in form ? form.werte : null);
  // svelte-ignore state_referenced_locally
  let art: Art = $state(
    werte && ['fest', 'spielplan', 'sonder'].includes(werte.art) ? (werte.art as Art) : 'fest',
  );
  const heute = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
  const HINWEIS: Record<Art, string> = {
    fest: 'An den gewählten Tagen zur festen Uhrzeit. Ein Ende vor dem Beginn läuft über Mitternacht.',
    spielplan:
      'An Tagen mit Vorstellung in den gewählten Spielstätten: ab Einlass bis Vorstellungsende.',
    sonder: 'Nur an diesem Datum, auch in der Abschaltzeit; geht allen anderen Einträgen vor.',
  };
  const beschrieben = (f: string) =>
    feld === f || (fehler && !feld) ? 'zuweisen-fehler' : 'zuweisen-hinweis';
</script>

<svelte:head>
  <title>Zuweisen – {p.name} – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Inhalte', href: '/inhalte' },
    { text: 'Playlists', href: '/inhalte/playlists' },
    { text: p.name, href: `/inhalte/playlists/${p.id}` },
    { text: 'Zuweisen' },
  ]}
/>
<div class="mit-hilfe">
  <h1>{p.name}: zuweisen</h1>
  <Hilfe thema="playlist.anlegen" name="Zuweisung der Playlist" />
</div>
<Assistent schritt={3} playlistId={p.id} />

{#if p.eintraege.length > 0}
  <section class="karte" aria-labelledby="bisher-titel">
    <h2 id="bisher-titel">Schon zugewiesen</h2>
    <ul class="liste">
      {#each p.eintraege as e (e.id)}<li>{e.gruppe}: {eintragText(e)}</li>{/each}
    </ul>
  </section>
{/if}

<section class="karte" aria-labelledby="neu-titel">
  <h2 id="neu-titel">Gruppen und Zeit</h2>
  {#if data.gruppen.length === 0}
    <div class="sg-notice sg-notice--info">
      <span>In diesem Bereich gibt es noch keine Gruppen. Gruppen legt die IT an.</span>
    </div>
  {:else}
    <form
      method="POST"
      class="spalte"
      use:enhance={() =>
        ({ update }) =>
          update({ reset: false })}
      novalidate
    >
      <fieldset
        class="optionen gruppen"
        aria-describedby={feld === 'gruppe' ? 'zuweisen-fehler' : undefined}
      >
        <legend class="sg-field__label">Gruppen</legend>
        {#each data.gruppen as g (g.id)}
          <label class="haken">
            <input
              type="checkbox"
              name="gruppe"
              value={g.id}
              checked={werte?.gruppen.includes(g.id) ?? false}
            />
            <span>
              {g.name}
              <span class="sg-meta block">
                {g.bildschirme.length === 0 ? 'ohne Bildschirm' : g.bildschirme.join(', ')}
              </span>
            </span>
          </label>
        {/each}
      </fieldset>
      <fieldset class="optionen">
        <legend class="sg-field__label">Wann läuft die Playlist?</legend>
        {#each ['fest', 'spielplan', 'sonder'] as const as a (a)}
          <label class="haken">
            <input type="radio" name="art" value={a} bind:group={art} />
            {EINTRAG_ART_TEXT[a]}
          </label>
        {/each}
      </fieldset>
      {#if art !== 'sonder'}
        <TageWahl id="zuweisen" wert={werte?.tage_wahl ?? 'taeglich'} tage={werte?.tage ?? []} />
        {#if art === 'spielplan'}
          <OrteWahl
            id="zuweisen-orte"
            name="spielstaette"
            legende="Vorstellungen in"
            orte={data.orte}
            gewaehlt={werte?.spielstaetten ?? []}
            hinweis="Nur Vorstellungen dieser Spielstätten zählen. Mindestens eine."
            fehler={feld === 'spielstaette' ? fehler : null}
          />
        {/if}
      {:else}
        <div class="sg-field" class:sg-field--error={feld === 'datum'}>
          <label class="sg-field__label" for="datum">Datum</label>
          <input
            class="sg-field__input"
            id="datum"
            name="datum"
            type="date"
            min={heute}
            value={werte?.datum || heute}
            aria-invalid={feld === 'datum' ? 'true' : undefined}
            aria-describedby={beschrieben('datum')}
          />
        </div>
      {/if}
      {#if art !== 'spielplan'}
        <div class="zeiten">
          <div class="sg-field" class:sg-field--error={feld === 'von'}>
            <label class="sg-field__label" for="von">Von</label>
            <input
              class="sg-field__input"
              id="von"
              name="von"
              type="time"
              value={werte?.von || '07:00'}
              aria-invalid={feld === 'von' ? 'true' : undefined}
              aria-describedby={beschrieben('von')}
            />
          </div>
          <div class="sg-field" class:sg-field--error={feld === 'bis'}>
            <label class="sg-field__label" for="bis">Bis</label>
            <input
              class="sg-field__input"
              id="bis"
              name="bis"
              type="time"
              value={werte?.bis || '22:00'}
              aria-invalid={feld === 'bis' ? 'true' : undefined}
              aria-describedby={beschrieben('bis')}
            />
          </div>
        </div>
      {/if}
      <p class="sg-meta" id="zuweisen-hinweis">{HINWEIS[art]}</p>
      {#if fehler}
        <div class="sg-notice sg-notice--error" role="alert" id="zuweisen-fehler">
          <span>{fehler}</span>
        </div>
      {/if}
      <div class="knoepfe">
        <button class="sg-btn sg-btn--primary">
          <Icon fuer="Zuweisen und weiter" /> Zuweisen und weiter
        </button>
        <a class="sg-btn sg-btn--secondary" href={`/inhalte/playlists/${p.id}/pruefen`}>
          <Icon
            fuer={p.eintraege.length === 0 ? 'Ohne Zuweisung weiter (Entwurf)' : 'Weiter: Prüfen'}
          />{p.eintraege.length === 0 ? 'Ohne Zuweisung weiter (Entwurf)' : 'Weiter: Prüfen'}
        </a>
      </div>
    </form>
  {/if}
</section>

<style>
  .liste {
    margin: 0;
    padding-left: var(--space-4);
  }
  .spalte {
    display: grid;
    gap: var(--space-3);
  }
  .optionen {
    border: 0;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-4);
  }
  .gruppen {
    flex-direction: column;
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
    flex: none;
    accent-color: var(--accent);
  }
  .zeiten {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
