<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import Assistent from '#lib/components/Assistent.svelte';
  import { kampagnenSchritte } from '#lib/kampagnen-schritte.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();
  const feld = $derived(form?.feld ?? '');
  const fehler = $derived(form?.fehler ?? null);
  const anzahl = (n: number) => (n === 1 ? '1 Bildschirm' : `${n} Bildschirme`);
</script>

<svelte:head>
  <title>Wo und wie oft – {data.kampagne.titel} – Kampagnen – Infobildschirme</title>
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
  <Hilfe thema="kampagnen.uebersicht" name="Verteilung der Kampagne" />
</div>
<p class="sg-meta">{data.kampagne.kuerzel}</p>
<Assistent schritt={4} schritte={kampagnenSchritte(data.kampagne.id)} />

{#if fehler && feld !== 'gruppen'}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{fehler}</span></div>
{/if}

<form method="POST" class="karte formular" use:enhance novalidate>
  <fieldset
    class="gruppe"
    aria-describedby={feld === 'gruppen' && fehler ? 'gruppen-fehler' : 'gruppen-hinweis'}
  >
    <legend class="sg-field__label">Bildschirmgruppen</legend>
    <p class="sg-meta" id="gruppen-hinweis">
      Die Kampagne belegt Plätze in den Standard-Playlists dieser Gruppen. Sonderprogramm und
      Notfall gehen vor.
    </p>
    {#if data.gruppen.length === 0}
      <p>In diesem Bereich gibt es noch keine Gruppen.</p>
    {/if}
    {#each data.gruppen as g (g.id)}
      <label class="haken">
        <input
          type="checkbox"
          name="gruppen"
          value={g.id}
          checked={data.werte.gruppen.includes(g.id)}
        />
        <span>
          {g.name}
          <span class="sg-meta">
            · {anzahl(g.bildschirme)}{#if g.hoch > 0}, davon {g.hoch} im Hochformat{/if}
          </span>
        </span>
      </label>
    {/each}
    {#if feld === 'gruppen' && fehler}
      <p class="fehlertext" id="gruppen-fehler">{fehler}</p>
    {/if}
  </fieldset>

  <fieldset class="gruppe">
    <legend class="sg-field__label">Häufigkeit</legend>
    {#each data.haeufigkeiten as n (n)}
      <label class="haken">
        <input
          type="radio"
          name="haeufigkeit"
          value={String(n)}
          checked={data.werte.haeufigkeit === n}
        />
        jede {n}. Folie
      </label>
    {/each}
  </fieldset>

  <fieldset class="gruppe">
    <legend class="sg-field__label">Tageszeit</legend>
    {#each Object.entries(data.tageszeiten) as [wert, text] (wert)}
      <label class="haken">
        <input type="radio" name="tageszeit" value={wert} checked={data.werte.tageszeit === wert} />
        {text}
      </label>
    {/each}
  </fieldset>

  <div class="knoepfe">
    <button class="sg-btn sg-btn--primary">
      <Icon fuer="Speichern und weiter" /> Speichern und weiter
    </button>
    <a class="sg-btn sg-btn--secondary" href={`/inhalte/kampagnen/${data.kampagne.id}/einblendung`}>
      <Icon fuer="Zurück" />Zurück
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
    max-width: 720px;
  }
  .gruppe {
    margin: 0;
    padding: 0;
    border: 0;
  }
  .gruppe p {
    margin: 0 0 var(--space-2);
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
  .fehlertext {
    color: var(--danger-ink);
    font-weight: 600;
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
