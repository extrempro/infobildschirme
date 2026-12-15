<script lang="ts">
  import Hilfe from '#lib/components/Hilfe.svelte';
  import Pfad from '#lib/components/Pfad.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import { enhance } from '$app/forms';
  import Bestaetigen from '#lib/components/Bestaetigen.svelte';
  import LinkAnzeige from '#lib/components/LinkAnzeige.svelte';
  import { datumZeit } from '#lib/format.ts';
  import { toast } from '#lib/toast.svelte.ts';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  // Leading space as text (template whitespace before a block would be dropped).
  const SSO_HINWEIS = ' (aus SSO-Gruppe)';

  $effect(() => {
    if (form && 'toast' in form && form.toast) toast.show(form.toast);
  });

  const methoden = $derived(
    [
      data.konto.methoden.passkey ? 'Passkey' : null,
      data.konto.methoden.totp ? 'Authenticator-App' : null,
    ]
      .filter(Boolean)
      .join(', ') || 'noch keiner',
  );
</script>

<svelte:head>
  <title>{data.konto.anzeigename} – Benutzer – Infobildschirme</title>
</svelte:head>

<Pfad
  teile={[
    { text: 'Verwaltung', href: '/verwaltung' },
    { text: 'Benutzer', href: '/verwaltung/benutzer' },
    { text: data.konto.anzeigename },
  ]}
