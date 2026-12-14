<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import { datumZeit } from '#lib/format.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });
  const fehler = $derived(form && 'fehler' in form ? form.fehler : null);
  const f = $derived(data.filter);
  const ERGEBNIS = { ok: 'OK', fehler: 'Fehler', abgelehnt: 'Abgelehnt' } as const;

  /** Link to another page with the same filter. */
  function seiteLink(n: number): string {
    return `?${data.exportQuery ? `${data.exportQuery}&` : ''}seite=${n}`;
  }
  const zahl = new Intl.NumberFormat('de-DE');
</script>

<svelte:head>
  <title>Protokoll – Verwaltung – Infobildschirme</title>
</svelte:head>

<div class="mit-hilfe">
  <h1>Protokoll</h1>
  <Hilfe thema="verwaltung.protokoll" name="Protokoll" />
</div>
<p class="einleitung">
  Wer wann was getan hat. Einträge lassen sich nicht ändern; nach {data.aufbewahrung} Tagen löscht ein
  stündlicher Auftrag sie.
</p>

{#if fehler}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{fehler}</span></div>
{/if}

<section class="karte" aria-labelledby="filter-titel">
  <h2 id="filter-titel">Filter</h2>
  <form method="GET" data-sveltekit-replacestate class="filter" data-sveltekit-keepfocus>
    <div class="sg-field">
      <label class="sg-field__label" for="von">Von</label>
      <input class="sg-field__input" id="von" name="von" type="date" value={f.von ?? ''} />
    </div>
    <div class="sg-field">
      <label class="sg-field__label" for="bis">Bis</label>
      <input class="sg-field__input" id="bis" name="bis" type="date" value={f.bis ?? ''} />
    </div>
    <div class="sg-field">
      <label class="sg-field__label" for="bereich">Bereich</label>
      <select class="sg-field__input" id="bereich" name="bereich" value={f.bereich ?? ''}>
        <option value="">alle</option>
        <option value="ohne">ohne Bereich (Anmeldung, Verwaltung)</option>
        {#each data.bereiche as b (b.id)}<option value={b.id}>{b.name}</option>{/each}
      </select>
    </div>
    <div class="sg-field">
      <label class="sg-field__label" for="modul">Art</label>
      <select class="sg-field__input" id="modul" name="modul" value={f.modul ?? ''}>
        <option value="">alle</option>
        {#each data.module as m (m)}<option value={m}>{m.replace(/[_.]/g, ' ')}</option>{/each}
      </select>
    </div>
    <div class="sg-field">
      <label class="sg-field__label" for="ergebnis">Ergebnis</label>
      <select class="sg-field__input" id="ergebnis" name="ergebnis" value={f.ergebnis ?? ''}>
        <option value="">alle</option>
        <option value="ok">OK</option>
        <option value="fehler">Fehler</option>
        <option value="abgelehnt">Abgelehnt</option>
      </select>
    </div>
    <div class="sg-field">
      <label class="sg-field__label" for="suche">Suche</label>
      <input
        class="sg-field__input"
        id="suche"
        name="suche"
        type="search"
        maxlength="100"
        value={f.suche ?? ''}
        aria-describedby="suche-hinweis"
      />
      <span class="sg-field__hint" id="suche-hinweis">Person, Aktion, Objekt, Details</span>
    </div>
    <div class="knoepfe">
      <button class="sg-btn sg-btn--primary"><Icon fuer="Anzeigen" /> Anzeigen</button>
      <a class="sg-btn sg-btn--secondary" href="/verwaltung/protokoll">
        <Icon fuer="Zurücksetzen" /> Zurücksetzen
      </a>
    </div>
  </form>
</section>

<div class="kopf">
  <p role="status">
    {zahl.format(data.anzahl)}
    {data.anzahl === 1 ? 'Eintrag' : 'Einträge'}{#if data.seiten > 1}
      · Seite {data.seite} von {data.seiten}{/if}
  </p>
  <a
    class="sg-btn sg-btn--secondary"
    href={`/verwaltung/protokoll/export?${data.exportQuery}`}
    download
  >
    <Icon fuer="Als Excel exportieren" />Als Excel exportieren
  </a>
</div>

{#if data.eintraege.length === 0}
  <div class="sg-notice sg-notice--info"><span>Keine Einträge für diesen Filter.</span></div>
{:else}
  <div class="tabelle-rahmen">
    <table>
      <caption class="vh">Protokolleinträge, neueste zuerst</caption>
      <thead>
        <tr>
          <th scope="col">Zeit</th>
          <th scope="col">Person</th>
          <th scope="col">Aktion</th>
          <th scope="col">Bereich</th>
          <th scope="col">Ergebnis</th>
          <th scope="col">Details</th>
        </tr>
      </thead>
      <tbody>
        {#each data.eintraege as e (e.id)}
          <tr>
            <th scope="row">{datumZeit(e.zeit)}</th>
            <td data-label="Person">{e.person ?? 'System'}</td>
            <td data-label="Aktion">
              {e.aktion}
              {#if e.objekt}<span class="sg-meta block objekt">{e.objekt}</span>{/if}
            </td>
            <td data-label="Bereich">{e.bereich ?? '–'}</td>
            <td data-label="Ergebnis">
              {#if e.ergebnis === 'ok'}{ERGEBNIS.ok}{:else}<strong>
                  {ERGEBNIS[e.ergebnis]}
                </strong>{/if}
            </td>
            <td data-label="Details">
              {#if e.details.length > 0 || e.ip}
                <details>
                  <summary>Details</summary>
                  <ul class="details">
                    {#each e.details as d, i (i)}<li>{d}</li>{/each}
                    {#if e.ip}<li>IP (gekürzt): {e.ip}</li>{/if}
                  </ul>
                </details>
              {:else}–{/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  {#if data.seiten > 1}
    <nav class="seiten" aria-label="Seiten des Protokolls">
      {#if data.seite > 1}<a class="sg-btn sg-btn--secondary" href={seiteLink(data.seite - 1)}>
          <Icon fuer="Neuere" />Neuere
        </a>{/if}
      {#if data.seite < data.seiten}<a
          class="sg-btn sg-btn--secondary"
          href={seiteLink(data.seite + 1)}
        >
          <Icon fuer="Ältere" />Ältere
        </a>{/if}
    </nav>
  {/if}
{/if}

<section class="karte oben" aria-labelledby="aufbewahrung-titel">
  <h2 id="aufbewahrung-titel">Aufbewahrung</h2>
  <form
    method="POST"
    action="?/aufbewahrung"
    use:enhance={() =>
      ({ update }) =>
        update({ reset: false })}
    class="filter"
  >
    <div class="sg-field">
      <label class="sg-field__label" for="tage">Einträge behalten (Tage)</label>
      <input
        class="sg-field__input"
        id="tage"
        name="tage"
        type="number"
        min="30"
        max="3650"
        required
        value={data.aufbewahrung}
        aria-describedby="tage-hinweis"
      />
      <span class="sg-field__hint" id="tage-hinweis">
        30 bis 3650 Tage. Mit dem Betriebsrat abstimmen.
      </span>
    </div>
    <div class="knoepfe">
      <button class="sg-btn sg-btn--secondary"><Icon fuer="Speichern" /> Speichern</button>
    </div>
  </form>
</section>

<style>
  .abstand {
    margin-bottom: var(--space-3);
  }
  .filter {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--space-3);
  }
  .knoepfe {
    display: flex;
    gap: var(--space-2);
  }
  .kopf {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    margin: var(--space-4) 0 var(--space-3);
  }
  .kopf p {
    margin: 0;
  }
  .objekt {
    overflow-wrap: anywhere;
  }
  .details {
    margin: var(--space-2) 0 0;
    padding-left: var(--space-4);
    overflow-wrap: anywhere;
  }
  .seiten {
    display: flex;
    gap: var(--space-2);
    margin-top: var(--space-3);
  }
  .oben {
    margin-top: var(--space-5);
  }
</style>
