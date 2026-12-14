<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { zeilenLinks } from '#lib/zeilen.ts';
  import { enhance } from '$app/forms';
  import LinkAnzeige from '#lib/components/LinkAnzeige.svelte';
  import { datum, datumZeit } from '#lib/format.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });

  const feld = $derived(form && 'feld' in form ? form.feld : null);
  const werte = $derived(
    (form && 'werte' in form ? form.werte : undefined) ?? { anzeigename: '', email: '' },
  );
  const STATUS = {
    offen: 'Offen',
    angenommen: 'Angenommen',
    widerrufen: 'Widerrufen',
    abgelaufen: 'Abgelaufen',
  } as const;
</script>

<svelte:head>
  <title>Einladungen – Verwaltung – Infobildschirme</title>
</svelte:head>

<div class="mit-hilfe">
  <h1>Einladungen</h1>
  <Hilfe thema="verwaltung.einladungen" name="Einladungen" />
</div>
<p class="einleitung">
  Lokale Konten für Bereich C und externe Partner. Sie melden sich mit Passwort und zweitem Faktor
  an.
</p>

{#if form && 'link' in form && form.link}
  <LinkAnzeige link={form.link} titel="Einladung erstellt" />
{/if}
{#if form && 'fehler' in form && form.fehler && !feld}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{form.fehler}</span></div>
{/if}

<section class="karte" aria-labelledby="neu-titel">
  <h2 id="neu-titel">Neue Einladung</h2>
  <form method="POST" action="?/einladen" class="formular" use:enhance novalidate>
    <div class="formular-zeile">
      <div class="sg-field" class:sg-field--error={feld === 'anzeigename'}>
        <label class="sg-field__label" for="anzeigename">Name</label>
        <input
          class="sg-field__input"
          id="anzeigename"
          name="anzeigename"
          autocomplete="off"
          required
          value={werte.anzeigename}
          aria-invalid={feld === 'anzeigename' ? 'true' : undefined}
          aria-describedby={feld === 'anzeigename' ? 'fehler-feld' : undefined}
        />
        {#if feld === 'anzeigename'}<span class="sg-field__hint" id="fehler-feld">
            {form?.fehler}
          </span>{/if}
      </div>
      <div class="sg-field" class:sg-field--error={feld === 'email'}>
        <label class="sg-field__label" for="email">E-Mail-Adresse</label>
        <input
          class="sg-field__input"
          id="email"
          name="email"
          type="email"
          autocomplete="off"
          required
          value={werte.email}
          aria-invalid={feld === 'email' ? 'true' : undefined}
          aria-describedby={feld === 'email' ? 'fehler-feld' : undefined}
        />
        {#if feld === 'email'}<span class="sg-field__hint" id="fehler-feld">
            {form?.fehler}
          </span>{/if}
      </div>
    </div>
    <div class="formular-zeile">
      <div class="sg-field" class:sg-field--error={feld === 'rolle'}>
        <label class="sg-field__label" for="rolle">Rolle</label>
        <select class="sg-field__input" id="rolle" name="rolle" required>
          {#each data.rollen as r (r.wert)}<option
              value={r.wert}
              selected={r.wert === 'lokale_redaktion'}
            >
              {r.name}
            </option>{/each}
        </select>
      </div>
      <div class="sg-field" class:sg-field--error={feld === 'bereich'}>
        <label class="sg-field__label" for="bereich">Bereich</label>
        <select class="sg-field__input" id="bereich" name="bereich" required>
          {#each data.bereiche as b (b.id)}<option value={b.id}>{b.name}</option>{/each}
        </select>
      </div>
      <button class="sg-btn sg-btn--primary"><Icon fuer="Einladen" /> Einladen</button>
    </div>
  </form>
</section>

<h2>Alle Einladungen</h2>
{#if data.einladungen.length === 0}
  <div class="sg-notice sg-notice--info"><span>Noch keine Einladungen.</span></div>
{:else}
  <div class="tabelle-rahmen">
    <table use:zeilenLinks>
      <caption class="vh">Einladungen und Links zum Zurücksetzen</caption>
      <thead>
        <tr>
          <th scope="col">Name</th>
          <th scope="col">Art</th>
          <th scope="col">Erstellt</th>
          <th scope="col">Gültig bis</th>
          <th scope="col">Status</th>
          <th scope="col"><span class="vh">Aktion</span></th>
        </tr>
      </thead>
      <tbody>
        {#each data.einladungen as e (e.id)}
          <tr>
            <th scope="row">
              <a class="sg-link--objekt" href={`/verwaltung/benutzer/${e.benutzerId}`}>
                {e.anzeigename}
              </a>
              <span class="sg-meta block">{e.email}</span>
            </th>
            <td data-label="Art">{e.art === 'neu' ? 'Einladung' : 'Zurücksetzen'}</td>
            <td data-label="Erstellt">{datumZeit(e.erstelltAm)}</td>
            <td data-label="Gültig bis">{datum(e.laeuftAb)}</td>
            <td data-label="Status">{STATUS[e.status]}</td>
            <td>
              {#if e.status === 'offen'}
                <form method="POST" action="?/widerrufen" use:enhance>
                  <input type="hidden" name="einladung" value={e.id} />
                  <button
                    class="sg-btn sg-btn--ghost sg-btn--symbol"
                    aria-label={`Einladung widerrufen: ${e.anzeigename}`}
                    data-tip="Widerrufen"
                  >
                    <Icon fuer="Widerrufen" />
                  </button>
                </form>
              {/if}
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
</style>
