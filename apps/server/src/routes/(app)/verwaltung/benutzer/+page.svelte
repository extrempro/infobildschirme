<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import { afterNavigate } from '$app/navigation';
  import { enhance } from '$app/forms';
  import { page } from '$app/state';
  import { behalten } from '#lib/behalten.ts';
  import { zeilenLinks } from '#lib/zeilen.ts';
  import { datumZeit } from '#lib/format.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  afterNavigate(() => {
    if (page.url.searchParams.has('geloescht')) toast.show('Konto gelöscht.');
  });
  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });

  const feld = $derived(form && 'feld' in form ? form.feld : null);
  const tageWert = $derived(
    form && 'werte' in form && form.werte ? form.werte.tage : String(data.aufraeumen.tage),
  );

  let auswahl = $state<string[]>([]);
  const umschalten = (id: string) => {
    auswahl = auswahl.includes(id) ? auswahl.filter((x) => x !== id) : [...auswahl, id];
  };
  const waehlbar = $derived(data.benutzer.filter((b) => b.loeschbar).map((b) => b.id));
  const alleGewaehlt = $derived(
    waehlbar.length > 0 && waehlbar.every((id) => auswahl.includes(id)),
  );
  function sammelErgebnis(result: { type: string; data?: Record<string, unknown> }) {
    const d = result.data as { toast?: string; fehler?: string } | undefined;
    if (result.type === 'success') {
      if (d?.toast) toast.show(d.toast);
      auswahl = [];
    } else if (result.type === 'failure' && d?.fehler) {
      toast.show(d.fehler);
    }
  }

  type Filter = 'alle' | 'ohne-rolle' | 'lange';
  const FILTER_TEXT = $derived<Record<Filter, string>>({
    alle: 'Alle',
    'ohne-rolle': 'Ohne Rolle',
    lange: `Länger als ${data.aufraeumen.tage} Tage nicht angemeldet`,
  });
  const filterHref = (f: Filter) =>
    f === 'alle' ? '/verwaltung/benutzer' : `/verwaltung/benutzer?filter=${f}`;
</script>

<svelte:head>
  <title>Benutzer – Verwaltung – Infobildschirme</title>
</svelte:head>

<div class="kopfzeile">
  <div class="mit-hilfe">
    <h1>Benutzer</h1>
    <Hilfe thema="verwaltung.benutzer" name="Benutzer" />
  </div>
  <a class="sg-btn sg-btn--primary" href="/verwaltung/einladungen">
    <Icon fuer="Lokales Konto einladen" /> Lokales Konto einladen
  </a>
</div>
<p class="einleitung">
  Firmenkonten erhalten ihre Rollen über <a href="/verwaltung/gruppen">SSO-Gruppen</a>, lokale
  Konten über die Einladung.
</p>

