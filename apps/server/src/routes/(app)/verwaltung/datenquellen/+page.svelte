<script lang="ts">
  import Leer from '#lib/components/Leer.svelte';
  // Verwaltung › Datenquellen: the Spielplan first, then the further sources (Zabbix …).
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { datumZeit } from '#lib/format.ts';
  import { zeilenLinks } from '#lib/zeilen.ts';
  import { afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import { toast } from '#lib/toast.svelte.ts';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();
  afterNavigate(() => {
    if (page.url.searchParams.has('geloescht')) toast.show('Datenquelle gelöscht.');
  });
</script>

<svelte:head>
  <title>Datenquellen – Verwaltung – Infobildschirme</title>
</svelte:head>

<div class="kopfzeile">
  <div class="mit-hilfe">
    <h1>Datenquellen</h1>
    <Hilfe thema="verwaltung.datenquellen" name="Datenquellen" />
  </div>
  <div class="sg-titel-knoepfe">
    <a class="sg-btn sg-btn--primary" href="/verwaltung/datenquellen/neu">
      <Icon fuer="Datenquelle anlegen" />Datenquelle anlegen
    </a>
  </div>
</div>
<p class="einleitung">
  Woher die Bildschirme Daten bekommen. Der Server holt sie ab, die Player fragen nie selbst.
</p>

<section class="karte abstand" aria-labelledby="spielplan-titel">
  <div class="karten-kopf">
    <h2 id="spielplan-titel">Spielplan</h2>
    <a class="sg-btn sg-btn--secondary" href="/verwaltung/datenquelle">
      <Icon fuer="Spielplan öffnen" />Spielplan öffnen
    </a>
  </div>
  <p class="sg-meta">
    Produktionen und Termine für Fokus, Auswahl, Monatsplan und Seiten; Abruf alle 5 Minuten.
  </p>
</section>

<section class="karte" aria-labelledby="weitere-titel">
  <h2 id="weitere-titel">Weitere Datenquellen</h2>
  {#if data.quellen.length === 0}
    <Leer
      text="Noch keine weitere Datenquelle. Lege z. B. Zabbix für das Monitoring mit „Datenquelle anlegen“ an."
    />
  {:else}
    <div class="tabelle-rahmen innen">
      <table class="sg-table" use:zeilenLinks>
        <caption class="vh">Weitere Datenquellen mit Stand</caption>
        <thead>
          <tr>
            <th scope="col">Datenquelle</th>
            <th scope="col">Art</th>
            <th scope="col">Stand</th>
            <th scope="col">Letzter Abruf</th>
          </tr>
        </thead>
        <tbody>
          {#each data.quellen as q (q.id)}
            <tr>
              <th scope="row">
                <a class="sg-link--objekt" href={`/verwaltung/datenquellen/${q.id}`}>{q.name}</a>
                <span class="sg-meta block">{q.kuerzel} · {q.bereich}</span>
              </th>
              <td data-label="Art">{q.art}</td>
              <td data-label="Stand">
                {#if q.hosts !== null}
                  {q.hosts.toLocaleString('de-DE')} Hosts ·
                  {q.probleme === 1
                    ? '1 Problem'
                    : `${q.probleme?.toLocaleString('de-DE')} Probleme`}
                {:else}–{/if}
              </td>
              <td data-label="Letzter Abruf">
                {#if !q.aktiv}
                  <span class="sg-chip sg-chip--idle">Aus</span>
                {:else if q.fehler}
                  <span class="sg-chip sg-chip--warn">Fehler</span>
                  <span class="sg-meta block">{q.fehler}</span>
                {:else if q.letzterAbruf}
                  <span class="sg-chip sg-chip--ok">OK</span>
                  <span class="sg-meta block">{datumZeit(q.letzterAbruf)}</span>
                {:else}
                  <span class="sg-chip sg-chip--idle">Noch nicht abgerufen</span>
                {/if}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</section>

<style>
  .kopfzeile {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    margin-bottom: var(--space-2);
  }
  .kopfzeile .mit-hilfe {
    margin: 0;
  }
  .abstand {
    margin-bottom: var(--space-4);
  }
  .karten-kopf {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-2);
  }
  .karte h2 {
    margin: 0;
  }
  #weitere-titel {
    margin-bottom: var(--space-3);
  }
  .block {
    display: block;
  }
  /* inside the card without its own frame; on phones each row becomes a card (0.133.7) */
  .innen {
    padding: 0;
    border: 0;
    box-shadow: none;
    margin: 0;
  }
</style>
