<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import { toast } from '#lib/toast.svelte.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });
  const fehler = $derived(form && 'fehler' in form ? form.fehler : null);
</script>

<svelte:head>
  <title>Notfall-Texte – Verwaltung – Infobildschirme</title>
</svelte:head>

<div class="mit-hilfe">
  <h1>Notfall-Texte</h1>
  <Hilfe thema="verwaltung.notfall-texte" name="Notfall-Texte" />
</div>
<p class="einleitung">
  Vorlagen für die Notfall-Meldung. Sie stehen beim Auslösen zuerst zur Wahl; eigener Text ist
  zusätzlich möglich. Texte mit Brandschutz und Sicherheitsbeauftragten abstimmen.
</p>
{#if data.ohneNotfall.length > 0}
  <div class="sg-notice sg-notice--warn abstand" role="status">
    <span>
      Notfall ausgeschaltet in:
      {#each data.ohneNotfall as b, i (b.id)}{#if i > 0},
        {/if}<a href={`/verwaltung/bereiche/${b.id}`}>{b.name}</a>{/each}. Dort kann niemand einen
      Notfall auslösen. Einschalten unter Verwaltung › Bereiche.
    </span>
  </div>
{/if}

<section class="karte" aria-labelledby="neu-titel">
  <h2 id="neu-titel">Text anlegen</h2>
  {#if fehler}
    <div class="sg-notice sg-notice--error abstand" role="alert"><span>{fehler}</span></div>
  {/if}
  <form method="POST" action="?/anlegen" class="formular" use:enhance>
    <div class="sg-field">
      <label class="sg-field__label" for="titel">Titel</label>
      <input
        class="sg-field__input"
        id="titel"
        name="titel"
        maxlength="80"
        required
        value={form && 'titel' in form ? form.titel : ''}
      />
    </div>
    <div class="sg-field">
      <label class="sg-field__label" for="text">Text auf den Bildschirmen</label>
      <textarea
        class="sg-field__input"
        id="text"
        name="text"
        rows="3"
        maxlength={data.maxText}
        required
        aria-describedby="text-hinweis">{form && 'text' in form ? form.text : ''}</textarea
      >
      <span class="sg-field__hint" id="text-hinweis">Höchstens {data.maxText} Zeichen.</span>
    </div>
    <div><button class="sg-btn sg-btn--primary"><Icon fuer="Anlegen" /> Anlegen</button></div>
  </form>
</section>

{#if data.texte.length === 0}
  <div class="sg-notice sg-notice--info"><span>Noch keine Texte angelegt.</span></div>
{:else}
  <div class="tabelle-rahmen">
    <table>
      <caption class="vh">Notfall-Texte</caption>
      <thead>
        <tr><th scope="col">Titel</th><th scope="col">Text</th><th scope="col">Aktion</th></tr>
      </thead>
      <tbody>
        {#each data.texte as t (t.id)}
          <tr>
            <th scope="row">{t.titel}</th>
            <td data-label="Text" class="text">{t.text}</td>
            <td data-label="Aktion">
              <Bestaetigen
                knopf="Löschen"
                titel={`„${t.titel}“ löschen?`}
                text="Laufende Notfälle mit diesem Text bleiben unverändert."
                bestaetigen="Löschen"
                action="?/loeschen"
              >
                <input type="hidden" name="id" value={t.id} />
              </Bestaetigen>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/if}

<style>
  .abstand {
    margin-bottom: var(--space-3);
  }
  .text {
    white-space: pre-line;
  }
</style>
