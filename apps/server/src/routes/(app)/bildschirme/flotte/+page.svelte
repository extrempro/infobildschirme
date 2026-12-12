<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import { zeilenLinks } from '#lib/zeilen.ts';
  import { enhance } from '$app/forms';
  import { afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import { BEFEHL_TEXT } from '#lib/befehle.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import StatusChip from '#lib/components/StatusChip.svelte';
  import { datumZeit } from '#lib/format.ts';
  import { dauerText } from '#lib/verlauf.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  afterNavigate(() => {
    const n = page.url.searchParams.get('gesendet');
    if (n) toast.show(`Befehl an ${n} Player gesendet.`);
  });

  const AUSWAHL_TEXT = $derived(
    Object.fromEntries([
      ['alle', 'alle Player'],
      ['hinweise', 'Player mit Hinweisen'],
      ...data.gruppen.map((g) => [`gruppe:${g.id}`, `Gruppe „${g.name}“`]),
    ]) as Record<string, string>,
  );
  const SAMMEL = [
    'neu_laden',
    'identifizieren',
    'testbild',
    'neu_starten',
    'update_jetzt',
  ] as const;
  const k = $derived(data.kennzahlen);

  const SYNC = { aktuell: 'aktuell', laedt: 'lädt neuen Stand', unbekannt: '–' } as const;
  const zahl = (n: number | null, einheit: string) =>
    n === null ? '–' : `${Math.round(n).toLocaleString('de-DE')} ${einheit}`;
</script>

<svelte:head>
  <title>Flotte – Bildschirme – Infobildschirme</title>
</svelte:head>

<div class="kopfzeile">
  <h1>Flotte</h1>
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
    <span class="sg-stat__label">Mit Hinweisen</span>
    <span class="sg-stat__value">{k.mitHinweisen}</span>
    {#if k.mitHinweisen > 0}<span class="sg-stat__hint sg-stat__hint--warn">bitte prüfen</span>{/if}
  </li>
  <li class="sg-stat">
    <span class="sg-stat__label">Offline</span>
    <span class="sg-stat__value">{k.offline}</span>
    <span class="sg-stat__hint">inkl. noch nie verbunden</span>
  </li>
</ul>

<nav class="filter" aria-label="Player filtern">
  <a
    class="sg-pill"
    href="/bildschirme/flotte"
    aria-current={data.nurHinweise ? undefined : 'true'}
  >
    Alle Player <span class="sg-pill__count">{k.gesamt}</span>
  </a>
  <a
    class="sg-pill"
    href="/bildschirme/flotte?filter=hinweise"
    aria-current={data.nurHinweise ? 'true' : undefined}
  >
    Nur mit Hinweisen <span class="sg-pill__count">{k.mitHinweisen}</span>
  </a>
</nav>

{#if data.player.length === 0}
  <div class="sg-notice sg-notice--info">
    <span>
      {#if data.nurHinweise}Kein Player hat gerade einen Hinweis.{:else}Noch keine Bildschirme.
        Starte einen Player und koppel ihn mit „Player koppeln“.{/if}
    </span>
  </div>
{:else}
  <div class="tabelle-rahmen">
    <table use:zeilenLinks>
      <caption class="vh">Player mit Status, Version und Messwerten</caption>
      <thead>
        <tr>
          <th scope="col">Player</th>
          <th scope="col">Status</th>
          <th scope="col">Version</th>
          <th scope="col">Messwerte</th>
          <th scope="col">Inhalte</th>
          <th scope="col">Letzte Meldung</th>
        </tr>
      </thead>
      <tbody>
        {#each data.player as p (p.id)}
          <tr>
            <th scope="row">
              <a href={`/bildschirme/${p.id}/diagnose`}>{p.name}</a>
              <span class="sg-meta block">{p.kuerzel} · {p.gruppe ?? 'ohne Gruppe'}</span>
            </th>
            <td data-label="Status">
              <StatusChip status={p.status} text={p.statusText} />
              {#if p.hinweise.length}<span class="sg-meta block">{p.hinweise.join(', ')}</span>{/if}
            </td>
            <td data-label="Version">
              {p.version ?? '–'}<span class="sg-meta block">Ring {p.ring}</span>
            </td>
            <td data-label="Messwerte">
              <span class="block">{zahl(p.temperatur, '°C')} · {zahl(p.speicher, '%')} belegt</span>
              <span class="sg-meta block">
                {#if p.verbindung}{p.verbindung}{#if p.signal !== null}
                    ({p.signal} dBm){/if} ·
                {/if}Latenz {p.latenzMs === null ? '–' : `${Math.round(p.latenzMs)} ms`} · Laufzeit
                {dauerText(p.laufzeitS)}
              </span>
            </td>
            <td data-label="Inhalte">{SYNC[p.sync]}</td>
            <td data-label="Letzte Meldung">{datumZeit(p.letzteMeldung)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/if}

<section class="karte sammel" aria-labelledby="sammel-titel">
  <h2 id="sammel-titel">Sammelaktion</h2>
  {#if form && 'fehler' in form && form.fehler}
    <div class="sg-notice sg-notice--error" role="alert"><span>{form.fehler}</span></div>
  {/if}
  {#if data.sammel}
    <div class="sg-notice sg-notice--warn" role="status">
      <span>
        <strong>„{BEFEHL_TEXT[data.sammel.aktion]}“ an {data.sammel.anzahl} Player senden</strong>
        ({AUSWAHL_TEXT[data.sammel.auswahl] ?? data.sammel.auswahl}){#if data.sammel.anzahl > 0}:
          {data.sammel.namen.join(', ')}{#if data.sammel.anzahl > data.sammel.namen.length}
            und {data.sammel.anzahl - data.sammel.namen.length} weitere{/if}{/if}.
        {#if data.sammel.anzahl === 0}{data.sammel.aktion === 'update_jetzt'
            ? 'Kein Player in dieser Auswahl hat ein freigegebenes Update, das auf das Nacht-Fenster wartet.'
            : 'Kein Player mit aktivem Gerät in dieser Auswahl.'}{/if}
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
        <Icon fuer="Abbrechen" /> Abbrechen
      </a>
      {#if data.sammel.anzahl > 0}
        <button
          class={`sg-btn ${data.sammel.aktion === 'neu_starten' || data.sammel.aktion === 'update_jetzt' ? 'sg-btn--danger' : 'sg-btn--primary'}`}
        >
          <Icon fuer="An Player senden" />An {data.sammel.anzahl} Player senden
        </button>
      {/if}
    </form>
  {:else}
    <form method="GET" data-sveltekit-replacestate class="formular-zeile">
      <div class="sg-field">
        <label class="sg-field__label" for="sammel-auswahl">Player</label>
        <select class="sg-field__input" id="sammel-auswahl" name="sammel">
          <option value="alle">Alle Player</option>
          <option value="hinweise">Nur mit Hinweisen</option>
          {#each data.gruppen as g (g.id)}
            <option value={`gruppe:${g.id}`}>Gruppe „{g.name}“</option>
          {/each}
        </select>
      </div>
      <div class="sg-field">
        <label class="sg-field__label" for="sammel-aktion">Aktion</label>
        <select class="sg-field__input" id="sammel-aktion" name="aktion">
          {#each SAMMEL as a (a)}
            <option value={a}>{BEFEHL_TEXT[a]}</option>
          {/each}
        </select>
      </div>
      <button class="sg-btn sg-btn--secondary"><Icon fuer="Weiter" /> Weiter</button>
    </form>
    <p class="sg-meta">Vor dem Senden siehst du, wie viele Player den Befehl bekommen.</p>
  {/if}
</section>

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
