<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import { toast } from '#lib/toast.svelte.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });

  let rolle = $state('redaktion');
  const feld = $derived(form && 'feld' in form ? form.feld : null);
  const werte = $derived(
    (form && 'werte' in form ? form.werte : undefined) ?? { gruppe: data.vorbelegt?.gruppe ?? '' },
  );
  const e = $derived(data.entra);
  const uebernehmen = (id: string) =>
    `?${new URLSearchParams({ q: e.q, gruppe: id }).toString()}#neu-titel`;
</script>

<svelte:head>
  <title>SSO-Gruppen – Verwaltung – Infobildschirme</title>
</svelte:head>

<div class="mit-hilfe">
  <h1>SSO-Gruppen</h1>
  <Hilfe thema="verwaltung.sso-gruppen" name="SSO-Gruppen" />
</div>
<p class="einleitung">
  Welche Gruppe des Identity Providers welche Rolle ergibt. Die Gruppen kommen bei der Anmeldung aus
  dem Claim
  <code>{data.claim}</code>. Änderungen gelten sofort, auch für angemeldete Personen.
</p>

{#if !data.ssoAktiv}
  <div class="sg-notice sg-notice--warn abstand" role="status">
    <span>
      Die Anmeldung per Firmenkonto ist noch nicht eingerichtet (<code>OIDC_ISSUER</code> fehlt).
    </span>
  </div>
{/if}
{#if data.verwaltungGruppe}
  <div class="sg-notice sg-notice--info abstand">
    <span>
      Aus der Einrichtung: Gruppe <code>{data.verwaltungGruppe}</code> ergibt immer
      <strong>Verwaltung (IT)</strong>. Ändern nur über <code>OIDC_VERWALTUNG_GRUPPE</code>.
    </span>
  </div>
{/if}
{#if form && 'fehler' in form && form.fehler && !feld}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{form.fehler}</span></div>
{/if}

{#if e.aktiv}
  <section class="karte abstand" aria-labelledby="entra-titel">
    <h2 id="entra-titel">Gruppe im Verzeichnis suchen</h2>
    {#if e.meldung}
      <div
        class={`sg-notice ${e.erfolg ? 'sg-notice--ok' : 'sg-notice--error'} abstand`}
        role="status"
      >
        <span>{e.meldung}</span>
      </div>
    {/if}
    {#if e.nurSso}
      <p class="sg-meta">Die Suche geht nur mit Anmeldung per Firmenkonto.</p>
    {:else if !e.verbunden}
      {#if e.fehler}
        <div class="sg-notice sg-notice--warn abstand" role="status"><span>{e.fehler}</span></div>
      {/if}
      <p class="erklaerung">
        Die Suche fragt das Verzeichnis mit deinen eigenen Rechten. Dafür meldest du dich einmal
        beim Identity Provider an; die Verbindung gilt bis zu einer Stunde und wird nicht
        gespeichert.
      </p>
      <a class="sg-btn sg-btn--secondary" href="/verwaltung/gruppen/entra" data-sveltekit-reload>
        <Icon fuer="Verbinden" />Mit dem Verzeichnis verbinden
      </a>
    {:else}
      <form
        method="GET"
        class="formular-zeile"
        novalidate
        data-sveltekit-keepfocus
        data-sveltekit-noscroll
      >
        <div class="sg-field" class:sg-field--error={!!e.fehler}>
          <label class="sg-field__label" for="q">Gruppenname</label>
          <input
            class="sg-field__input"
            id="q"
            name="q"
            type="search"
            maxlength="100"
            autocomplete="off"
            value={e.q}
            aria-invalid={e.fehler ? 'true' : undefined}
            aria-describedby={e.fehler ? 'q-fehler' : 'q-hinweis'}
          />
          {#if e.fehler}
            <span class="sg-field__hint" id="q-fehler">{e.fehler}</span>
          {:else}
            <span class="sg-field__hint" id="q-hinweis">
              Teil des Namens, mindestens 2 Zeichen.
            </span>
          {/if}
        </div>
        <button class="sg-btn sg-btn--primary"><Icon fuer="Suchen" />Suchen</button>
      </form>
      {#if e.treffer}
        <p class="sg-meta" role="status">
          {e.treffer.length === 0
            ? 'Keine Gruppe gefunden.'
            : `${e.treffer.length.toLocaleString('de-DE')} ${e.treffer.length === 1 ? 'Gruppe' : 'Gruppen'}${e.treffer.length === 20 ? ' (die ersten 20 – genauer suchen)' : ''}`}
        </p>
        {#if e.treffer.length > 0}
          <ul class="treffer">
            {#each e.treffer as g (g.id)}
              <li>
                <span class="inhalt">
                  <strong>{g.name}</strong>
                  {#if g.beschreibung}<span class="sg-meta block">{g.beschreibung}</span>{/if}
                  <code class="sg-meta block">{g.id}</code>
                </span>
                <a
                  class="sg-btn sg-btn--secondary"
                  href={uebernehmen(g.id)}
                  aria-label={`${g.name} übernehmen`}
                >
                  <Icon fuer="Übernehmen" />Übernehmen
                </a>
              </li>
            {/each}
          </ul>
        {/if}
      {/if}
    {/if}
  </section>
{/if}

<section class="karte" aria-labelledby="neu-titel">
  <h2 id="neu-titel">Neue Zuordnung</h2>
  <form method="POST" action="?/hinzufuegen" class="formular-zeile" use:enhance novalidate>
    <div class="sg-field" class:sg-field--error={feld === 'gruppe'}>
      <label class="sg-field__label" for="gruppe">Gruppe (Kennung im Identity Provider)</label>
      <input
        class="sg-field__input"
        id="gruppe"
        name="gruppe"
        autocomplete="off"
        required
        value={werte.gruppe}
        aria-invalid={feld === 'gruppe' ? 'true' : undefined}
        aria-describedby={feld === 'gruppe' ? 'fehler-gruppe' : undefined}
      />
      {#if feld === 'gruppe'}<span class="sg-field__hint" id="fehler-gruppe">
          {form?.fehler}
        </span>{:else if data.vorbelegt?.name && werte.gruppe === data.vorbelegt.gruppe}<span
          class="sg-field__hint"
        >
          Aus der Suche: {data.vorbelegt.name}
        </span>{/if}
    </div>
    <div class="sg-field">
      <label class="sg-field__label" for="rolle">Rolle</label>
      <select class="sg-field__input" id="rolle" name="rolle" bind:value={rolle}>
        {#each data.rollen as r (r.wert)}<option value={r.wert}>{r.name}</option>{/each}
      </select>
    </div>
    {#if rolle === 'bildschirme_pflegen'}
      <div class="sg-field" class:sg-field--error={feld === 'standort'}>
        <label class="sg-field__label" for="standort">Standort</label>
        {#if data.standorte.length}
          <select
            class="sg-field__input"
            id="standort"
            name="standort"
            aria-invalid={feld === 'standort' ? 'true' : undefined}
            aria-describedby={feld === 'standort' ? 'fehler-standort' : undefined}
          >
            {#each data.standorte as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
          </select>
        {:else}
          <span class="sg-field__hint" id="standort">
            Noch keine Standorte angelegt (folgt mit den Bildschirmen).
          </span>
        {/if}
        {#if feld === 'standort'}<span class="sg-field__hint" id="fehler-standort">
            {form?.fehler}
          </span>{/if}
      </div>
    {:else if rolle !== 'verwaltung'}
      <div class="sg-field" class:sg-field--error={feld === 'bereich'}>
        <label class="sg-field__label" for="bereich">Bereich</label>
        <select
          class="sg-field__input"
          id="bereich"
          name="bereich"
          aria-invalid={feld === 'bereich' ? 'true' : undefined}
          aria-describedby={feld === 'bereich' ? 'fehler-bereich' : undefined}
        >
          {#each data.bereiche as b (b.id)}<option value={b.id}>{b.name}</option>{/each}
        </select>
        {#if feld === 'bereich'}<span class="sg-field__hint" id="fehler-bereich">
            {form?.fehler}
          </span>{/if}
      </div>
    {/if}
    <button class="sg-btn sg-btn--primary"><Icon fuer="Hinzufügen" /> Hinzufügen</button>
  </form>
</section>

<h2>Zuordnungen</h2>
{#if data.gruppen.length === 0}
  <div class="sg-notice sg-notice--info"><span>Noch keine Zuordnungen.</span></div>
{:else}
  <div class="tabelle-rahmen">
    <table>
      <caption class="vh">Zuordnung von Gruppen zu Rollen</caption>
      <thead>
        <tr>
          <th scope="col">Gruppe</th><th scope="col">Rolle</th><th scope="col">
            <span class="vh">Aktion</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {#each data.gruppen as g (g.id)}
          <tr>
            <th scope="row"><code class="gruppe">{g.gruppe}</code></th>
            <td data-label="Rolle">{g.rolle}</td>
            <td>
              <form method="POST" action="?/entfernen" use:enhance>
                <input type="hidden" name="zuordnung" value={g.id} />
                <button
                  class="sg-btn sg-btn--ghost sg-btn--symbol"
                  aria-label={`Zuordnung entfernen: ${g.gruppe}, ${g.rolle}`}
                  data-tip="Entfernen"
                >
                  <Icon fuer="Entfernen" />
                </button>
              </form>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/if}

<style>
  .abstand {
    margin-bottom: var(--space-4);
  }
  .gruppe {
    word-break: break-all;
  }
  .erklaerung {
    margin: 0 0 var(--space-3);
    max-width: 60ch;
  }
  .treffer {
    list-style: none;
    margin: var(--space-3) 0 0;
    padding: 0;
  }
  .treffer li {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-2) 0;
    border-bottom: 1px solid var(--line);
  }
  .treffer .inhalt {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .block {
    display: block;
  }
</style>
