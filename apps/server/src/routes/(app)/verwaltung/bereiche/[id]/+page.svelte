<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import { behalten } from '#lib/behalten.ts';
  import { afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import { toast } from '#lib/toast.svelte.ts';
  import FunktionenWahl from '../FunktionenWahl.svelte';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });
  afterNavigate(() => {
    if (page.url.searchParams.has('neu')) toast.show('Bereich angelegt.');
  });

  const b = $derived(data.bereich);
  const werte = $derived(
    (form && 'werte' in form ? form.werte : undefined) ?? {
      name: b.name,
      beschreibung: b.beschreibung,
      funktionen: b.funktionen,
    },
  );
  const feld = $derived(form && 'feld' in form ? form.feld : null);
  const warnung = $derived(form && 'warnung' in form ? form.warnung : null);
  const fehler = $derived(form && 'fehler' in form && !feld ? form.fehler : null);
  const datum = (d: Date) =>
    new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'numeric', year: 'numeric' }).format(
      new Date(d),
    );
</script>

<svelte:head>
  <title>{b.name} – Bereiche – Verwaltung – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Verwaltung', href: '/verwaltung' },
    { text: 'Bereiche', href: '/verwaltung/bereiche' },
    { text: b.name },
  ]}
/>
<div class="kopf">
  <div>
    <div class="mit-hilfe">
      <h1>{b.name}</h1>
      <Hilfe thema="verwaltung.bereiche" name="Bereich" />
    </div>
    <p class="sg-meta">
      {b.kuerzel} · angelegt am {datum(b.erstellt_am)}{#if b.archiviert_am}&nbsp;· archiviert seit {datum(
          b.archiviert_am,
        )}{/if}
    </p>
  </div>
</div>