<section class="karte" aria-labelledby="aufraeumen-titel">
  <div class="karte-kopf">
    <h2 id="aufraeumen-titel">Automatisch aufräumen</h2>
    <span class={`sg-chip ${data.aufraeumen.an ? 'sg-chip--ok' : 'sg-chip--off'}`}>
      <Icon name={data.aufraeumen.an ? 'check' : 'x'} />{data.aufraeumen.an ? 'Ein' : 'Aus'}
    </span>
  </div>
  <p class="sg-meta abstand-unten">
    Firmenkonten ohne Rolle, die sich so lange nicht angemeldet haben, löscht der nächtliche
    Aufräumauftrag. Lokale Konten und Konten mit Rolle bleiben immer.
  </p>
  <form method="POST" action="?/aufraeumen" class="aufraeumen" use:enhance={behalten} novalidate>
    <label class="haken">
      <input type="checkbox" name="an" checked={data.aufraeumen.an} />
      Aufräumen eingeschaltet
    </label>
    <div class="sg-field" class:sg-field--error={feld === 'tage'}>
      <label class="sg-field__label" for="tage">Ohne Anmeldung seit (Tagen)</label>
      <input
        class="sg-field__input tage"
        id="tage"
        name="tage"
        inputmode="numeric"
        value={tageWert}
        aria-invalid={feld === 'tage' ? 'true' : undefined}
        aria-describedby={feld === 'tage' ? 'fehler-tage' : 'hilfe-tage'}
      />
      {#if feld === 'tage'}<span class="sg-field__hint" id="fehler-tage">{form?.fehler}</span>
      {:else}<span class="sg-field__hint" id="hilfe-tage">
          {data.tageMin} bis {data.tageMax} Tage
        </span>{/if}
    </div>
    <button class="sg-btn sg-btn--confirm"><Icon fuer="Speichern" />Speichern</button>
  </form>
  {#if data.aufraeumen.an}
    <p class="sg-meta">
      Beim nächsten Lauf betroffen: {data.aufraeumen.betroffen === 1
        ? '1 Konto'
        : `${data.aufraeumen.betroffen} Konten`} · Gelöschte Konten stehen im Protokoll.
    </p>
  {/if}
</section>

<nav class="filter" aria-label="Konten filtern">
  {#each Object.entries(FILTER_TEXT) as [f, text] (f)}
    <a
      class="sg-pill"
      href={filterHref(f as Filter)}
      aria-current={data.filter === f ? 'page' : undefined}
    >
      {text} <span class="sg-pill__count">{data.anzahl[f as Filter]}</span>
    </a>
  {/each}
</nav>

{#if auswahl.length > 0}
  <div class="sammel" role="group" aria-label="Sammelaktion">
    <strong>{auswahl.length} ausgewählt</strong>
    <Bestaetigen
      knopf="Auswahl löschen"
      titel={auswahl.length === 1 ? '1 Konto löschen?' : `${auswahl.length} Konten löschen?`}
      text="Die Personen werden sofort abgemeldet. Rollen, Sitzungen und Anmeldedaten werden entfernt; das lässt sich nicht rückgängig machen. Im Protokoll bleiben Name und Aktionen erhalten."
      warnung="Firmenkonten, die noch in einer SSO-Gruppe sind, entstehen bei der nächsten Anmeldung neu."
      bestaetigen="Löschen"
      action="?/loeschen"
      fertig={sammelErgebnis}
    >
      {#each auswahl as id (id)}<input type="hidden" name="konto" value={id} />{/each}
    </Bestaetigen>
    <button type="button" class="sg-btn sg-btn--ghost" onclick={() => (auswahl = [])}>
      <Icon fuer="Auswahl aufheben" />Auswahl aufheben
    </button>
  </div>
{/if}

{#if data.benutzer.length === 0}
  <div class="sg-notice sg-notice--info">
    <span>
      {data.filter === 'alle'
        ? 'Noch keine Konten. Firmenkonten erscheinen nach der ersten Anmeldung.'
        : 'Keine Konten in diesem Filter.'}
    </span>
  </div>
{:else}
  <div class="tabelle-rahmen">
    <table use:zeilenLinks>
      <caption class="vh">Konten mit Rollen</caption>
      <thead>
        <tr>
          <th scope="col" class="wahl">
            <input
              type="checkbox"
              aria-label="Alle auswählen"
              checked={alleGewaehlt}
              disabled={waehlbar.length === 0}
              onchange={() => (auswahl = alleGewaehlt ? [] : [...waehlbar])}
            />
          </th>
          <th scope="col">Name</th>
          <th scope="col">Rollen</th>
          <th scope="col">Status</th>
          <th scope="col">Letzte Anmeldung</th>
        </tr>
      </thead>
      <tbody>
        {#each data.benutzer as b (b.id)}
          <tr class:gewaehlt={auswahl.includes(b.id)}>
            <td class="wahl">
              {#if b.loeschbar}
                <input
                  type="checkbox"
                  aria-label={`${b.anzeigename} auswählen`}
                  checked={auswahl.includes(b.id)}
                  onchange={() => umschalten(b.id)}
                />
              {/if}
            </td>
            <th scope="row">
              <a class="sg-link--objekt" href={`/verwaltung/benutzer/${b.id}`}>{b.anzeigename}</a>
              <span class="sg-meta block">
                {b.art === 'sso' ? 'Firmenkonto' : 'Lokales Konto'}{b.email ? ` · ${b.email}` : ''}
              </span>
            </th>
            <td data-label="Rollen">
              {#if b.rollen.length}
                <ul class="rollen">
                  {#each b.rollen as r (r)}<li>{r}</li>{/each}
                </ul>
              {:else}
                <span class="sg-meta">keine</span>
              {/if}
            </td>
            <td data-label="Status">
              {#if b.aufraeumen}
                <span class="sg-chip sg-chip--warn"><Icon name="history" />Wird aufgeräumt</span>
              {:else}<span
                  class={`sg-chip ${b.status === 'Aktiv' ? 'sg-chip--ok' : b.status === 'Gesperrt' ? 'sg-chip--warn' : b.status === 'Eingeladen' ? 'sg-chip--plan' : 'sg-chip--idle'}`}
                >
                  {b.status}
                </span>{/if}
            </td>
            <td data-label="Letzte Anmeldung">{datumZeit(b.letzteAnmeldung)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  <p class="sg-meta hinweis">
    Dein eigenes Konto und das letzte Konto mit der Rolle Verwaltung (IT) haben kein Auswahlfeld.
  </p>
{/if}

<style>
  .karte-kopf {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    margin-bottom: var(--space-2);
  }
  .karte-kopf h2 {
    margin: 0;
  }
  .abstand-unten {
    margin: 0 0 var(--space-3);
  }
  .aufraeumen {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--space-3) var(--space-4);
    margin-bottom: var(--space-3);
  }
  .haken {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-height: 44px;
  }
  .haken input,
  .wahl input {
    width: 20px;
    height: 20px;
  }
  .tage {
    width: 8rem;
  }
  .filter {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin: var(--space-4) 0 var(--space-3);
  }
  .sammel {
    position: sticky;
    top: var(--space-2);
    z-index: 5;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    margin: var(--space-3) 0;
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-lg);
    background: var(--surface-selected);
    border: 1px solid var(--accent-soft);
  }
  .wahl {
    width: 44px;
  }
  tr.gewaehlt {
    background: var(--surface-selected);
  }
  .hinweis {
    margin-top: var(--space-3);
  }
</style>
