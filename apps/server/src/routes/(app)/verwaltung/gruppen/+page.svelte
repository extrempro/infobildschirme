<script lang="ts">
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
  const werte = $derived((form && 'werte' in form ? form.werte : undefined) ?? { gruppe: '' });
</script>

<svelte:head>
  <title>SSO-Gruppen – Verwaltung – Infobildschirme</title>
</svelte:head>

<h1>SSO-Gruppen</h1>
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
</style>
