<script lang="ts">
  // One data source: state of the last fetch, settings, fetch log, delete.
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import { behalten } from '#lib/behalten.ts';
  import { abrufDauer, datumZeit } from '#lib/format.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import { enhance } from '$app/forms';
  import { afterNavigate, invalidateAll } from '$app/navigation';
  import { page } from '$app/state';
  import Formular from '../Formular.svelte';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();
  const q = $derived(data.quelle);
  afterNavigate(() => {
    if (page.url.searchParams.has('angelegt')) toast.show('Datenquelle angelegt.');
  });
  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
    if (form && 'loeschFehler' in form && form.loeschFehler) toast.show(form.loeschFehler);
  });
  // after „Jetzt abrufen“ the worker answers within seconds: look again shortly
  $effect(() => {
    if (form && 'toast' in form && form.toast?.startsWith('Abruf')) {
      const t = setTimeout(() => invalidateAll(), 4000);
      return () => clearTimeout(t);
    }
  });
  const feld = $derived(form && 'feld' in form ? (form.feld ?? null) : null);
  const fehler = $derived(form && 'fehler' in form ? (form.fehler ?? null) : null);
  const werte = $derived(
    form && 'werte' in form && form.werte
      ? form.werte
      : { name: q.name, adresse: q.adresse, geheimnis: q.geheimnis, aktiv: q.aktiv },
  );
</script>

<svelte:head>
  <title>{q.name} – Datenquellen – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Verwaltung', href: '/verwaltung' },
    { text: 'Datenquellen', href: '/verwaltung/datenquellen' },
    { text: q.name },
  ]}
/>
<div class="kopfzeile">
  <div class="mit-hilfe">
    <h1>{q.name}</h1>
    <Hilfe thema="verwaltung.datenquellen" name="Datenquelle" />
  </div>
  <span class="sg-meta">{q.kuerzel} · {q.art} · Bereich {q.bereich}</span>
  <div class="sg-titel-knoepfe">
    <form method="POST" action="?/abrufen" use:enhance data-ohne-schutz>
      <button class="sg-btn sg-btn--secondary"><Icon fuer="Jetzt abrufen" />Jetzt abrufen</button>
    </form>
  </div>
</div>