{#if fehler}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{fehler}</span></div>
{/if}

<div class="raster">
  <form method="POST" action="?/speichern" class="links" use:enhance={behalten} novalidate>
    <section class="karte">
      <h2>Grunddaten</h2>
      <div class="sg-field" class:sg-field--error={feld === 'name'}>
        <label class="sg-field__label" for="name">Name</label>
        <input
          class="sg-field__input"
          id="name"
          name="name"
          required
          maxlength="80"
          value={werte.name}
          aria-invalid={feld === 'name' ? 'true' : undefined}
          aria-describedby={feld === 'name' ? 'fehler-name' : undefined}
        />
        {#if feld === 'name'}<span class="sg-field__hint" id="fehler-name">
            {form?.fehler}
          </span>{/if}
      </div>
      <div class="sg-field" class:sg-field--error={feld === 'beschreibung'}>
        <label class="sg-field__label" for="beschreibung">Beschreibung (optional)</label>
        <input
          class="sg-field__input"
          id="beschreibung"
          name="beschreibung"
          maxlength="200"
          value={werte.beschreibung ?? ''}
        />
      </div>
    </section>
    <section class="karte">
      <h2>Funktionen</h2>
      <FunktionenWahl
        funktionen={data.funktionen}
        gewaehlt={werte.funktionen}
        warnungen={data.warnungen}
      />
    </section>
    {#if warnung}
      <div class="sg-notice sg-notice--warn" role="alert">
        <div>
          <p><strong>Beim Abschalten läuft das nicht mehr:</strong></p>
          <ul>
            {#each warnung as w (w)}<li>{w}</li>{/each}
          </ul>
          <p>
            Die Inhalte bleiben gespeichert und laufen wieder, wenn du die Funktion einschaltest.
          </p>
        </div>
      </div>
      <div class="knoepfe">
        <button class="sg-btn sg-btn--primary" name="bestaetigt" value="1">
          <Icon fuer="Trotzdem speichern" />Trotzdem speichern
        </button>
        <a class="sg-btn sg-btn--secondary" href={`/verwaltung/bereiche/${b.id}`} data-verwerfen>
          <Icon fuer="Abbrechen" />Abbrechen
        </a>
      </div>
    {:else}
      <div class="knoepfe">
        <button class="sg-btn sg-btn--confirm"><Icon fuer="Speichern" /> Speichern</button>
      </div>
    {/if}
  </form>

  <div class="rechts">
    <section class="karte" aria-labelledby="anmeldung-titel">
      <h2 id="anmeldung-titel">Anmeldung</h2>
      {#if b.anmeldung.length === 0}
        <div class="sg-notice sg-notice--warn abstand-unten">
          <span>
            Noch keine SSO-Gruppe: Außer der IT kann sich niemand für diesen Bereich anmelden.
          </span>
        </div>
      {:else}
        <ul class="liste">
          {#each b.anmeldung as x (x.gruppe + x.rolle)}
            <li><code>{x.gruppe}</code> <span class="sg-meta">→ {x.rolle}</span></li>
          {/each}
        </ul>
      {/if}
      <p>
        <a class="sg-btn sg-btn--secondary" href="/verwaltung/gruppen">
          <Icon fuer="SSO-Gruppen verwalten" />SSO-Gruppen verwalten
        </a>
      </p>
    </section>
    <section class="karte" aria-labelledby="bildschirme-titel">
      <h2 id="bildschirme-titel">Bildschirme</h2>
      <p>
        {b.bildschirme}
        {b.bildschirme === 1 ? 'Bildschirm' : 'Bildschirme'} in {b.gruppen}
        {b.gruppen === 1 ? 'Gruppe' : 'Gruppen'}.
      </p>
      <p class="sg-meta">
        Ein Bildschirm gehört über seine Gruppe zu genau einem Bereich. Andere Bereiche können ihn
        mitnutzen (auf der Seite des Bildschirms).
      </p>
      <p>
        <a class="sg-btn sg-btn--secondary" href="/bildschirme/gruppen">
          <Icon fuer="Gruppen öffnen" />Gruppen öffnen
        </a>
      </p>
    </section>
    <section class="karte" aria-labelledby="stand-titel">
      <h2 id="stand-titel">Archivieren oder löschen</h2>
      {#if b.archiviert_am}
        <p class="sg-meta">Archiviert: niemand kann sich dafür anmelden, die Daten bleiben.</p>
        <form method="POST" action="?/reaktivieren" use:enhance data-ohne-schutz>
          <button class="sg-btn sg-btn--secondary">
            <Icon fuer="Wieder aktivieren" /> Wieder aktivieren
          </button>
        </form>
        <p class="sg-meta">Löschen geht nur für einen Bereich, der nie benutzt wurde.</p>
        <Bestaetigen
          knopf="Bereich löschen"
          titel="Bereich löschen?"
          text={`„${b.name}“ wird endgültig gelöscht, mit seinen SSO-Gruppen und Rollen.`}
          bestaetigen="Löschen"
          action="?/loeschen"
        />
      {:else}
        <p class="sg-meta">
          Archivieren geht nur ohne Bildschirme. Danach kann sich niemand mehr dafür anmelden; die
          Daten bleiben.
        </p>
        <Bestaetigen
          knopf="Archivieren"
          titel="Bereich archivieren?"
          text={`„${b.name}“ verschwindet aus Menüs und Rechten. Die Daten bleiben, du kannst ihn wieder aktivieren.`}
          bestaetigen="Archivieren"
          action="?/archivieren"
        />
      {/if}
    </section>
  </div>
</div>

<style>
  .kopf h1 {
    margin: 0;
  }
  .kopf {
    margin-bottom: var(--space-4);
  }
  .abstand {
    margin-bottom: var(--space-4);
  }
  .raster {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(16rem, 22rem);
    gap: var(--space-5);
    align-items: start;
  }
  @media (max-width: 56rem) {
    .raster {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  .links,
  .rechts {
    display: grid;
    gap: var(--space-4);
  }
  .karte h2 {
    margin: 0 0 var(--space-3);
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .liste {
    margin: 0 0 var(--space-2);
    padding-left: var(--space-5);
  }
  ul {
    margin: var(--space-1) 0;
  }
  p {
    margin: 0 0 var(--space-2);
  }
  .abstand-unten {
    margin-bottom: var(--space-3);
  }
</style>
