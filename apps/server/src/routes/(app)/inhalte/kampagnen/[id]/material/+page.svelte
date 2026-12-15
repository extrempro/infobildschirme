<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import { behalten } from '#lib/behalten.ts';
  import Pfad from '#lib/components/Pfad.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import Assistent from '#lib/components/Assistent.svelte';
  import { kampagnenSchritte } from '#lib/kampagnen-schritte.ts';
  import Hochladen from '../../Hochladen.svelte';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  type Medium = PageData['medien'][number];
  let medien: Medium[] = $state([]);
  let quer = $state('');
  let hoch = $state('');
  let weg = $state<'datei' | 'ausschnitt' | 'fokus' | 'keins'>('ausschnitt');
  $effect.pre(() => {
    medien = [...data.medien];
    quer = data.werte.quer;
    hoch = data.werte.hoch;
    weg = data.werte.hochformat;
  });

  const feld = $derived(form?.feld ?? '');
  const fehler = $derived(form?.fehler ?? null);
  const fehlerVon = (n: string) => (feld === n && fehler ? `${n}-fehler` : undefined);
  const ART = { bild: 'Bild', video: 'Video' };
  // Landscape: images always (cut), videos in landscape or not yet converted.
  const fuerQuer = $derived(
    medien.filter((m) => m.art === 'bild' || m.quer || m.status !== 'fertig'),
  );
  const fuerHoch = $derived(
    medien.filter((m) => m.art === 'bild' || m.hoch || m.status !== 'fertig'),
  );
  function zusatz(m: Medium) {
    return m.status === 'fertig' ? ART[m.art] : `${ART[m.art]}, wird umgerechnet`;
  }
  function neu(m: { id: string; name: string; art: 'bild' | 'video' }, wohin: 'quer' | 'hoch') {
    if (!medien.some((x) => x.id === m.id)) {
      medien = [{ ...m, status: 'neu', quer: false, hoch: false }, ...medien];
    }
    if (wohin === 'quer') quer = m.id;
    else hoch = m.id;
  }
  const WEGE = ['ausschnitt', 'datei', 'fokus', 'keins'] as const;
  const ERKLAERUNG = {
    ausschnitt:
      'Bilder werden zugeschnitten; aus einem Video rechnet der Worker einen Ausschnitt um den Fokuspunkt.',
    datei: 'Eigenes Bild oder Video im Hochformat.',
    fokus: 'Auf Hochformat-Bildschirmen läuft stattdessen die Fokus-Tafel der Produktion.',
    keins: 'Hochformat-Bildschirme lassen die Kampagne aus.',
  };
</script>

<svelte:head>
  <title>Material – {data.kampagne.titel} – Kampagnen – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Inhalte', href: '/inhalte' },
    { text: 'Kampagnen', href: '/inhalte/kampagnen' },
    { text: data.kampagne.titel },
  ]}
/>
<div class="mit-hilfe">
  <h1>Kampagne: {data.kampagne.titel}</h1>
  <Hilfe thema="kampagnen.uebersicht" name="Material der Kampagne" />
</div>
<p class="sg-meta">{data.kampagne.kuerzel}</p>
<Assistent schritt={2} schritte={kampagnenSchritte(data.kampagne.id)} />

