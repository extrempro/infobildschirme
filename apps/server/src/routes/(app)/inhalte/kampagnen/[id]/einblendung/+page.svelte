<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import { behalten } from '#lib/behalten.ts';
  import Pfad from '#lib/components/Pfad.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import Assistent from '#lib/components/Assistent.svelte';
  import { kampagnenSchritte } from '#lib/kampagnen-schritte.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  let art = $state<'termine' | 'text' | 'keine'>('termine');
  let text = $state('');
  let karten = $state(true);
  $effect.pre(() => {
    art = data.werte.einblendung;
    text = data.werte.text;
    karten = data.werte.kartenstatus;
  });
  const feld = $derived(form?.feld ?? '');
  const fehler = $derived(form?.fehler ?? null);
  const vorschau = $derived(
    art === 'keine'
      ? null
      : art === 'text'
        ? text.trim() || null
        : karten
          ? data.vorschau.mit
          : data.vorschau.ohne,
  );
</script>

<svelte:head>
  <title>Einblendung – {data.kampagne.titel} – Kampagnen – Infobildschirme</title>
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
  <Hilfe thema="kampagnen.uebersicht" name="Einblendung der Kampagne" />
</div>
<p class="sg-meta">{data.kampagne.kuerzel}</p>
<Assistent schritt={3} schritte={kampagnenSchritte(data.kampagne.id)} />

{#if fehler && feld !== 'text'}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{fehler}</span></div>
{/if}

<form method="POST" class="karte formular" use:enhance={behalten} novalidate>
  <p class="sg-meta">Die Einblendung steht als Leiste unter dem Trailer, nie auf dem Bild.</p>
  <fieldset class="gruppe">
    <legend class="sg-field__label">Einblendung</legend>
    <label class="haken">
      <input type="radio" name="einblendung" value="termine" bind:group={art} />
      Aus den Termindaten
    </label>
    <label class="haken">
      <input type="radio" name="einblendung" value="text" bind:group={art} />
      Eigener Text
    </label>
    <label class="haken">
      <input type="radio" name="einblendung" value="keine" bind:group={art} />
      Keine
    </label>
  </fieldset>

  {#if art === 'text'}
    <div class="sg-field" class:sg-field--error={feld === 'text'}>
      <label class="sg-field__label" for="text">Text der Einblendung</label>
      <input
        class="sg-field__input"
        id="text"
        name="text"
        maxlength={data.max}
        bind:value={text}
        aria-invalid={feld === 'text' ? 'true' : undefined}
        aria-describedby={feld === 'text' && fehler ? 'text-fehler' : 'text-zaehler'}
      />
      {#if feld === 'text' && fehler}
        <span class="sg-field__hint" id="text-fehler">{fehler}</span>
      {:else}
        <span class="sg-field__hint" id="text-zaehler">{text.length} von {data.max} Zeichen</span>
      {/if}
    </div>
  {:else}
    <input type="hidden" name="text" value={text} />
  {/if}

  <label class="haken">
    <input type="checkbox" name="kartenstatus" value="ja" bind:checked={karten} />
    Automatisch wechseln nach Kartenstatus („Restkarten“, „Ausverkauft“, „Heute zum letzten Mal“)
  </label>

  <section class="vorschau" aria-labelledby="vorschau-titel">
    <h2 id="vorschau-titel">So sieht die Leiste heute aus</h2>
    {#if vorschau}
      <p class="leiste">{vorschau}</p>
    {:else if art === 'termine'}
      <p class="sg-meta">Keine kommenden Termine – die Leiste bleibt leer.</p>
    {:else}
      <p class="sg-meta">Keine Leiste.</p>
    {/if}
  </section>

  <div class="knoepfe">
    <button class="sg-btn sg-btn--primary">
      <Icon fuer="Speichern und weiter" /> Speichern und weiter
    </button>
    <a class="sg-btn sg-btn--secondary" href={`/inhalte/kampagnen/${data.kampagne.id}/material`}>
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
    gap: var(--space-4);
    max-width: 720px;
  }
  .formular > p {
    margin: 0;
  }
  .gruppe {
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
  .vorschau h2 {
    font-size: var(--type-label-size);
    margin: 0 0 var(--space-2);
  }
  .leiste {
    margin: 0;
    padding: var(--space-3) var(--space-4);
    border-radius: var(--radius-sm);
    background: var(--ink);
    color: var(--ink-inverse);
    font-weight: 600;
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
