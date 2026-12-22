<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import { stil } from '#lib/lage.ts';
  import Icon from '#lib/components/Icon.svelte';
  import { zeilenLinks } from '#lib/zeilen.ts';
  import { enhance } from '$app/forms';
  import { afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import { BEFEHL_TEXT } from '#lib/befehle.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import StatusChip from '#lib/components/StatusChip.svelte';
  import { geraetName } from '#lib/geraet.ts';
  import { datumZeit, meldungText } from '#lib/format.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  afterNavigate(() => {
    const n = page.url.searchParams.get('gesendet');
    if (n) toast.show(`Befehl an ${n} Player gesendet.`);
  });

  const FILTER = [
    { wert: 'alle', text: 'Alle' },
    { wert: 'offline', text: 'Offline' },
    { wert: 'hinweise', text: 'Mit Hinweisen' },
    { wert: 'update', text: 'Update bereit' },
  ] as const;
  const link = (filter: string, standort: string | null, geraet: string | null) => {
    const teile: string[] = [];
    if (filter !== 'alle') teile.push(`filter=${filter}`);
    if (standort) teile.push(`standort=${encodeURIComponent(standort)}`);
    if (geraet) teile.push(`geraet=${encodeURIComponent(geraet)}`);
    return teile.length ? `?${teile.join('&')}` : '/bildschirme/flotte';
  };
  // chosen rows for a bulk action
  let gewaehlt: string[] = $state([]);
  const alleGewaehlt = $derived(
    data.player.length > 0 && data.player.every((p) => gewaehlt.includes(p.id)),
  );
  function alleWaehlen(an: boolean) {
    gewaehlt = an ? data.player.map((p) => p.id) : [];
  }
  type Zeile = PageData['player'][number];
  /** Readings as bars (missing values are left out; agent 0.68.0 adds memory and CPU). */
  function messwerte(p: Zeile) {
    const g = data.grenzen;
    const liste: { name: string; anteil: number; text: string; warn: boolean }[] = [];
    if (p.temperatur !== null) {
      liste.push({
        name: 'Temperatur',
        anteil: p.temperatur,
        text: `${Math.round(p.temperatur)} °C`,
        warn: p.temperatur > g.temperatur,
      });
    }
    if (p.speicher !== null) {
      liste.push({
        name: 'Speicher',
        anteil: p.speicher,
        text: `${Math.round(p.speicher)} %`,
        warn: p.speicher > g.speicher,
      });
    }
    if (p.ram !== null) {
      liste.push({ name: 'RAM', anteil: p.ram, text: `${Math.round(p.ram)} %`, warn: p.ram > 90 });
    }
    if (p.cpu !== null) {
      liste.push({ name: 'CPU', anteil: p.cpu, text: `${Math.round(p.cpu)} %`, warn: p.cpu > 90 });
    }
    return liste;
  }
  const SAMMEL = [
    'neu_laden',
    'identifizieren',
    'testbild',
    'neu_starten',
    'update_jetzt',
  ] as const;
  const k = $derived(data.kennzahlen);

  const SYNC = { aktuell: 'aktuell', laedt: 'lädt neuen Stand', unbekannt: '–' } as const;
</script>

<svelte:head>
  <title>Flotte – Bildschirme – Infobildschirme</title>
</svelte:head>

<div class="kopfzeile">
  <div class="mit-hilfe">
    <h1>Flotte</h1>
    <Hilfe thema="bildschirme.flotte" name="Flotte" />
  </div>
  <div class="kopf-knoepfe">
    <a class="sg-btn sg-btn--secondary" href="/bildschirme/flotte/export" download>
      <Icon fuer="Als Excel exportieren" />Als Excel exportieren
    </a>
    <a class="sg-btn sg-btn--primary" href="/bildschirme/koppeln">
      <Icon fuer="Player koppeln" /> Player koppeln
    </a>
  </div>
</div>
<p class="einleitung">Technischer Zustand aller Player – für die IT.</p>

