<script lang="ts">
  import Leer from '#lib/components/Leer.svelte';
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import Hilfe from '#lib/components/Hilfe.svelte';
  import HinweisVorlageFormular from '#lib/components/HinweisVorlageFormular.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import SymbolIcon from '#lib/components/SymbolIcon.svelte';
  import { toast } from '#lib/toast.svelte.ts';
  import { zeilenLinks } from '#lib/zeilen.ts';
  import { page } from '$app/state';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();
  let offen = $state(false);

  $effect(() => {
    if (form && 'toast' in form && form.toast) {
      toast.show(form.toast);
      if ('form' in form && form.form === 'neu') offen = false;
    }
  });
  const neuFehler = $derived(
    form && 'form' in form && form.form === 'neu' && 'feld' in form ? form : null,
  );
  $effect(() => {
    if (neuFehler) offen = true;
  });
  $effect(() => {
    if (page.url.searchParams.get('gespeichert')) toast.show('Textvorlage gespeichert.');
  });
  const voll = $derived(data.bereiche.length === 1 && data.vorlagen.length >= data.vorlagenMax);
  const leer = { titel: '', text: '', symbol: '', bereich: '' };
</script>

<svelte:head>
  <title>Textvorlagen – Hinweise – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Inhalte', href: '/inhalte' },
    { text: 'Hinweise', href: '/inhalte/hinweise' },
    { text: 'Textvorlagen' },
  ]}
/>
<div class="titelzeile">
  <div class="mit-hilfe">
    <h1>Textvorlagen</h1>
    <Hilfe thema="hinweise.vorlagen" name="Textvorlagen" />
  </div>
  {#if !voll && data.bereiche.length > 0}
    <div class="sg-titel-knoepfe">
      <button
        type="button"
        class="sg-btn sg-btn--primary"
        aria-expanded={offen}
        aria-controls="vorlage-neu"
        onclick={() => (offen = !offen)}
      >
        <Icon fuer="Vorlage anlegen" />Textvorlage anlegen
      </button>
    </div>
  {/if}
</div>
<p class="einleitung">
  Häufige Hinweise als Vorlage: Wer einen Hinweis schreibt, wählt sie mit einem Klick und ändert nur
  noch, wo und wie lange. Höchstens {data.vorlagenMax} je Bereich.
</p>

{#if form && 'fehler' in form && form.fehler && !neuFehler}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{form.fehler}</span></div>
{/if}

{#if offen}
  <section class="karte abstand" id="vorlage-neu" aria-labelledby="neu-titel">
    <h2 id="neu-titel">Neue Textvorlage</h2>
    {#if neuFehler && !neuFehler.feld}
      <div class="sg-notice sg-notice--error" role="alert"><span>{neuFehler.fehler}</span></div>
    {/if}
    <HinweisVorlageFormular
      action="?/anlegen"
      werte={neuFehler?.werte ?? leer}
      feld={neuFehler?.feld ?? null}
      fehler={neuFehler?.fehler ?? null}
      bereiche={data.bereiche}
      symbole={data.symbole}
      titelMax={data.titelMax}
      textMax={data.textMax}
      knopf="Anlegen"
      abbrechen={() => (offen = false)}
    />
  </section>
{/if}

{#if data.vorlagen.length === 0}
  <Leer
    text={!voll && data.bereiche.length > 0
      ? 'Noch keine Textvorlagen. Lege die erste mit „Textvorlage anlegen“ an.'
      : 'Noch keine Textvorlagen.'}
  />
{:else}
  <div class="tabelle-rahmen">
    <table use:zeilenLinks>
      <caption class="vh">Textvorlagen</caption>
      <thead>
        <tr>
          <th scope="col">Titel</th>
          <th scope="col">Text</th>
          {#if data.bereiche.length > 1}<th scope="col">Bereich</th>{/if}
          <th scope="col"><span class="vh">Aktionen</span></th>
        </tr>
      </thead>
      <tbody>
        {#each data.vorlagen as v (v.id)}
          <tr>
            <th scope="row">
              <span class="titel">
                {#if v.symbol}<SymbolIcon art={v.symbol} />{/if}
                <a class="sg-link--objekt" href={`/inhalte/hinweise/vorlagen/${v.id}`}>{v.titel}</a>
              </span>
            </th>
            <td data-label="Text">{v.text ?? '–'}</td>
            {#if data.bereiche.length > 1}<td data-label="Bereich">{v.bereich}</td>{/if}
            <td class="aktion">
              <Bestaetigen
                knopf="Löschen"
                symbol={`Textvorlage „${v.titel}“ löschen`}
                titel="Textvorlage löschen?"
                text={`„${v.titel}“ steht dann nicht mehr zur Wahl. Laufende Hinweise bleiben.`}
                bestaetigen="Löschen"
                action="?/loeschen"
              >
                <input type="hidden" name="id" value={v.id} />
              </Bestaetigen>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/if}

<style>
  .titelzeile {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
  }
  .abstand {
    margin-bottom: var(--space-4);
  }
  .titel {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
  }
  .aktion {
    text-align: right;
    width: 1%;
  }
</style>
