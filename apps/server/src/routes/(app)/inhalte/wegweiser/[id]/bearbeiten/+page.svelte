<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import { behalten } from '#lib/behalten.ts';
  import Pfad from '#lib/components/Pfad.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import { afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import { toast } from '#lib/toast.svelte.ts';
  import { untrack } from 'svelte';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  const SYMBOLE = [
    ['garderobe', 'Garderobe'],
    ['gastronomie', 'Gastronomie'],
    ['bar', 'Bar'],
    ['information', 'Information'],
    ['wc', 'WC'],
    ['aufzug', 'Aufzug'],
  ] as const;
  const SEITEN = [
    ['links', 'Links'],
    ['mitte', 'Mitte'],
    ['rechts', 'Rechts'],
  ] as const;
  const MAX = 12;

  type Ebene = {
    schluessel: number;
    id: string | null;
    titel: string;
    titel_en: string;
    symbole: Record<'links' | 'mitte' | 'rechts', string[]>;
  };
  type Werte = typeof data.wegweiser;

  let zaehler = 0;
  const start = untrack(() =>
    form && 'werte' in form && form.werte ? (form.werte as unknown as Werte) : data.wegweiser,
  );
  let name = $state(start.name);
  let kopfLinks = $state(start.kopf_links ?? '');
  let kopfRechts = $state(start.kopf_rechts ?? '');
  let ebenen = $state<Ebene[]>(
    start.ebenen.map((e) => ({ ...e, titel_en: e.titel_en ?? '', schluessel: zaehler++ })),
  );

  const feld = $derived(form && 'feld' in form ? form.feld : null);
  const fehler = $derived(form && 'fehler' in form ? form.fehler : null);

  afterNavigate(() => {
    if (page.url.searchParams.has('neu'))
      toast.show('Wegweiser angelegt. Lege jetzt die Ebenen an.');
  });

  function neueEbene() {
    ebenen.push({
      schluessel: zaehler++,
      id: null,
      titel: '',
      titel_en: '',
      symbole: { links: [], mitte: [], rechts: [] },
    });
    // focus the title of the new level
    queueMicrotask(() => document.getElementById(`e${ebenen.length - 1}_titel`)?.focus());
  }
  function schieben(i: number, um: -1 | 1) {
    const [e] = ebenen.splice(i, 1);
    ebenen.splice(i + um, 0, e!);
    queueMicrotask(() =>
      document.getElementById(`e${i + um}_${um < 0 ? 'hoch' : 'runter'}`)?.focus(),
    );
  }
  function entfernen(i: number) {
    ebenen.splice(i, 1);
    queueMicrotask(() => document.getElementById('neue-ebene')?.focus());
  }
</script>

<svelte:head>
  <title>Aufbau – {data.wegweiser.name} – Wegweiser – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Inhalte', href: '/inhalte' },
    { text: 'Wegweiser', href: '/inhalte/wegweiser' },
    { text: data.wegweiser.name, href: `/inhalte/wegweiser/${data.wegweiser.id}` },
    { text: 'Aufbau' },
  ]}
/>
<div class="mit-hilfe">
  <h1>Aufbau von „{data.wegweiser.name}“</h1>
  <Hilfe thema="wegweiser.aufbauen" name="Aufbau des Wegweisers" />
</div>
<p class="sg-meta">{data.wegweiser.kuerzel}</p>

