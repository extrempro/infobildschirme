<script lang="ts">
  import { enhance } from '$app/forms';
  import { GERAETEARTEN, GERAETEART_WERTE, TERMINAL_ADRESSE_MAX } from '#lib/bedienung.ts';
  import { behalten } from '#lib/behalten.ts';
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import { toast } from '#lib/toast.svelte.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();
  const b = $derived(data.bildschirm);

  // svelte-ignore state_referenced_locally
  let art = $state(data.bildschirm.art);
  // svelte-ignore state_referenced_locally
  let adresse = $state(data.bildschirm.adresse);

  const fehlerAn = (feld: string) =>
    form && 'feld' in form && form.feld === feld ? form.fehler : null;
  const artFehler = $derived(fehlerAn('art'));
  const adresseFehler = $derived(fehlerAn('adresse'));

  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });
</script>

<svelte:head>
  <title>Bedienung – {b.name} – Bildschirme – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Bildschirme', href: '/bildschirme' },
    { text: b.name, href: `/bildschirme/${b.id}` },
    { text: 'Bedienung' },
  ]}
/>
<div class="mit-hilfe">
  <h1>Bedienung</h1>
  <Hilfe thema="bildschirme.bedienung" name="Bedienung" />
</div>
<p class="einleitung">{b.name} · {b.kuerzel} · {b.gruppe ?? 'ohne Gruppe'} · {b.standort}</p>

{#if b.art === 'terminal'}
  <div class="sg-notice sg-notice--info abstand">
    <span>
      <strong>Am Gerät noch ohne Wirkung:</strong> Der Player zeigt weiter seine Inhalte. Die Terminalansicht
      öffnet er erst mit einem späteren Player-Update.
    </span>
  </div>
{/if}

<section class="karte" aria-labelledby="geraeteart-titel">
  <h2 id="geraeteart-titel">Geräteart</h2>
  <form method="POST" use:enhance={behalten} novalidate>
    <fieldset class="arten" aria-describedby={artFehler ? 'art-fehler' : undefined}>
      <legend class="sg-field__label">Was ist das Gerät?</legend>
      {#each GERAETEART_WERTE as w (w)}
        <label class="haken">
          <input type="radio" name="art" value={w} bind:group={art} />
          <span>
            <strong>{GERAETEARTEN[w].text}</strong>
            <span class="sg-meta block">{GERAETEARTEN[w].beschreibung}</span>
          </span>
        </label>
      {/each}
      {#if artFehler}
        <span class="sg-field__hint" id="art-fehler" role="alert">{artFehler}</span>
      {/if}
    </fieldset>
    {#if art === 'terminal'}
      <div class="sg-field" class:sg-field--error={!!adresseFehler}>
        <label class="sg-field__label" for="adresse">Adresse der Terminalansicht im Intranet</label>
        <input
          class="sg-field__input"
          id="adresse"
          name="adresse"
          type="url"
          inputmode="url"
          required
          maxlength={TERMINAL_ADRESSE_MAX}
          autocomplete="off"
          spellcheck="false"
          bind:value={adresse}
          aria-invalid={adresseFehler ? 'true' : undefined}
          aria-describedby={adresseFehler ? 'adresse-fehler' : 'adresse-hinweis'}
        />
        {#if adresseFehler}<span class="sg-field__hint" id="adresse-fehler">{adresseFehler}</span>
        {:else}<span class="sg-field__hint" id="adresse-hinweis">
            Zum Beispiel https://intranet.example.com/terminal
          </span>{/if}
      </div>
    {:else if b.art === 'terminal'}
      <p class="sg-meta">Beim Speichern wird die Adresse der Terminalansicht gelöscht.</p>
    {/if}
    <div>
      <button class="sg-btn sg-btn--confirm"><Icon fuer="Speichern" />Speichern</button>
    </div>
  </form>
</section>

<style>
  form {
    display: grid;
    gap: var(--space-4);
    max-width: 40rem;
  }
  .abstand {
    margin-bottom: var(--space-4);
  }
  .arten {
    margin: 0;
    padding: 0;
    border: 0;
  }
  .haken {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-height: var(--size-touch);
    padding: var(--space-1) 0;
  }
  .haken input {
    flex: none;
    width: 20px;
    height: 20px;
    accent-color: var(--accent);
  }
  .block {
    display: block;
  }
</style>