/>
<div class="titelzeile">
  <div class="mit-hilfe">
    <h1>{data.konto.anzeigename}</h1>
    <Hilfe thema="verwaltung.benutzer" name="Konto" />
  </div>
  {#if data.ansichtMoeglich}
    <a class="sg-btn sg-btn--secondary" href={`/verwaltung/ansicht?konto=${data.konto.id}`}>
      <Icon name="eye" />Ansicht als {data.konto.anzeigename}
    </a>
  {/if}
</div>

{#if form && 'fehler' in form && form.fehler}
  <div class="sg-notice sg-notice--error abstand" role="alert"><span>{form.fehler}</span></div>
{/if}
{#if form && 'link' in form && form.link}
  <LinkAnzeige link={form.link} titel="Neuer Link zum Einrichten" />
{/if}

<section class="karte" aria-labelledby="konto-titel">
  <h2 id="konto-titel">Konto</h2>
  <dl class="daten">
    <dt>Art</dt>
    <dd>{data.konto.art === 'sso' ? 'Firmenkonto (SSO)' : 'Lokales Konto'}</dd>
    {#if data.konto.email}<dt>E-Mail</dt>
      <dd>{data.konto.email}</dd>{/if}
    <dt>Letzte Anmeldung</dt>
    <dd>{datumZeit(data.konto.letzteAnmeldung)}</dd>
    {#if data.konto.art === 'lokal'}
      <dt>Zweiter Faktor</dt>
      <dd>{methoden}</dd>
      <dt>Status</dt>
      <dd>
        {#if data.konto.gesperrtBis}Gesperrt bis {datumZeit(data.konto.gesperrtBis)}
        {:else if data.konto.eingerichtet}Eingerichtet{:else}Einladung noch nicht angenommen{/if}
      </dd>
    {/if}
  </dl>
</section>

<section class="karte" aria-labelledby="rollen-titel">
  <h2 id="rollen-titel">Rollen</h2>
  {#if data.rollen.length === 0}
    <p class="sg-meta">Keine Rolle. Ohne Rolle ist keine Anmeldung möglich.</p>
  {:else}
    <ul class="rollenliste">
      {#each data.rollen as r (r.id)}
        <li>
          <span>
            {r.text}{#if r.quelle === 'sso'}<span class="sg-meta">{SSO_HINWEIS}</span>{/if}
          </span>
          {#if r.entfernbar}
            <form method="POST" action="?/rolleEntfernen" use:enhance>
              <input type="hidden" name="zuweisung" value={r.id} />
              <button class="sg-btn sg-btn--ghost" aria-label={`Rolle entfernen: ${r.text}`}>
                <Icon fuer="Entfernen" />Entfernen
              </button>
            </form>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}

  {#if data.konto.art === 'lokal'}
    <form method="POST" action="?/rolleHinzufuegen" class="formular-zeile" use:enhance>
      <div class="sg-field">
        <label class="sg-field__label" for="rolle">Rolle</label>
        <select class="sg-field__input" id="rolle" name="rolle" required>
          {#each data.rollenAuswahl as r (r.wert)}<option value={r.wert}>{r.name}</option>{/each}
        </select>
      </div>
      <div class="sg-field">
        <label class="sg-field__label" for="bereich">Bereich</label>
        <select class="sg-field__input" id="bereich" name="bereich" required>
          {#each data.bereiche as b (b.id)}<option value={b.id}>{b.name}</option>{/each}
        </select>
      </div>
      <button class="sg-btn sg-btn--primary">
        <Icon fuer="Rolle hinzufügen" /> Rolle hinzufügen
      </button>
    </form>
  {:else}
    <p class="sg-meta">
      Rollen von Firmenkonten kommen aus den <a href="/verwaltung/gruppen">SSO-Gruppen</a>.
    </p>
  {/if}
</section>

{#if data.konto.art === 'lokal'}
  <section class="karte" aria-labelledby="zugang-titel">
    <h2 id="zugang-titel">Zugang zurücksetzen</h2>
    <p class="sg-meta abstand-unten">
      Bei vergessenem Passwort oder verlorenem Gerät: Passwort, Passkeys, Authenticator-App und alle
      Sitzungen werden gelöscht. Die Person richtet ihren Zugang mit einem neuen Link wieder ein.
    </p>
    <Bestaetigen
      knopf="Zugang zurücksetzen"
      titel="Zugang zurücksetzen?"
      text={`${data.konto.anzeigename} wird sofort abgemeldet und braucht einen neuen Link.`}
      bestaetigen="Zurücksetzen"
      action="?/zuruecksetzen"
    />
  </section>
{/if}

<section class="karte" aria-labelledby="loeschen-titel">
  <h2 id="loeschen-titel">Konto löschen</h2>
  {#if data.loeschen.sperre}
    <p class="sg-meta">{data.loeschen.sperre}</p>
  {:else}
    <p class="sg-meta abstand-unten">
      Entfernt das Konto mit Rollen, Sitzungen und Anmeldedaten{data.loeschen.einladungOffen
        ? '; der Link der offenen Einladung gilt dann nicht mehr'
        : ''}. Im Protokoll bleiben Name und Aktionen erhalten.
    </p>
    {#if data.loeschen.ssoRollen}
      <div class="sg-notice sg-notice--warn abstand-unten" role="note">
        <span>
          <strong>Noch in einer SSO-Gruppe.</strong> Meldet sich die Person wieder an, entsteht das Konto
          neu. Nimm sie zuerst beim Identity Provider aus der Gruppe.
        </span>
      </div>
    {/if}
    <Bestaetigen
      knopf={data.loeschen.ssoRollen ? 'Konto trotzdem löschen' : 'Konto löschen'}
      titel="Konto löschen?"
      text={`${data.konto.anzeigename} wird sofort abgemeldet. Rollen, Sitzungen und Anmeldedaten werden entfernt; das lässt sich nicht rückgängig machen. Im Protokoll bleiben Name und Aktionen erhalten.`}
      warnung={data.konto.art === 'sso'
        ? 'Meldet sich die Person mit Firmenkonto wieder an und ist noch in einer SSO-Gruppe, entsteht das Konto neu.'
        : undefined}
      bestaetigen="Löschen"
      action="?/loeschen"
    />
  {/if}
</section>

<style>
  .abstand {
    margin-bottom: var(--space-4);
  }
  .abstand-unten {
    margin: 0 0 var(--space-3);
  }
  .daten {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: var(--space-2) var(--space-4);
    margin: 0;
  }
  .daten dt {
    color: var(--ink-muted);
    font-weight: 600;
  }
  .daten dd {
    margin: 0;
  }
  .rollenliste {
    list-style: none;
    margin: 0 0 var(--space-4);
    padding: 0;
  }
  .rollenliste li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    min-height: var(--size-touch);
    border-bottom: 1px solid var(--line);
  }
  @media (max-width: 640px) {
    .daten {
      grid-template-columns: 1fr;
      gap: 0 0;
    }
    .daten dd {
      margin-bottom: var(--space-2);
    }
  }
  .titelzeile {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-3);
    margin-bottom: var(--space-4);
  }
  .titelzeile h1 {
    margin: 0;
  }
</style>