<div class="zweispaltig">
  <div class="haupt">
    <section class="karte" aria-labelledby="stand-titel">
      <h2 id="stand-titel">Stand</h2>
      {#if q.fehler}
        <div class="sg-notice sg-notice--warn" role="status">
          <span><strong>Letzter Abruf fehlgeschlagen:</strong> {q.fehler}</span>
        </div>
      {/if}
      {#if q.stand}
        <dl class="fakten">
          <dt>Zabbix</dt>
          <dd>Version {q.stand.version}</dd>
          <dt>Hosts überwacht</dt>
          <dd>{q.stand.hosts.toLocaleString('de-DE')}</dd>
          <dt>Stand</dt>
          <dd>{datumZeit(q.standAm)}</dd>
        </dl>
        <table class="sg-table">
          <caption>Offene Probleme nach Schweregrad</caption>
          <thead>
            <tr><th scope="col">Schweregrad</th><th scope="col" class="zahl">Probleme</th></tr>
          </thead>
          <tbody>
            {#each q.stand.probleme as p (p.grad)}
              <tr>
                <th scope="row">{p.grad}</th>
                <td class="zahl">{p.n.toLocaleString('de-DE')}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      {:else}
        <p class="sg-meta">
          {q.aktiv ? 'Noch kein erfolgreicher Abruf.' : 'Abruf ist ausgeschaltet.'}
        </p>
      {/if}
    </section>

    <section class="karte" aria-labelledby="protokoll-titel">
      <h2 id="protokoll-titel">Abruf-Protokoll</h2>
      {#if data.protokoll.length === 0}
        <p class="sg-meta">Noch keine Abrufe.</p>
      {:else}
        <table class="sg-table">
          <caption class="vh">Die letzten Abrufe</caption>
          <thead>
            <tr>
              <th scope="col">Zeit</th>
              <th scope="col">Ergebnis</th>
              <th scope="col">Dauer</th>
            </tr>
          </thead>
          <tbody>
            {#each data.protokoll as p, i (i)}
              <tr>
                <th scope="row">{datumZeit(p.zeit)}</th>
                <td>
                  <span class={`sg-chip ${p.ergebnis === 'ok' ? 'sg-chip--ok' : 'sg-chip--warn'}`}>
                    {p.ergebnis === 'ok' ? 'OK' : 'Fehler'}
                  </span>
                  {#if p.meldung}<span class="sg-meta">{p.meldung}</span>{/if}
                </td>
                <td>
                  {abrufDauer(p.dauer_ms)}
                  {#if (p.dauer_ms ?? 0) >= 60_000}
                    <span class="sg-meta block">länger als der Abruftakt von 1 Minute</span>
                  {/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      {/if}
    </section>
  </div>

  <aside class="seitlich">
    <section class="karte" aria-labelledby="einstellungen-titel">
      <div class="mit-hilfe">
        <h2 id="einstellungen-titel">Einstellungen</h2>
        <Hilfe thema="verwaltung.datenquellen" name="Einstellungen der Datenquelle" />
      </div>
      <form method="POST" action="?/speichern" class="formular" use:enhance={behalten} novalidate>
        <Formular {werte} {feld} {fehler} />
        <button class="sg-btn sg-btn--confirm"><Icon fuer="Speichern" />Speichern</button>
      </form>
    </section>
    <section class="karte" aria-labelledby="genutzt-titel">
      <h2 id="genutzt-titel">Genutzt in</h2>
      {#if data.genutzt.length === 0}
        <p class="sg-meta">Noch keine Folie zeigt diese Datenquelle.</p>
      {:else}
        <ul class="genutzt">
          {#each data.genutzt as p (p.id)}
            <li>
              {#if data.darfInhalte}
                <a class="sg-link--objekt" href={`/inhalte/playlists/${p.id}`}>{p.name}</a>
              {:else}
                <strong>{p.name}</strong>
              {/if}
              <span class="sg-meta">
                {p.kuerzel} · {p.folien === 1 ? '1 Folie' : `${p.folien} Folien`}
              </span>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
    <section class="karte" aria-labelledby="loeschen-titel">
      <h2 id="loeschen-titel">Löschen</h2>
      {#if data.genutzt.length > 0}
        <p class="sg-meta">
          Solange Folien diese Datenquelle zeigen, lässt sie sich nicht löschen. Entferne die Folien
          zuerst aus den Playlists.
        </p>
      {:else}
        <Bestaetigen
          knopf="Löschen"
          titel={`„${q.name}“ löschen?`}
          text="Die Datenquelle und ihr Abruf-Protokoll werden gelöscht. Das lässt sich nicht rückgängig machen."
          bestaetigen="Löschen"
          action="?/loeschen"
        />
      {/if}
    </section>
  </aside>
</div>

<style>
  .genutzt {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .genutzt li {
    display: flex;
    flex-direction: column;
  }
  .kopfzeile {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    margin-bottom: var(--space-4);
  }
  .kopfzeile .mit-hilfe {
    margin: 0;
  }
  .zweispaltig {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 24rem);
    gap: var(--space-4);
    align-items: start;
  }
  .haupt,
  .seitlich {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    min-width: 0;
  }
  .karte h2 {
    margin-top: 0;
  }
  .fakten {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: var(--space-1) var(--space-3);
    margin: var(--space-3) 0;
  }
  .fakten dt {
    color: var(--ink-secondary);
  }
  .fakten dd {
    margin: 0;
  }
  caption {
    text-align: left;
    font-weight: 600;
    margin-bottom: var(--space-2);
  }
  .zahl {
    text-align: right;
  }
  .formular {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .formular > button {
    align-self: flex-start;
  }
  @media (max-width: 1100px) {
    .zweispaltig {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