<form method="POST" class="formular" use:enhance={behalten}>
  {#if fehler && !feld}
    <div class="sg-notice sg-notice--error" role="alert"><span>{fehler}</span></div>
  {/if}
  <div class="kopf-felder">
    <div class="sg-field" class:sg-field--error={feld === 'name'}>
      <label class="sg-field__label" for="name">Name</label>
      <input
        class="sg-field__input"
        id="name"
        name="name"
        required
        maxlength="80"
        bind:value={name}
        aria-invalid={feld === 'name' ? 'true' : undefined}
        aria-describedby={feld === 'name' ? 'fehler-name' : undefined}
      />
      {#if feld === 'name'}<span class="sg-field__hint" id="fehler-name">{fehler}</span>{/if}
    </div>
    <div class="sg-field" class:sg-field--error={feld === 'kopf_links'}>
      <label class="sg-field__label" for="kopf_links">Kopfzeile links</label>
      <input
        class="sg-field__input"
        id="kopf_links"
        name="kopf_links"
        maxlength="80"
        bind:value={kopfLinks}
        aria-describedby="hilfe-kopf"
      />
    </div>
    <div class="sg-field" class:sg-field--error={feld === 'kopf_rechts'}>
      <label class="sg-field__label" for="kopf_rechts">Kopfzeile rechts</label>
      <input
        class="sg-field__input"
        id="kopf_rechts"
        name="kopf_rechts"
        maxlength="80"
        bind:value={kopfRechts}
        aria-describedby="hilfe-kopf"
      />
    </div>
    <p class="sg-field__hint breit" id="hilfe-kopf">
      Optional, z. B. „Ebene“ und „Level“. Ohne Text entfällt die Kopfzeile.
    </p>
  </div>

  <h2>Ebenen</h2>
  <p class="sg-meta">
    Von oben nach unten, wie auf dem Bildschirm. Symbole links und rechts stehen auf dem Bildschirm
    unter „L“ und „R“.
  </p>
  <input type="hidden" name="ebenen" value={ebenen.length} />
  {#if feld === 'ebenen'}
    <div class="sg-notice sg-notice--error" role="alert"><span>{fehler}</span></div>
  {/if}
  <ol class="ebenen">
    {#each ebenen as e, i (e.schluessel)}
      <li class="ebene" data-testid="ebene">
        <fieldset>
          <legend>Ebene {i + 1}{e.titel ? `: ${e.titel}` : ''}</legend>
          <input type="hidden" name={`e${i}_id`} value={e.id ?? ''} />
          <div class="titel-felder">
            <div class="sg-field" class:sg-field--error={feld === `e${i}_titel`}>
              <label class="sg-field__label" for={`e${i}_titel`}>Titel</label>
              <input
                class="sg-field__input"
                id={`e${i}_titel`}
                name={`e${i}_titel`}
                required
                maxlength="60"
                bind:value={e.titel}
                aria-invalid={feld === `e${i}_titel` ? 'true' : undefined}
                aria-describedby={feld === `e${i}_titel` ? `fehler-e${i}` : undefined}
              />
              {#if feld === `e${i}_titel`}
                <span class="sg-field__hint" id={`fehler-e${i}`}>{fehler}</span>
              {/if}
            </div>
            <div class="sg-field" class:sg-field--error={feld === `e${i}_titel_en`}>
              <label class="sg-field__label" for={`e${i}_titel_en`}>
                Titel auf Englisch (optional)
              </label>
              <input
                class="sg-field__input"
                id={`e${i}_titel_en`}
                name={`e${i}_titel_en`}
                maxlength="60"
                lang="en"
                bind:value={e.titel_en}
              />
            </div>
          </div>
          <div class="seiten">
            {#each SEITEN as [s, text] (s)}
              <fieldset class="seite">
                <legend class="sg-field__label">{text}</legend>
                {#each SYMBOLE as [art, symbolText] (art)}
                  <label class="haken">
                    <input
                      type="checkbox"
                      name={`e${i}_${s}`}
                      value={art}
                      bind:group={e.symbole[s]}
                    />
                    {symbolText}
                  </label>
                {/each}
              </fieldset>
            {/each}
          </div>
          <div class="ebene-knoepfe">
            {#if i > 0}
              <button
                type="button"
                class="sg-btn sg-btn--ghost"
                id={`e${i}_hoch`}
                onclick={() => schieben(i, -1)}
              >
                <Icon fuer="Nach oben" />Nach oben
              </button>
            {/if}
            {#if i < ebenen.length - 1}
              <button
                type="button"
                class="sg-btn sg-btn--ghost"
                id={`e${i}_runter`}
                onclick={() => schieben(i, 1)}
              >
                <Icon fuer="Nach unten" />Nach unten
              </button>
            {/if}
            {#if ebenen.length > 1}
              <button type="button" class="sg-btn sg-btn--ghost" onclick={() => entfernen(i)}>
                <Icon fuer="Ebene entfernen" />Ebene entfernen
              </button>
            {/if}
          </div>
        </fieldset>
      </li>
    {/each}
  </ol>
  {#if ebenen.length < MAX}
    <p>
      <button type="button" class="sg-btn sg-btn--secondary" id="neue-ebene" onclick={neueEbene}>
        <Icon fuer="Ebene hinzufügen" />Ebene hinzufügen
      </button>
    </p>
  {:else}
    <p class="sg-meta">Höchstens {MAX} Ebenen.</p>
  {/if}

  <div class="knoepfe">
    <button class="sg-btn sg-btn--primary"><Icon fuer="Speichern" /> Speichern</button>
    <a
      class="sg-btn sg-btn--secondary"
      href={`/inhalte/wegweiser/${data.wegweiser.id}`}
      data-verwerfen
    >
      <Icon fuer="Abbrechen" />Abbrechen
    </a>
  </div>
</form>

<style>
  h2 {
    margin: var(--space-6) 0 var(--space-1);
  }
  .formular {
    display: grid;
    gap: var(--space-4);
    max-width: 60rem;
  }
  .kopf-felder {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
    gap: var(--space-3);
  }
  .breit {
    grid-column: 1 / -1;
    margin: 0;
  }
  .ebenen {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--space-3);
  }
  .ebene > fieldset {
    margin: 0;
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    display: grid;
    gap: var(--space-3);
  }
  .ebene legend {
    font-weight: 600;
    padding: 0 var(--space-1);
  }
  .titel-felder {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
    gap: var(--space-3);
  }
  .seiten {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
    gap: var(--space-3);
  }
  .seite {
    margin: 0;
    padding: 0;
    border: none;
    display: grid;
    gap: var(--space-1);
  }
  .haken {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 44px;
  }
  .ebene-knoepfe,
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