{#if fehler && !fehlerVon(feld)}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{fehler}</span></div>
{/if}

<form method="POST" class="karte formular" use:enhance={behalten} novalidate>
  <fieldset class="gruppe">
    <legend><h2>Querformat</h2></legend>
    <div class="sg-field" class:sg-field--error={feld === 'quer'}>
      <label class="sg-field__label" for="quer">Trailer oder Plakat im Querformat</label>
      <select
        class="sg-field__input"
        id="quer"
        name="quer"
        bind:value={quer}
        aria-invalid={feld === 'quer' ? 'true' : undefined}
        aria-describedby={fehlerVon('quer') ?? 'quer-hinweis'}
      >
        <option value="">Bitte wählen</option>
        {#each fuerQuer as m (m.id)}<option value={m.id}>{m.name} ({zusatz(m)})</option>{/each}
      </select>
      {#if fehlerVon('quer')}
        <span class="sg-field__hint" id="quer-fehler">{fehler}</span>
      {:else}
        <span class="sg-field__hint" id="quer-hinweis">
          Pflicht. Videos laufen ohne Ton; Auflösung und Format prüft der Worker beim Umrechnen.
        </span>
      {/if}
    </div>
    <Hochladen
      id="quer-datei"
      label="Neue Datei hochladen"
      bereich={data.bereich}
      grenzen={data.grenzen}
      fertig={(m) => neu(m, 'quer')}
    />
  </fieldset>

  <fieldset class="gruppe">
    <legend><h2>Hochformat</h2></legend>
    {#each WEGE as w (w)}
      <label class="haken">
        <input type="radio" name="hochformat" value={w} bind:group={weg} />
        <span>{data.wege[w]}<span class="sg-meta block">{ERKLAERUNG[w]}</span></span>
      </label>
    {/each}
    {#if weg === 'datei'}
      <div class="sg-field" class:sg-field--error={feld === 'hoch'}>
        <label class="sg-field__label" for="hoch">Datei im Hochformat</label>
        <select
          class="sg-field__input"
          id="hoch"
          name="hoch"
          bind:value={hoch}
          aria-invalid={feld === 'hoch' ? 'true' : undefined}
          aria-describedby={fehlerVon('hoch')}
        >
          <option value="">Bitte wählen</option>
          {#each fuerHoch as m (m.id)}<option value={m.id}>{m.name} ({zusatz(m)})</option>{/each}
        </select>
        {#if fehlerVon('hoch')}<span class="sg-field__hint" id="hoch-fehler">{fehler}</span>{/if}
      </div>
      <Hochladen
        id="hoch-datei"
        label="Datei im Hochformat hochladen"
        bereich={data.bereich}
        grenzen={data.grenzen}
        fertig={(m) => neu(m, 'hoch')}
      />
    {/if}
  </fieldset>

  <fieldset class="gruppe">
    <legend><h2>Rechte</h2></legend>
    <div class="sg-field" class:sg-field--error={feld === 'rechte'}>
      <label class="sg-field__label" for="rechte">Rechte bis</label>
      <input
        class="sg-field__input schmal"
        id="rechte"
        name="rechte"
        type="date"
        value={data.werte.rechte}
        aria-invalid={feld === 'rechte' ? 'true' : undefined}
        aria-describedby={fehlerVon('rechte') ?? 'rechte-hinweis'}
      />
      {#if fehlerVon('rechte')}
        <span class="sg-field__hint" id="rechte-fehler">{fehler}</span>
      {:else}
        <span class="sg-field__hint" id="rechte-hinweis">
          Pflicht. Die Kampagne endet spätestens an diesem Tag.
        </span>
      {/if}
    </div>
    <p class="sg-meta">
      Bildnachweis aus der API: {data.nachweis ?? 'keiner angegeben'}
    </p>
  </fieldset>

  <div class="knoepfe">
    <button class="sg-btn sg-btn--primary">
      <Icon fuer="Speichern und weiter" /> Speichern und weiter
    </button>
    <a class="sg-btn sg-btn--secondary" href={`/inhalte/kampagnen/${data.kampagne.id}`}>
      <Icon fuer="Zurück" /> Zurück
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
    gap: var(--space-5);
    max-width: 760px;
  }
  .gruppe {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    margin: 0;
    padding: 0;
    border: 0;
  }
  .gruppe legend {
    padding: 0;
    margin-bottom: var(--space-2);
  }
  .gruppe h2 {
    margin: 0;
  }
  .schmal {
    max-width: 14em;
  }
  .haken {
    display: flex;
    align-items: flex-start;
    gap: var(--space-2);
    min-height: var(--size-touch);
  }
  .haken input {
    width: 20px;
    height: 20px;
    margin-top: 2px;
    accent-color: var(--accent);
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