<ul class="kennzahlen" aria-label="Kennzahlen">
  <li class="sg-stat">
    <span class="sg-stat__label">Player</span>
    <span class="sg-stat__value">{k.gesamt}</span>
  </li>
  <li class="sg-stat">
    <span class="sg-stat__label">Online</span>
    <span class="sg-stat__value">{k.online}</span>
  </li>
  <li class="sg-stat">
    <span class="sg-stat__label">Offline</span>
    <span class="sg-stat__value">{k.offline}</span>
    <span class="sg-stat__hint">inkl. noch nie verbunden</span>
  </li>
  <li class="sg-stat">
    <span class="sg-stat__label">Mit Hinweisen</span>
    <span class="sg-stat__value">{k.mitHinweisen}</span>
    {#if k.mitHinweisen > 0}<span class="sg-stat__hint sg-stat__hint--warn">bitte prüfen</span>{/if}
  </li>
  <li class="sg-stat">
    <span class="sg-stat__label">Update bereit</span>
    <span class="sg-stat__value">{k.update}</span>
    <span class="sg-stat__hint">wartet auf das Nacht-Fenster</span>
  </li>
</ul>

{#if data.aufmerksamkeit.length > 0}
  <section class="karte" aria-labelledby="aufmerksamkeit-titel">
    <div class="karten-kopf">
      <div class="mit-hilfe">
        <h2 id="aufmerksamkeit-titel">Braucht Aufmerksamkeit</h2>
        <Hilfe thema="fehler.hinweise" name="Hinweise in Flotte und Diagnose" />
      </div>
      <span class="sg-meta">offline zuerst</span>
    </div>
    <ul class="aufmerksamkeit">
      {#each data.aufmerksamkeit.slice(0, 5) as x (x.id)}
        <li>
          <span class={`sg-chip ${x.offline ? 'sg-chip--off' : 'sg-chip--warn'}`}>
            {x.offline ? 'Offline' : 'Hinweis'}
          </span>
          <span class="was">
            <b>{x.kuerzel} {x.name}</b>
            <small>{x.hinweise.join(' · ')} · letzte Meldung {datumZeit(x.letzteMeldung)}</small>
          </span>
          <a class="sg-btn sg-btn--secondary" href={`/bildschirme/${x.id}/diagnose`}>
            <Icon name="activity" />Diagnose öffnen
          </a>
        </li>
      {/each}
    </ul>
    {#if data.aufmerksamkeit.length > 5}
      <p class="sg-meta">
        <a class="sg-link--mehr" href="?filter=hinweise">
          Alle {data.aufmerksamkeit.length} mit Hinweisen anzeigen
        </a>
      </p>
    {/if}
  </section>
{/if}

<section class="karte" aria-labelledby="player-titel">
  <h2 id="player-titel" class="vh">Player</h2>
  <div class="leiste">
    <nav class="filter" aria-label="Player filtern">
      {#each FILTER as fi (fi.wert)}
        <a
          class="sg-pill"
          href={link(fi.wert, data.standort, data.geraet)}
          aria-current={data.filter === fi.wert ? 'true' : undefined}
        >
          {fi.text} <span class="sg-pill__count">{data.anzahl[fi.wert]}</span>
        </a>
      {/each}
    </nav>
    {#if data.standorte.length > 1 || data.geraete.length > 1}
      <form method="GET" class="standort" data-sveltekit-replacestate>
        <input type="hidden" name="filter" value={data.filter} />
        {#if data.standorte.length > 1}
          <label class="vh" for="standort">Standort</label>
          <select class="sg-field__input" id="standort" name="standort" value={data.standort ?? ''}>
            <option value="">Alle Standorte</option>
            {#each data.standorte as st (st)}<option value={st}>{st}</option>{/each}
          </select>
        {/if}
        {#if data.geraete.length > 1}
          <label class="vh" for="geraet">Gerät</label>
          <select class="sg-field__input" id="geraet" name="geraet" value={data.geraet ?? ''}>
            <option value="">Alle Geräte</option>
            {#each data.geraete as g (g)}<option value={g}>{g}</option>{/each}
          </select>
        {/if}
        <button class="sg-btn sg-btn--secondary"><Icon name="filter" />Filtern</button>
      </form>
    {/if}
  </div>

  {#if data.player.length === 0}
    <div class="sg-notice sg-notice--info">
      <span>
        {#if k.gesamt === 0}Noch keine Bildschirme. Starte einen Player und koppel ihn mit „Player
          koppeln“.{:else}Kein Player passt zu diesem Filter.{/if}
      </span>
    </div>
  {:else}
    <form method="GET" id="auswahl">
      <div class="tabelle-rahmen innen breit">
        <table use:zeilenLinks>
          <caption class="vh">Player mit Zustand, Software und Messwerten</caption>
          <thead>
            <tr>
              <th scope="col" class="haken-spalte">
                <input
                  type="checkbox"
                  aria-label="Alle Player auswählen"
                  checked={alleGewaehlt}
                  onchange={(e) => alleWaehlen(e.currentTarget.checked)}
                />
              </th>
              <th scope="col">Player</th>
              <th scope="col">Zustand</th>
              <th scope="col">Software · Inhalte</th>
              <th scope="col">Messwerte</th>
              <th scope="col">Meldung</th>
            </tr>
          </thead>
          <tbody>
            {#each data.player as p (p.id)}
              <tr class:gewaehlt={gewaehlt.includes(p.id)}>
                <td class="haken-spalte">
                  <input
                    type="checkbox"
                    name="id"
                    value={p.id}
                    aria-label={`${p.name} (${p.kuerzel}) auswählen`}
                    bind:group={gewaehlt}
                  />
                </td>
                <th scope="row">
                  <a class="sg-link--objekt" href={`/bildschirme/${p.id}/diagnose`}>{p.name}</a>
                  <span class="sg-meta block">
                    <span class="teil">{p.kuerzel}</span> · <span class="teil">{p.standort}</span>
                  </span>
                  {#if geraetName(p.geraet)}
                    <span class="sg-meta block">{geraetName(p.geraet)}</span>
                  {/if}
                </th>
                <td data-label="Zustand">
                  <StatusChip status={p.status} text={p.statusText} />
                  {#if p.hinweise.length}
                    <span class="sg-meta block">{p.hinweise.join(', ')}</span>
                  {:else if p.verbindung}
                    <span class="sg-meta block">
                      {p.verbindung}{#if p.signal !== null}&nbsp;({p.signal} dBm){/if}
                    </span>
                  {/if}
                </td>
                <td data-label="Software · Inhalte">
                  {p.version ?? '–'}<span class="sg-meta block">
                    <span class="teil">Ring {p.ring}</span>{#if p.updateJetzt}
                      · <span class="teil">Update {p.updateJetzt} bereit</span>{/if}
                    · <span class="teil">Inhalte {SYNC[p.sync]}</span>
                  </span>
                </td>
                <td data-label="Messwerte">
                  <dl class="mess">
                    {#each messwerte(p) as m (m.name)}
                      <div>
                        <dt>{m.name}</dt>
                        <dd>
                          <span class="balken" aria-hidden="true">
                            <span
                              class:warn={m.warn}
                              use:stil={{ width: `${Math.max(0, Math.min(100, m.anteil))}%` }}
                            ></span>
                          </span>
                          <span class="wert" class:warn-text={m.warn}>
                            {m.text}{m.warn ? ' (hoch)' : ''}
                          </span>
                        </dd>
                      </div>
                    {/each}
                  </dl>
                </td>
                <td data-label="Meldung">
                  {#if p.letzteMeldung}
                    <time class="teil" datetime={new Date(p.letzteMeldung).toISOString()}>
                      {meldungText(p.letzteMeldung)}
                    </time>
                  {:else}–{/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <div class="sammelleiste" role="group" aria-label="Sammelaktion">
        <span aria-live="polite">
          {#if gewaehlt.length === 0}Wähle Player in der Tabelle für eine Sammelaktion.{:else}<b>
              {gewaehlt.length} ausgewählt
            </b>{/if}
        </span>
        <span class="knoepfe">
          <label class="vh" for="sammel-aktion">Aktion</label>
          <select class="sg-field__input" id="sammel-aktion" name="aktion">
            {#each SAMMEL as a (a)}<option value={a}>{BEFEHL_TEXT[a]}</option>{/each}
          </select>
          <button class="sg-btn sg-btn--primary" disabled={gewaehlt.length === 0}>
            <Icon name="send" />Weiter
          </button>
          {#if gewaehlt.length > 0}
            <button type="button" class="sg-btn sg-btn--secondary" onclick={() => (gewaehlt = [])}>
              <Icon name="x" />Auswahl aufheben
            </button>
          {/if}
        </span>
      </div>
    </form>
  {/if}
</section>

{#if form && 'fehler' in form && form.fehler}
  <div class="sg-notice sg-notice--error" role="alert"><span>{form.fehler}</span></div>
{/if}
{#if data.sammel}
  <section class="karte sammel" aria-labelledby="sammel-titel">
    <h2 id="sammel-titel">Sammelaktion bestätigen</h2>
    <div class="sg-notice sg-notice--warn" role="status">
      <span>
        <strong>
          „{BEFEHL_TEXT[data.sammel.aktion]}“ an {data.sammel.anzahl} Player senden
        </strong>{#if data.sammel.anzahl > 0}:
          {data.sammel.namen.join(', ')}{#if data.sammel.anzahl > data.sammel.namen.length}
            und {data.sammel.anzahl - data.sammel.namen.length} weitere{/if}{/if}.
        {#if data.sammel.anzahl === 0}{data.sammel.aktion === 'update_jetzt'
            ? 'Kein ausgewählter Player hat ein freigegebenes Update, das auf das Nacht-Fenster wartet.'
            : 'Kein ausgewählter Player hat ein aktives Gerät.'}{/if}
        {#if data.sammel.aktion === 'update_jetzt' && data.sammel.anzahl > 0}
          Die Player laden das Update jetzt, spielen es ein und starten neu – die Bildschirme sind
          dabei einige Minuten aus.
        {/if}
      </span>
    </div>
    <form method="POST" action="?/sammel" class="knoepfe" use:enhance>
      <input type="hidden" name="auswahl" value={data.sammel.auswahl} />
      <input type="hidden" name="aktion" value={data.sammel.aktion} />
      <a data-verwerfen class="sg-btn sg-btn--secondary" href="/bildschirme/flotte">
        <Icon name="x" />Abbrechen
      </a>
      {#if data.sammel.anzahl > 0}
        <button
          class={`sg-btn ${data.sammel.aktion === 'neu_starten' || data.sammel.aktion === 'update_jetzt' ? 'sg-btn--danger' : 'sg-btn--primary'}`}
        >
          <Icon name="send" />An {data.sammel.anzahl} Player senden
        </button>
      {/if}
    </form>
  </section>
{/if}

<style>
  .kopf-knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .kennzahlen {
    list-style: none;
    margin: 0 0 var(--space-4);
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 160px), 1fr));
    gap: var(--space-3);
  }
  .kennzahlen .sg-stat {
    min-width: 0;
  }
  .sammel {
    margin-top: var(--space-4);
  }
  .karten-kopf .mit-hilfe {
    margin: 0;
  }
  .karten-kopf {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--space-2);
  }
  .aufmerksamkeit {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--space-2);
  }
  .aufmerksamkeit li {
    display: grid;
    /* the text keeps a readable width; the button moves below on narrow screens (0.133.7) */
    grid-template-columns: auto minmax(10rem, 1fr) auto;
    gap: var(--space-3);
    align-items: center;
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-md);
    background: var(--surface-subtle);
  }
  @media (max-width: 640px) {
    .aufmerksamkeit li {
      grid-template-columns: auto minmax(0, 1fr);
    }
    .aufmerksamkeit li > a {
      grid-column: 1 / -1;
      justify-self: start;
    }
  }
  .aufmerksamkeit small {
    display: block;
    color: var(--ink-secondary);
    font-size: var(--type-meta-size);
  }
  .leiste {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--space-2);
    margin-bottom: var(--space-3);
  }
  .standort {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }
  .standort select {
    width: auto;
  }
  .innen {
    padding: 0;
  }
  .haken-spalte {
    width: 44px;
  }
  .haken-spalte input {
    width: 20px;
    height: 20px;
    accent-color: var(--accent);
  }
  tr.gewaehlt :global(th),
  tr.gewaehlt td {
    background: var(--surface-selected);
  }
  .mess {
    margin: 0;
    display: grid;
    gap: var(--space-1);
    min-width: 12rem;
  }
  .mess div {
    display: grid;
    grid-template-columns: max-content minmax(3rem, 1fr) max-content;
    gap: var(--space-2);
    align-items: center;
    font-size: var(--type-meta-size);
  }
  .mess dt {
    color: var(--ink-secondary);
  }
  .mess dd {
    display: contents;
  }
  .balken {
    position: relative;
    display: block;
    height: 6px;
    border-radius: var(--radius-pill);
    background: var(--surface-subtle);
    overflow: hidden;
  }
  .balken span {
    position: absolute;
    inset: 0 auto 0 0;
    border-radius: var(--radius-pill);
    background: var(--accent);
  }
  .balken span.warn {
    background: var(--warning);
  }
  /* Parts of a line break only between each other, never inside („59 °C“, „Inhalte aktuell“). */
  .teil,
  .wert {
    white-space: nowrap;
  }
  .wert {
    text-align: right;
  }
  .warn-text {
    color: var(--warning);
    font-weight: 600;
  }
  .sammelleiste {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-2);
    margin-top: var(--space-3);
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-md);
    background: var(--surface-subtle);
  }
  .sammelleiste select {
    width: auto;
  }
  .sammel .sg-notice {
    margin-bottom: var(--space-3);
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  .filter {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-bottom: var(--space-4);
  }
  .filter a {
    text-decoration: none;
  }
  .filter a[aria-current='true'] {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--ink-inverse);
  }
</style>
